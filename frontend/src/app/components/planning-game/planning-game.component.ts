import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin, of} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {SessionService} from '../../services/session.service';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {Scope} from '../../models/scope';
import {SelectInfo} from '../../models/select-info';
import {Charter, CrewAssignment, Official, PlannedGame, PlanningPosition} from '../../models/planning/planning';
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

  readonly sides: Side[] = ['home', 'away'];
  eventId!: number;
  gameId?: number;
  game?: PlannedGame;
  charters: Charter[] = [];
  crew: CrewAssignment[] = [];
  officials: Official[] = [];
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
  charterRenderer = (id: unknown) => SelectInfo.of([this.charters.find(c => c.id === id)?.teamName ?? 'None']);

  constructor() {
    this.sessionService.hasScope(Scope.PLANNING_WRITE).subscribe(canEdit => {
      this.canEdit = canEdit;
      this.updatePage();
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
      this.gameId = RouterTools.toNumber(params, 'gameId');
    });
    this.refresh();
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
      this.gameId ? this.planningService.getPositions() : of([])
    ]).subscribe({
      next: ([game, charters, roster, crew, officials, positions]) => {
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

  get officialIds(): number[] {
    return this.officials.map(o => o.id);
  }

  public addCrew(): void {
    if (!this.game || !this.crewPosition || !this.crewOfficialId) {
      return;
    }
    this.planningService.createCrew({gameId: this.game.id, position: this.crewPosition, officialId: this.crewOfficialId}).subscribe({
      next: () => {
        this.crewError = '';
        this.crewPosition = undefined;
        this.refresh();
      },
      error: error => {
        const message = error?.error?.position ?? error?.error?.officialId;
        this.crewError = (Array.isArray(message) ? message[0] : message) || 'Failed to add to the crew';
      }
    });
  }

  public removeCrew(id: number): void {
    this.planningService.deleteCrew(id).subscribe({
      next: () => this.refresh(),
      error: () => this.notificationService.show(Message.error('Failed to remove from the crew'))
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
        .reset(hasGame ? `${this.game!.homeTeamName || 'TBD'} vs ${this.game!.awayTeamName || 'TBD'}` : 'New Game')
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
