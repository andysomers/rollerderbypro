import {ChangeDetectionStrategy, Component, HostListener, inject, OnDestroy, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin, interval, Subscription} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {ScreenService} from '../../services/screen.service';
import {UserStorageService} from '../../services/user-storage.service';
import {Message} from '../../models/message';
import {Action} from '../../models/action';
import {ScreenSize} from '../../models/screen-size';
import {
  CrewAssignment,
  CrewChange,
  CrewChoice,
  CrewTotal,
  EventCrew,
  EventRole,
  GameCrewLink,
  Official,
  OfficialApplication,
  PlannedGame,
  PlanningEvent,
  PlanningPosition
} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {toLocalInput} from '../planning-game/planning-game.component';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {errorText} from '../planning-official-picker/planning-official-picker.component';
import {PlanningCrewTotalsComponent} from '../planning-crew-totals/planning-crew-totals.component';
import {PlanningCrewHistoryComponent} from '../planning-crew-history/planning-crew-history.component';
import {PlanningCrewCrewsComponent} from '../planning-crew-crews/planning-crew-crews.component';
import {PlanningCrewProposalComponent} from '../planning-crew-proposal/planning-crew-proposal.component';
import {PlanningCrewRolesComponent} from '../planning-crew-roles/planning-crew-roles.component';

/** One place of a game's crew, as a row of the grid. */
export interface GridRow {
  position: string;
  slot: number;
  label: string;
  /** The first row of its position: the name of the position is only shown there. */
  first: boolean;
}

export interface GridView {
  all: boolean;
  kind: 'so' | 'nso';
}

/** The cell being edited. `version` is the version of the entry when the editor was opened: a change by someone else in between is a conflict. */
export interface CellEditor {
  key: string;
  gameId: number;
  position: string;
  slot: number;
  entry?: CrewAssignment;
  version?: number;
  query: string;
  error?: string;
  /** Where the popup is shown (fixed on the screen, so no surrounding scroll area or header covers it). */
  style: Record<string, string>;
  /** Adding someone by hand: the derby name typed. */
  hand?: string;
  /** The official created for the typed name, kept in case the save failed: a retry uses them instead of creating the name again. */
  handCreated?: {name: string; id: number};
  conflict?: {message: string; current?: CrewAssignment | null; officialId: number | null};
  changedBy?: string;
}

/** The head positions: an official may combine one with one other position in a game. */
export const HEAD_POSITIONS = ['HR', 'HNSO'];

export interface Suggestion {
  official: Official;
  choice: CrewChoice;
}

type SidePanel = 'totals' | 'history' | 'crews' | 'proposal';

const POLL_SECONDS = 5;
const NOTICE_SECONDS = 3;
const VIEW_KEY = 'planning.crewView';
const POPUP_WIDTH = 260;
const POPUP_HEIGHT = 340;
const CHOICE_RANK: Record<string, number> = {first: 0, second: 1, applied: 2, 'not-applied': 3};

/** A crew place is keyed by game, position and slot. */
export function cellKey(gameId: number, position: string, slot: number): string {
  return `${gameId}|${position}|${slot}`;
}

/** The key that groups the cells of one official (their id, or the name for someone typed in without an id). */
export function officialKey(entry: {officialId?: number | null; officialName: string}): string | undefined {
  if (entry.officialId) {
    return `id:${entry.officialId}`;
  }
  return entry.officialName.trim() ? `name:${entry.officialName.trim().toLowerCase()}` : undefined;
}

