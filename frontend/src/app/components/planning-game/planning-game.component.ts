import {ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin, interval, of} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {SessionService} from '../../services/session.service';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {Scope} from '../../models/scope';
import {SelectInfo} from '../../models/select-info';
import {
  Charter,
  charterLabel,
  CrewAssignment,
  CrewChange,
  Official,
  OfficialApplication,
  PlannedGame,
  PlanningPosition
} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';

type Side = 'home' | 'away';

/** An ISO timestamp as the local `yyyy-MM-ddTHH:mm` a datetime-local input expects. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

@Component({
  selector: 'app-planning-game',
  templateUrl: './planning-game.component.html',
  styleUrls: ['./planning-game.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, SelectComponent, CheckboxComponent]
})
export class PlanningGameComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private sessionService = inject(SessionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  /** Crew heads work at the same time: the crew is reloaded this often to show each other's changes. */
  static readonly POLL_MS = 5000;

  readonly sides: Side[] = ['home', 'away'];
  eventId!: number;
  gameId?: number;
  game?: PlannedGame;
  charters: Charter[] = [];
  crew: CrewAssignment[] = [];
  officials: Official[] = [];
  applications: OfficialApplication[] = [];
  changes: CrewChange[] = [];
  lastChangeId = 0;
  positions: PlanningPosition[] = [];
  crewPosition?: string;
  crewOfficialId?: number;
  crewError = '';
  charterIds: number[] = [];
  canEdit = false;
  loading = true;

  startTime = '';
  venue = '';
  sequence = 1;
  homeCharterId?: number;
  awayCharterId?: number;
  homeTeamName = '';
  awayTeamName = '';
  roster: Record<Side, Set<number>> = {home: new Set(), away: new Set()};
  errors: Record<string, string> = {};

  positionCodes = (): string[] => this.positions.map(p => p.code);
  positionRenderer = (code: unknown) => SelectInfo.of([this.positions.find(p => p.code === code)?.name ?? 'Choose a position']);
  officialRenderer = (id: unknown) => SelectInfo.of([this.officials.find(o => o.id === id)?.derbyName ?? 'Choose an official']);
  charterRenderer = (id: unknown) => {
    const charter = this.charters.find(c => c.id === id);
    return SelectInfo.of([charter ? charterLabel(charter) : 'None']);
  };
  readonly charterLabel = charterLabel;

  constructor() {
    this.sessionService
      .hasScope(Scope.PLANNING_WRITE)
      .pipe(takeUntilDestroyed())
      .subscribe(canEdit => {
        this.canEdit = canEdit;
        this.updatePage();
      });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
      this.gameId = RouterTools.toNumber(params, 'gameId');
    });
    // "Add game" under a day of the event comes with that day; the time is left to be set.
    const date = this.route.snapshot.queryParamMap?.get('date');
    if (!this.gameId && date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      this.startTime = `${date}T09:00`;
    }
    this.refresh();
    if (this.gameId) {
      interval(PlanningGameComponent.POLL_MS)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.pollCrew());
    }
  }

  /** Reloads the crew and the list of recent changes, so crew heads see what the others did. */
  public pollCrew(): void {
    if (!this.gameId) {
      return;
    }
    forkJoin([this.planningService.getCrew(this.gameId), this.planningService.getCrewChanges(this.gameId, this.lastChangeId)]).subscribe({
      next: ([crew, changes]) => {
        this.crew = crew;
        if (changes.length) {
          this.lastChangeId = changes[changes.length - 1].id;
          this.changes = [...changes.reverse(), ...this.changes].slice(0, 5);
        }
      },
      error: () => undefined // a failed poll is simply tried again
    });
  }

  get canSave(): boolean {
    return this.canEdit && !!this.startTime;
  }

  public charterOf(side: Side): Charter | undefined {
    // The roster follows the charter the game has been saved with, not an unsaved choice in the form.
    const saved = side === 'home' ? this.game?.homeCharterId : this.game?.awayCharterId;
    return this.charters.find(c => c.id === saved);
  }

  public refresh(): void {
    forkJoin([
      this.gameId ? this.planningService.getGame(this.gameId) : of(undefined),
      this.planningService.getCharters(this.eventId),
      this.gameId ? this.planningService.getRoster(this.gameId) : of({home: [], away: []}),
      this.gameId ? this.planningService.getCrew(this.gameId) : of([]),
      this.gameId ? this.planningService.getOfficials() : of([]),
      this.gameId ? this.planningService.getPositions() : of([]),
      this.gameId ? this.planningService.getApplications(this.eventId) : of([]),
      this.gameId ? this.planningService.getCrewChanges(this.gameId) : of([])
    ]).subscribe({
      next: ([game, charters, roster, crew, officials, positions, applications, changes]) => {
        this.applications = applications;
        this.changes = changes.slice(-5).reverse();
        this.lastChangeId = changes.length ? changes[changes.length - 1].id : 0;
        this.crew = crew;
        this.officials = officials;
        this.positions = positions;
        this.game = game;
        this.charters = charters;
        this.charterIds = charters.map(c => c.id);
        this.roster = {home: new Set(roster.home), away: new Set(roster.away)};
        if (game) {
          this.startTime = toLocalInput(game.startTime);
          this.venue = game.venue;
          this.sequence = game.sequence;
          this.homeCharterId = game.homeCharterId ?? undefined;
          this.awayCharterId = game.awayCharterId ?? undefined;
          this.homeTeamName = game.homeTeamName;
          this.awayTeamName = game.awayTeamName;
        }
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load game'));
        this.loading = false;
      }
    });
  }

  public setText(field: 'venue' | 'homeTeamName' | 'awayTeamName' | 'startTime', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
    this.updatePage();
  }

  public setCharter(side: Side, charterId: number | undefined): void {
    const charter = this.charters.find(c => c.id === charterId);
    if (side === 'home') {
      this.homeCharterId = charterId;
      this.homeTeamName = charter?.teamName ?? this.homeTeamName;
    } else {
      this.awayCharterId = charterId;
      this.awayTeamName = charter?.teamName ?? this.awayTeamName;
    }
  }

  public save(): void {
    const body = {
      eventId: this.eventId,
      startTime: new Date(this.startTime).toISOString(),
      venue: this.venue,
      sequence: this.sequence,
      homeCharterId: this.homeCharterId ?? null,
      awayCharterId: this.awayCharterId ?? null,
      homeTeamName: this.homeTeamName,
      awayTeamName: this.awayTeamName
    };
    const request = this.game ? this.planningService.updateGame(this.game.id, body) : this.planningService.createGame(body);
    request.subscribe({
      next: saved => {
        this.errors = {};
        if (this.game) {
          this.refresh();
        } else {
          RouterTools.goToPlanningGame(this.router, this.eventId, saved.id);
        }
      },
      error: error => {
        this.errors = error?.error && typeof error.error === 'object' ? error.error : {};
        this.notificationService.show(Message.error(Object.values(this.errors)[0]?.toString() || 'Failed to save game'));
      }
    });
  }

  /** Officials who can be put in the crew: not withdrawn and not excluded by the crew organisers. */
  get officialIds(): number[] {
    const unavailable = new Set(this.applications.filter(a => a.status !== 'active').map(a => a.officialId));
    return this.officials.filter(o => !unavailable.has(o.id)).map(o => o.id);
  }

  public changedBy(assignment: CrewAssignment): string {
    return assignment.updatedBy
      ? `${assignment.updatedBy}, ${new Date(assignment.updatedAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`
      : '';
  }

  public addCrew(): void {
    if (!this.game || !this.crewPosition || !this.crewOfficialId) {
      return;
    }
    this.planningService.createCrew({gameId: this.game.id, position: this.crewPosition, officialId: this.crewOfficialId}).subscribe({
      next: () => {
        this.crewError = '';
        this.crewPosition = undefined;
        this.pollCrew(); // only the crew and its changes: a full refresh would drop unsaved edits of the game form and roster
      },
      error: error => {
        const message = error?.error?.message ?? error?.error?.position ?? error?.error?.officialId;
        this.crewError = (Array.isArray(message) ? message[0] : message) || 'Failed to add to the crew';
        if (error?.status === 409) {
          this.pollCrew(); // somebody else changed the crew meanwhile: show how it looks now
        }
      }
    });
  }

  public removeCrew(assignment: CrewAssignment): void {
    this.planningService.deleteCrew(assignment.id, assignment.version).subscribe({
      next: () => this.pollCrew(),
      error: error => {
        this.notificationService.show(Message.error(error?.error?.message ?? 'Failed to remove from the crew'));
        this.pollCrew();
      }
    });
  }

  public toggleRoster(side: Side, charterSkaterId: number, playing: boolean): void {
    const next = new Set(this.roster[side]);
    if (playing) {
      next.add(charterSkaterId);
    } else {
      next.delete(charterSkaterId);
    }
    this.roster = {...this.roster, [side]: next};
  }

  public saveRoster(): void {
    if (!this.game) {
      return;
    }
    this.planningService.saveRoster(this.game.id, {home: [...this.roster.home], away: [...this.roster.away]}).subscribe({
      next: roster => {
        this.roster = {home: new Set(roster.home), away: new Set(roster.away)};
        this.notificationService.show(Message.success('Roster saved'));
      },
      error: () => this.notificationService.show(Message.error('Failed to save roster'))
    });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create('Delete Game', 'Delete this planned game?').withConfirm(() => {
        if (!this.game) {
          return;
        }
        this.planningService.deleteGame(this.game.id).subscribe({
          next: () => {
            this.notificationService.show(Message.success('Game deleted'));
            RouterTools.goToPlanningEvent(this.router, this.eventId);
          },
          error: () => this.notificationService.show(Message.error('Failed to delete game'))
        });
      })
    );
  }

  private updatePage(): void {
    const hasGame = !!this.game;
    this.pageService.invoke(page =>
      page
        .reset(hasGame ? `${this.game!.homeTeamName || 'TBD'} vs ${this.game!.awayTeamName || 'TBD'}` : this.gameId ? 'Game' : 'New Game')
        .withBackButton(() => RouterTools.goToPlanningEvent(this.router, this.eventId))
        .withActions([
          {
            text: 'Save',
            icon: 'save',
            visible: this.canEdit,
            enabled: this.canSave,
            active: true,
            primary: true,
            onClick: () => this.save()
          },
          {
            text: 'Delete',
            icon: 'delete',
            visible: this.canEdit && hasGame,
            enabled: hasGame,
            active: false,
            primary: false,
            onClick: () => this.delete()
          }
        ])
    );
  }
}
