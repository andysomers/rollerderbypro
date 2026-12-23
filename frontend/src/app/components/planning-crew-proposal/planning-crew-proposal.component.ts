import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnInit, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {
  CrewAssignment,
  EventCrew,
  Official,
  OfficialApplication,
  PlannedGame,
  PlanningPosition,
  ProposalCrew,
  ProposalGame,
  ProposalOptions
} from '../../models/planning/planning';
import {IconComponent} from '../icon/icon.component';

export type WizardStep = 'options' | 'preview' | 'totals' | 'accept';
export const WIZARD_STEPS: {step: WizardStep; label: string}[] = [
  {step: 'options', label: 'Options'},
  {step: 'preview', label: 'Preview'},
  {step: 'totals', label: 'Totals'},
  {step: 'accept', label: 'Accept'}
];

/** The number of games in a row on one day from which an official gets a warning. */
export const IN_A_ROW_WARNING = 3;

export interface PreviewColumn {
  position: string;
  slot: number;
  label: string;
}

export interface OfficialTotal {
  key: string;
  name: string;
  before: number;
  after: number;
  inARow: number;
}

/**
 * A wizard that makes a rule-based suggestion for the games' crews: options, a preview per game, the totals per official as they would be,
 * and acceptance. Nothing is saved until the last step (and accepting can be undone in the history). It can be run again afterwards.
 */