/** The planning grid of an event: games in columns grouped by day, the places of the crews in rows. Several people edit it at once. */
@Component({
  selector: 'app-planning-crew',
  templateUrl: './planning-crew.component.html',
  styleUrls: ['./planning-crew.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    IconComponent,
    PlanningCrewTotalsComponent,
    PlanningCrewHistoryComponent,
    PlanningCrewCrewsComponent,
    PlanningCrewProposalComponent,
    PlanningCrewRolesComponent
  ]
})
export class PlanningCrewComponent implements OnInit, OnDestroy {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private screenService = inject(ScreenService);
  private userStorage = inject(UserStorageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  eventId!: number;
  event?: PlanningEvent;
  games: PlannedGame[] = [];
  positions: PlanningPosition[] = [];
  officials: Official[] = [];
  applications: OfficialApplication[] = [];
  entries: CrewAssignment[] = [];
  changes: CrewChange[] = [];
  totals: CrewTotal[] = [];
  crews: EventCrew[] = [];
  roles: EventRole[] = [];
  links: GameCrewLink[] = [];
  canEdit = false;
  loading = true;
  narrow = false;
  panel: SidePanel = 'totals';
  view: GridView = {all: false, kind: 'so'};
  /** The official whose cells are highlighted (the mouse is over one of their cells). */
  hover?: string;
  editor?: CellEditor;
  /** The notes dialog of an official. */
  notesDialog?: {application: OfficialApplication; name: string; notes: string};
  /** Shows a small "someone else has made edits" note for a few seconds. */
  othersEdited = false;
  /** Cells that changed under you, shown highlighted for a few seconds. */
  touched = new Set<string>();

  private cursor = 0;
  private entryMap = new Map<string, CrewAssignment>();
  private poller?: Subscription;
  private screenSubscription?: Subscription;
  private pollBusy = false;
  /** True while the grid is being loaded again: a poll then would see your own change as someone else's. */
  private reloading = false;
  /** Saves of yours that are on their way: a poll meanwhile could see them as someone else's changes. */
  private saving = 0;
  private noticeTimer?: ReturnType<typeof setTimeout>;
  private loadSubscription?: Subscription;
  /** Counts the loads: an answer to a poll that started before a load is out of date (the load sets the cursor again). */
  private generation = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
    });
    try {
      this.view = {...this.view, ...this.userStorage.get<GridView>(VIEW_KEY)};
    } catch {
      // Not signed in yet: the default view is fine.
    }
    this.screenSubscription = this.screenService.size$.subscribe(size => (this.narrow = !size.isAtLeast(ScreenSize.L_1200)));
    this.load();
    this.poller = interval(POLL_SECONDS * 1000).subscribe(() => this.poll());
  }

  ngOnDestroy(): void {
    this.poller?.unsubscribe();
    this.screenSubscription?.unsubscribe();
    this.loadSubscription?.unsubscribe();
    this.timers.forEach(clearTimeout);
    clearTimeout(this.noticeTimer);
  }

  /** Loads everything the grid shows. Used at the start and again after every change (yours or someone else's). */
  public load(): void {
    const id = this.eventId;
    this.generation++;
    this.reloading = true;
    // A newer load replaces an older one that is still on its way, so a slow answer can never put old data back.
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = forkJoin([
      this.planningService.getEvent(id),
      this.planningService.getEventActions(),
      this.planningService.getGames(id),
      this.planningService.getPositions(),
      this.planningService.getOfficials(id),
      this.planningService.getApplications(id),
      this.planningService.getEventCrew(id),
      this.planningService.getEventChanges(id),
      this.planningService.getCrewTotals(id),
      this.planningService.getEventCrews(id),
      this.planningService.getEventRoles(id),
      this.planningService.getGameCrews(id)
    ]).subscribe({
      next: ([event, actions, games, positions, officials, applications, entries, feed, totals, crews, roles, links]) => {
        this.event = event;
        this.canEdit = actions.includes(Action.EDIT);
        this.games = [...games].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.sequence - b.sequence || a.id - b.id);
        this.positions = positions;
        this.officials = officials;
        this.applications = applications;
        this.setEntries(entries);
        this.changes = feed.changes;
        this.cursor = feed.cursor;
        this.totals = totals;
        this.crews = crews;
        this.roles = roles;
        this.links = links;
        this.loading = false;
        this.reloading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load the crew planning'));
        this.loading = false;
        this.reloading = false;
      }
    });
  }

  /** Looks for changes by others; when there are any, the grid is loaded again and the cells that changed show it. */
  public poll(): void {
    if (this.loading || this.reloading || this.saving > 0 || this.pollBusy) {
      return;
    }
    this.pollBusy = true;
    const generation = this.generation;
    this.planningService.getEventChanges(this.eventId, this.cursor).subscribe({
      next: feed => {
        this.pollBusy = false;
        if (generation !== this.generation) {
          return; // the grid was loaded meanwhile (after your own change, say): that load has the newer cursor
        }
        this.cursor = feed.cursor;
        if (feed.changes.length) {
          this.onChangedByOthers(feed.changes);
        }
      },
      error: () => (this.pollBusy = false)
    });
  }

  private onChangedByOthers(changes: CrewChange[]): void {
    const touched = changes.flatMap(change => {
      const place = change.after ?? change.before;
      return place && change.gameId ? [{change, key: cellKey(change.gameId, place.position, place.slot)}] : [];
    });
    this.showNotice();
    touched.forEach(t => this.touched.add(t.key));
    const underEditor = this.editor && touched.find(t => t.key === this.editor!.key);
    if (this.editor && underEditor) {
      this.editor.changedBy = underEditor.change.by;
    }
    this.load();
    this.timers.push(setTimeout(() => touched.forEach(t => this.touched.delete(t.key)), 8000));
  }

  private showNotice(): void {
    this.othersEdited = true;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => (this.othersEdited = false), NOTICE_SECONDS * 1000);
  }

  private setEntries(entries: CrewAssignment[]): void {
    this.entries = entries;
    this.entryMap = new Map(entries.map(e => [cellKey(e.gameId, e.position, e.slot), e]));
  }

  //
  // Layout
  //

  /** The games of each day, in the order they are played. */
  get days(): {date: string; games: PlannedGame[]}[] {
    const days: {date: string; games: PlannedGame[]}[] = [];
    for (const game of this.games) {
      const date = toLocalInput(game.startTime).substring(0, 10);
      const day = days.find(d => d.date === date);
      if (day) {
        day.games.push(game);
      } else {
        days.push({date, games: [game]});
      }
    }
    return days;
  }

  /** The sections shown: skating officials above non-skating officials, or one of them. */
  get sections(): {kind: 'so' | 'nso'; title: string; rows: GridRow[]}[] {
    const kinds: ('so' | 'nso')[] = this.view.all ? ['so', 'nso'] : [this.view.kind];
    return kinds.map(kind => ({
      kind,
      title: kind === 'so' ? 'Skating officials' : 'Non-skating officials',
      rows: this.positions
        .filter(p => p.kind === kind)
        .flatMap(p =>
          Array.from({length: p.slots}, (_, i) => ({
            position: p.code,
            slot: i + 1,
            label: p.slots > 1 ? `${p.code} ${i + 1}` : p.code,
            first: i === 0
          }))
        )
    }));
  }

  public gameTime(game: PlannedGame): string {
    return toLocalInput(game.startTime).substring(11, 16);
  }

  public gameTitle(game: PlannedGame): string {
    return game.homeTeamName || game.awayTeamName
      ? `${game.homeTeamName || 'TBD'} - ${game.awayTeamName || 'TBD'}`
      : `Game ${game.sequence}`;
  }

  public crewOfGame(gameId: number): number | null {
    return this.links.find(l => l.gameId === gameId)?.crewId ?? null;
  }

  public entry(gameId: number, row: GridRow): CrewAssignment | undefined {
    return this.entryMap.get(cellKey(gameId, row.position, row.slot));
  }

  public cellClass(gameId: number, row: GridRow): Record<string, boolean> {
    const entry = this.entry(gameId, row);
    const key = cellKey(gameId, row.position, row.slot);
    return {
      filled: !!entry?.officialName,
      highlight: !!this.hover && !!entry && officialKey(entry) === this.hover,
      touched: this.touched.has(key),
      editing: this.editor?.key === key,
      [`choice-${entry?.choice ?? 'not-applied'}`]: !!entry?.officialName
    };
  }

  public setHover(gameId?: number, row?: GridRow): void {
    const entry = gameId === undefined || !row ? undefined : this.entry(gameId, row);
    this.hover = entry ? officialKey(entry) : undefined;
  }

  public hoverOfficial(key?: string): void {
    this.hover = key;
  }

  public setView(change: Partial<GridView>): void {
    this.view = {...this.view, ...change};
    try {
      this.userStorage.set(VIEW_KEY, this.view);
    } catch {
      // Not signed in: the choice is just not remembered.
    }
  }

  public showPanel(panel: SidePanel): void {
    this.panel = panel;
  }

  //
  // Editing a cell
  //

  public openEditor(gameId: number, row: GridRow, event?: Event): void {
    if (!this.canEdit) {
      return;
    }
    const entry = this.entry(gameId, row);
    this.editor = {
      key: cellKey(gameId, row.position, row.slot),
      gameId,
      position: row.position,
      slot: row.slot,
      entry,
      version: entry?.version,
      query: '',
      style: this.popupStyle((event?.currentTarget as HTMLElement | null) ?? undefined)
    };
    setTimeout(() => this.focusAndFit('cell-search'));
  }

  /** Focuses a field of the popup (without scrolling the page away from the cell) and pulls the popup back inside the window. */
  private focusAndFit(testId: string): void {
    document.querySelector<HTMLInputElement>(`[data-testid=${testId}]`)?.focus({preventScroll: true});
    this.fitPopup();
  }

  /** The popup is measured after it is shown: when its content (for instance the Add / Back buttons) ends below the window, it moves up. */
  private fitPopup(): void {
    const popup = document.querySelector<HTMLElement>('[data-testid=cell-editor]');
    if (!popup || !this.editor) {
      return;
    }
    popup.scrollTop = 0;
    const rect = popup.getBoundingClientRect();
    const overflow = rect.bottom - (window.innerHeight - 8);
    if (overflow > 0) {
      const top = Math.max(8, rect.top - overflow);
      const left = this.editor.style['left'];
      this.editor.style = {left, top: `${top}px`, maxHeight: `${Math.max(window.innerHeight - top - 8, 160)}px`};
    }
  }

  /** Puts the popup under the cell (above it when there is no room below), inside the window. */
  private popupStyle(cell?: HTMLElement): Record<string, string> {
    if (!cell) {
      return {};
    }
    const rect = cell.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPUP_WIDTH - 8));
    const below = window.innerHeight - rect.bottom;
    return below >= POPUP_HEIGHT || below >= rect.top
      ? {left: `${left}px`, top: `${rect.bottom}px`, maxHeight: `${Math.max(below - 8, 160)}px`}
      : {left: `${left}px`, bottom: `${window.innerHeight - rect.top}px`, maxHeight: `${Math.max(rect.top - 8, 160)}px`};
  }

  public startHand(): void {
    if (this.editor) {
      this.editor.hand = '';
      this.editor.error = undefined;
      setTimeout(() => this.focusAndFit('cell-hand-name'));
    }
  }

  public cancelHand(): void {
    if (this.editor) {
      this.editor.hand = undefined;
      this.editor.error = undefined;
      setTimeout(() => this.focusAndFit('cell-search'));
    }
  }

  public onHandName(event: Event): void {
    if (this.editor) {
      this.editor.hand = (event.target as HTMLInputElement).value;
    }
  }

  /** Adds the typed derby name as an official of this event (they did not apply) and puts them in the place. */
  public addByHand(): void {
    const editor = this.editor;
    const name = editor?.hand?.trim();
    if (!editor || !name) {
      return;
    }
    if (editor.handCreated?.name === name) {
      this.save(editor.handCreated.id);
      return;
    }
    this.planningService.createOfficial(this.eventId, name).subscribe({
      next: official => {
        editor.handCreated = {name, id: official.id};
        this.officials = [...this.officials, official];
        this.planningService.getCrewTotals(this.eventId).subscribe(totals => (this.totals = totals));
        this.save(official.id);
      },
      error: error => (editor.error = errorText(error))
    });
  }

  /** The popup is fixed on the screen: it would stay behind when the grid scrolls or the window changes size. */
  @HostListener('window:resize')
  public closeEditor(): void {
    this.editor = undefined;
  }

  public onQuery(event: Event): void {
    if (this.editor) {
      this.editor.query = (event.target as HTMLInputElement).value;
    }
  }

  /** The officials the pickers offer: those with an active application, and those added by hand (no application at all). */
  get applicants(): Official[] {
    const active = new Set(this.applications.filter(a => a.status === 'active').map(a => a.officialId));
    const applied = new Set(this.applications.map(a => a.officialId));
    return this.officials.filter(o => active.has(o.id) || !applied.has(o.id));
  }

  /** Officials matching what was typed. Applicants for the position come first (first choice, then second, then the rest), non-applicants after. */
  get suggestions(): Suggestion[] {
    if (!this.editor) {
      return [];
    }
    const position = this.editor.position;
    const query = this.editor.query.trim().toLowerCase();
    const applicationOf = new Map(this.applications.map(a => [a.officialId, a]));
    const taken = this.placedPositions(this.editor.gameId, this.editor.entry?.id);
    return this.applicants
      .filter(o => o.derbyName.toLowerCase().includes(query) && this.canTake(taken.get(o.id) ?? [], position))
      .map(official => {
        const application = applicationOf.get(official.id);
        const choice: CrewChoice = !application ? null : this.choiceFor(application, position);
        return {official, choice};
      })
      .sort((a, b) => this.rank(a.choice) - this.rank(b.choice) || a.official.derbyName.localeCompare(b.official.derbyName))
      .slice(0, 12);
  }

  /** The positions each official already holds in the game, leaving out the place being edited. */
  private placedPositions(gameId: number, ignoreId?: number): Map<number, string[]> {
    const placed = new Map<number, string[]>();
    for (const entry of this.entries.filter(e => e.gameId === gameId && e.officialId && e.id !== ignoreId)) {
      placed.set(entry.officialId!, [...(placed.get(entry.officialId!) ?? []), entry.position]);
    }
    return placed;
  }

  /** The game rule: one position per official, except a head (HR, HNSO) who may add one other position; never skating with non-skating. */
  private canTake(held: string[], position: string): boolean {
    if (!held.length) {
      return true;
    }
    const kind = (code: string) => this.positions.find(p => p.code === code)?.kind;
    return (
      held.length === 1 &&
      !held.includes(position) &&
      kind(held[0]) === kind(position) &&
      [held[0], position].some(c => HEAD_POSITIONS.includes(c))
    );
  }

  private choiceFor(application: OfficialApplication, position: string): CrewChoice {
    const levels = application.positionLevels ?? {};
    if (!application.positions.includes(position)) {
      return 'not-applied';
    }
    return levels[position] === 1 ? 'first' : levels[position] === 2 ? 'second' : 'applied';
  }

  private rank(choice: CrewChoice): number {
    return choice ? CHOICE_RANK[choice] : 4;
  }

  public pick(official: Official): void {
    this.save(official.id);
  }

  public pickFirst(): void {
    const first = this.suggestions[0];
    if (first) {
      this.pick(first.official);
    }
  }

  public clear(): void {
    this.save(null);
  }

  /** Puts the official (or nobody) in the place being edited. A change by someone else in the meantime is shown as a conflict. */
  private save(officialId: number | null, version = this.editor?.version): void {
    const editor = this.editor;
    if (!editor) {
      return;
    }
    const entry = editor.entry;
    this.saving++;
    this.generation++; // a poll already on its way may see this save: its answer is out of date
    const done = () => {
      this.saving--;
      this.editor = undefined;
      this.load();
    };
    const failed = (error: {status?: number; error?: {message?: string; current?: CrewAssignment | null} & Record<string, unknown>}) => {
      this.saving--;
      if (error?.status === 409) {
        editor.conflict = {
          message: error.error?.message ?? 'Someone else just changed this cell.',
          current: error.error?.current,
          officialId
        };
        editor.error = undefined;
        this.load();
      } else {
        editor.error = this.errorText(error);
      }
    };
    if (!entry) {
      if (officialId === null) {
        this.closeEditor();
        return;
      }
      this.planningService
        .createCrew({gameId: editor.gameId, position: editor.position, slot: editor.slot, officialId})
        .subscribe({next: done, error: failed});
    } else if (officialId === null) {
      this.planningService.deleteCrew(entry.id, version).subscribe({next: done, error: failed});
    } else {
      this.planningService.updateCrew(entry.id, {officialId, version: version ?? entry.version}).subscribe({next: done, error: failed});
    }
  }

  /** After a conflict: keep what the other person did. */
  public keepTheirs(): void {
    this.closeEditor();
    this.load();
  }

  /** After a conflict: do your change on top of what the other person did. */
  public applyMine(): void {
    const editor = this.editor;
    if (!editor?.conflict) {
      return;
    }
    // Their change may have removed the cell (then the place is filled again), or someone filled an empty place meanwhile (no current in the answer).
    const officialId = editor.conflict.officialId;
    const current = editor.conflict.current ?? this.entryMap.get(editor.key);
    editor.entry = current;
    editor.version = current?.version;
    editor.conflict = undefined;
    this.save(officialId, current?.version);
  }

  public errorText(error: {error?: unknown} | undefined): string {
    const body = error?.error;
    if (body && typeof body === 'object') {
      const first = Object.values(body as Record<string, unknown>)[0];
      return Array.isArray(first) ? String(first[0]) : String(first);
    }
    return 'Failed to save';
  }

  //
  // Game crews
  //

  public setGameCrew(game: PlannedGame, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.planningService.setGameCrew(game.id, value ? Number(value) : null).subscribe({
      next: () => this.load(),
      error: () => this.notificationService.show(Message.error('Failed to set the crew of the game'))
    });
  }

  public crewName(gameId: number): string {
    return this.crews.find(c => c.id === this.crewOfGame(gameId))?.name ?? '';
  }

  //
  // Notes of an official
  //

  /** The notes of each official for this event (from their application), shown in the totals. */
  get notes(): Record<number, string> {
    return Object.fromEntries(this.applications.filter(a => a.statusNote).map(a => [a.officialId, a.statusNote]));
  }

  public openNotes(officialId?: number | null): void {
    const application = this.applications.find(a => a.officialId === officialId);
    if (this.canEdit && application) {
      this.closeEditor();
      this.notesDialog = {application, name: this.officials.find(o => o.id === officialId)?.derbyName ?? '?', notes: application.statusNote};
      setTimeout(() => document.querySelector<HTMLInputElement>('[data-testid=status-note]')?.focus());
    }
  }

  public onNotesInput(event: Event): void {
    this.notesDialog!.notes = (event.target as HTMLInputElement).value;
  }

  public closeNotes(): void {
    this.notesDialog = undefined;
  }

  public saveNotes(remove = false): void {
    const {application, notes} = this.notesDialog!;
    this.notesDialog = undefined;
    this.planningService.updateApplication(application.id, {statusNote: remove ? '' : notes.trim()}).subscribe({
      next: updated => (this.applications = this.applications.map(a => (a.id === updated.id ? updated : a))),
      error: () => this.notificationService.show(Message.error('Failed to save the notes'))
    });
  }

  public goToEvent(): void {
    RouterTools.goToPlanningEvent(this.router, this.eventId);
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset(`${this.event?.name ?? 'Event'}: crew planning`)
        .withBackButton(() => this.goToEvent())
        .withContentWide(true)
    );
  }
}