@Component({
  selector: 'app-planning-crew-proposal',
  imports: [IconComponent],
  templateUrl: './planning-crew-proposal.component.html',
  styleUrls: ['./planning-crew-proposal.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PlanningCrewProposalComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);

  @Input() eventId!: number;
  @Input() games: PlannedGame[] = [];
  /** The places as they are now; the wizard keeps its own copy from the moment the proposal is made, so the totals match the proposal. */
  @Input() entries: CrewAssignment[] = [];
  @Input() positions: PlanningPosition[] = [];
  @Input() officials: Official[] = [];
  @Input() applications: OfficialApplication[] = [];
  /** The crews as they are now (their heads are prefilled in the options). */
  @Input() eventCrews: EventCrew[] = [];
  @Output() changed = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  readonly steps = WIZARD_STEPS;
  step: WizardStep = 'options';
  options: ProposalOptions = {};
  proposal: ProposalGame[] = [];
  /** The members each crew would have, when crews are built from the applications. */
  lineup: ProposalCrew[] = [];
  /** The games (ids) of the proposal that will be accepted. */
  selected = new Set<number>();
  /** The days left out of the proposal (all days are included by default). */
  skippedDays = new Set<string>();
  busy = false;
  private snapshot: CrewAssignment[] = [];
  private proposedWith?: string;

  ngOnInit(): void {
    const heads: NonNullable<ProposalOptions['heads']> = {};
    this.eventCrews.forEach((crew, index) => {
      for (const member of crew.members) {
        if (member.position === 'HR' || member.position === 'HNSO')
          heads[index + 1] = {...heads[index + 1], [member.position]: member.officialId};
      }
    });
    this.options = {...this.options, crews: Math.max(1, this.eventCrews.length), extra: 0, heads};
  }

  /** The numbers (1-based) of the crews that are built. */
  get crewNumbers(): number[] {
    return Array.from({length: this.options.crews ?? 0}, (_, i) => i + 1);
  }

  public crewLabel(number: number): string {
    return this.eventCrews[number - 1]?.name ?? `Crew ${number} (new)`;
  }

  public setCrews(event: Event): void {
    const value = Math.floor(Number((event.target as HTMLInputElement).value));
    this.options = {...this.options, crews: Math.min(10, Math.max(0, Number.isFinite(value) ? value : 0))};
  }

  public setExtra(event: Event): void {
    const value = Math.floor(Number((event.target as HTMLInputElement).value));
    this.options = {...this.options, extra: Math.min(5, Math.max(0, Number.isFinite(value) ? value : 0))};
  }

  /** The officials who can be picked as HR or HNSO: those with an active application for it, and whoever is chosen already. */
  public headChoices(position: 'HR' | 'HNSO', number: number): Official[] {
    const chosen = this.headOf(number, position);
    const active = new Set(this.applications.filter(a => a.status === 'active' && a.positions.includes(position)).map(a => a.officialId));
    return this.officials.filter(o => active.has(o.id) || o.id === chosen);
  }

  public headOf(number: number, position: 'HR' | 'HNSO'): number | undefined {
    return this.options.heads?.[number]?.[position];
  }

  public setHead(number: number, position: 'HR' | 'HNSO', event: Event): void {
    const id = Number((event.target as HTMLSelectElement).value) || undefined;
    const heads = {...this.options.heads, [number]: {...this.options.heads?.[number], [position]: id}};
    this.options = {...this.options, heads};
  }

  /** Places in the preview whose official has no experience in the position they would get. */
  get flagCount(): number {
    const places = this.chosen.reduce((sum, g) => sum + g.places.filter(p => p.experience === false).length, 0);
    return places + this.lineup.reduce((sum, c) => sum + c.members.filter(m => m.experience === false).length, 0);
  }

  get newCrewCount(): number {
    return this.lineup.filter(c => c.isNew).length;
  }

  get newMemberCount(): number {
    return this.lineup.reduce((sum, c) => sum + c.members.filter(m => m.source !== 'existing').length, 0);
  }

  get stepIndex(): number {
    return this.steps.findIndex(s => s.step === this.step);
  }

  /** The days with games, in date order. */
  get days(): string[] {
    return [...new Set(this.games.map(g => g.startTime.substring(0, 10)))].sort();
  }

  public toggleDay(day: string): void {
    const skipped = new Set(this.skippedDays);
    if (skipped.has(day)) skipped.delete(day);
    else skipped.add(day);
    this.skippedDays = skipped;
  }

  private dayOf(gameId: number): string {
    return this.games.find(g => g.id === gameId)?.startTime.substring(0, 10) ?? '';
  }

  private get choiceKey(): string {
    return JSON.stringify([this.options, [...this.skippedDays].sort()]);
  }

  public toggle(option: keyof ProposalOptions): void {
    this.options = {...this.options, [option]: !this.options[option]};
  }

  public gameName(gameId: number): string {
    const game = this.games.find(g => g.id === gameId);
    return game ? `${game.startTime.substring(5, 10)} ${game.homeTeamName || 'TBD'} - ${game.awayTeamName || 'TBD'}` : `Game ${gameId}`;
  }

  public gameTime(gameId: number): string {
    const game = this.games.find(g => g.id === gameId);
    return game ? `${game.startTime.substring(5, 10)} ${game.startTime.substring(11, 16)}` : '';
  }

  public gameTeams(gameId: number): string {
    const game = this.games.find(g => g.id === gameId);
    return game ? `${game.homeTeamName || 'TBD'} - ${game.awayTeamName || 'TBD'}` : `Game ${gameId}`;
  }

  /** The proposed place columns, in the order of the positions. */
  get columns(): PreviewColumn[] {
    const seen = new Map<string, PreviewColumn>();
    for (const game of this.proposal) {
      for (const place of game.places) {
        const key = `${place.position}:${place.slot}`;
        if (!seen.has(key)) {
          const slots = this.positions.find(p => p.code === place.position)?.slots ?? 1;
          seen.set(key, {
            position: place.position,
            slot: place.slot,
            label: slots > 1 ? `${place.position} ${place.slot}` : place.position
          });
        }
      }
    }
    const order = (code: string) => {
      const index = this.positions.findIndex(p => p.code === code);
      return index < 0 ? this.positions.length : index;
    };
    return [...seen.values()].sort((a, b) => order(a.position) - order(b.position) || a.slot - b.slot);
  }

  public placeOf(game: ProposalGame, column: PreviewColumn) {
    return game.places.find(p => p.position === column.position && p.slot === column.slot);
  }

  /** Whether a game of the proposal has something to accept. */
  public hasChanges(game: ProposalGame): boolean {
    return game.places.length > 0 || game.crewSuggested;
  }

  get gridColumns(): string {
    return `32px 110px minmax(140px, 1.5fr) minmax(90px, 1fr) repeat(${this.columns.length}, minmax(110px, 1fr))`;
  }

  /** Sum of the column minimums and gaps: every row is at least this wide, so headers and separators span the scrolled width. */
  get rowMinWidth(): string {
    return `${32 + 110 + 140 + 90 + 110 * this.columns.length + 8 * (4 + this.columns.length)}px`;
  }

  get chosen(): ProposalGame[] {
    return this.proposal.filter(g => this.selected.has(g.gameId));
  }

  get placeCount(): number {
    return this.chosen.reduce((sum, g) => sum + g.places.length, 0);
  }

  get replaceCount(): number {
    return this.chosen.reduce((sum, g) => sum + g.places.filter(p => p.action === 'replace').length, 0);
  }

  get crewCount(): number {
    return this.chosen.filter(g => g.crewSuggested).length;
  }

  public isSelected(gameId: number): boolean {
    return this.selected.has(gameId);
  }

  public toggleGame(gameId: number): void {
    const selected = new Set(this.selected);
    if (selected.has(gameId)) selected.delete(gameId);
    else selected.add(gameId);
    this.selected = selected;
  }

  public selectAll(all: boolean): void {
    this.selected = new Set(all ? this.proposal.filter(g => this.hasChanges(g)).map(g => g.gameId) : []);
  }

  get allSelected(): boolean {
    const open = this.proposal.filter(g => this.hasChanges(g));
    return open.length > 0 && open.every(g => this.selected.has(g.gameId));
  }

  /** The games each official is on (game ids), as planned now and as they would be with the selected games of the proposal. */
  private plannedGames(after: boolean): Map<string, {name: string; games: Set<number>}> {
    const result = new Map<string, {name: string; games: Set<number>}>();
    const add = (name: string, gameId: number) => {
      // By name: places entered by hand may have no official id, and the same person must count once.
      const key = name.trim().toLowerCase();
      if (!result.has(key)) result.set(key, {name, games: new Set()});
      result.get(key)!.games.add(gameId);
    };
    const replaced = new Set<number>();
    if (after) {
      for (const game of this.chosen) for (const place of game.places) if (place.current) replaced.add(place.current.id);
    }
    for (const entry of this.snapshot) {
      if (entry.officialName && !replaced.has(entry.id)) add(entry.officialName, entry.gameId);
    }
    if (after) {
      for (const game of this.chosen) for (const place of game.places) add(place.officialName, game.gameId);
    }
    return result;
  }

  /** The longest run of games in a row on one day (the games in play order). */
  private longestRun(gameIds: Set<number>): number {
    let longest = 0,
      run = 0,
      day = '';
    for (const game of this.games) {
      const thisDay = game.startTime.substring(0, 10);
      if (gameIds.has(game.id)) {
        run = thisDay === day ? run + 1 : 1;
        day = thisDay;
        longest = Math.max(longest, run);
      } else {
        run = 0;
      }
    }
    return longest;
  }

  /** What each official would have after the selected games are accepted. */
  get officialTotals(): OfficialTotal[] {
    const before = this.plannedGames(false),
      after = this.plannedGames(true);
    return [...after.entries()]
      .map(([key, value]) => ({
        key,
        name: value.name,
        before: before.get(key)?.games.size ?? 0,
        after: value.games.size,
        inARow: this.longestRun(value.games)
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  public warns(total: OfficialTotal): boolean {
    return total.inARow >= IN_A_ROW_WARNING;
  }

  get warningCount(): number {
    return this.officialTotals.filter(t => this.warns(t)).length;
  }

  public next(): void {
    if (this.step === 'options') {
      // Going back to the options and on again keeps the ticks, unless the options changed.
      if (this.proposedWith === this.choiceKey) this.step = 'preview';
      else this.propose();
    } else this.step = this.steps[this.stepIndex + 1].step;
  }

  public back(): void {
    this.step = this.steps[Math.max(0, this.stepIndex - 1)].step;
  }

  public propose(): void {
    this.busy = true;
    this.planningService.getCrewProposal(this.eventId, this.options).subscribe({
      next: proposal => {
        this.busy = false;
        this.lineup = proposal.crews;
        this.proposal = proposal.games.filter(g => !this.skippedDays.has(this.dayOf(g.gameId)));
        this.snapshot = this.entries;
        this.proposedWith = this.choiceKey;
        this.selected = new Set(this.proposal.filter(g => this.hasChanges(g)).map(g => g.gameId));
        this.step = 'preview';
      },
      error: () => {
        this.busy = false;
        this.notificationService.show(Message.error('Failed to make a proposal'));
      }
    });
  }

  /** Saves the selected games and closes the wizard; places that were changed meanwhile are skipped and reported. */
  public accept(): void {
    const gameIds = this.chosen.map(g => g.gameId);
    this.busy = true;
    this.planningService.acceptCrewProposal(this.eventId, gameIds, this.options).subscribe({
      next: result => {
        this.busy = false;
        this.notificationService.show(Message.success(`${result.applied} place(s) filled`));
        for (const s of result.skipped) {
          this.notificationService.show(
            Message.error(`${this.gameName(s.gameId)}${s.position ? ` ${s.position} ${s.slot}` : ''}: ${s.reason}`)
          );
        }
        this.changed.emit();
        this.closed.emit();
      },
      error: () => {
        this.busy = false;
        this.notificationService.show(Message.error('Failed to accept the proposal'));
      }
    });
  }
}
