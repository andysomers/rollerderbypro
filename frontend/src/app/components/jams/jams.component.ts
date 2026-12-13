import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  Signal,
  ViewChild,
  inject,
} from '@angular/core';
import { StateSubject } from '../../tools/state.subject';
import { forkJoin } from 'rxjs';
import { Team } from '../../models/team';
import { Game } from '../../models/game';
import { Action } from '../../models/action';
import { JamMerge } from '../../tools/jam-merge';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { JamService } from '../../services/jam.service';
import { NotificationService } from '../../services/notification.service';
import { ActivatedRoute, Router } from '@angular/router';
import { JamsState, JamViewData } from './jams.state';
import { RouterTools } from '../../tools/router.tools';
import { Message } from '../../models/message';
import { ColorTools } from '../../tools/color.tools';
import { Skater } from '../../models/skater';
import { Jam } from '../../models/jam';
import { JamExtraData } from '../../models/jam-extra-data';
import { TrackSegment } from '../../models/track-segment';
import { TeamLineService } from '../../services/team-line.service';
import { TeamLine } from '../../models/team-line';
import { PredictionTools } from '../../tools/predictionTools';
import { LapInfo } from '../../models/lapInfo';
import { Objects } from '../../tools/objects';
import { DialogOptions } from '../../models/dialog-options';
import { DialogService } from '../../services/dialog.service';
import { Tabs } from '../../models/tabs';
import { Tab } from '../../models/tab';
import { PageService } from '../../services/page.service';
import { RendererTools } from '../../tools/renderer.tools';
import { SelectComponent } from '../select/select.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { IconComponent } from '../icon/icon.component';
import { TrackComponent } from '../track/track.component';

@Component({
  selector: 'app-jams',
  templateUrl: './jams.component.html',
  styleUrls: ['./jams.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SelectComponent, CheckboxComponent, IconComponent, TrackComponent],
})
export class JamsComponent implements OnInit, AfterViewInit, OnDestroy {
  private teamService = inject(TeamService);
  private teamLineService = inject(TeamLineService);
  private skaterService = inject(SkaterService);
  private gameService = inject(GameService);
  private jamService = inject(JamService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected readonly RendererTools = RendererTools;

  @ViewChild('jamList') jamList!: ElementRef;

  readonly periodIndices = [0, 1];
  readonly penaltyCounts = [0, 1, 2, 3, 4];
  refreshTimeoutReference: ReturnType<typeof setTimeout> | undefined;
  refreshTimeout = 3000; // Increased from 1000ms to reduce server load

  // Static per-game data, fetched once when the game loads and reused on every poll.
  private team1?: Team;
  private team2?: Team;
  private skaters1: Skater[] = [];
  private skaters2: Skater[] = [];
  private lines1: TeamLine[] = [];
  private lines2: TeamLine[] = [];
  private actions: Action[] = [];

  state$: StateSubject<JamsState> = new StateSubject<JamsState>(
    JamsState.create(),
  );

  // Pre-computed view data for each period - computed once per state change
  periodJamData$: Signal<JamViewData[][]>;

  // Static options (don't change per jam)
  backgroundColors$: Signal<string[]>;
  lineOptions$: Signal<TeamLine[][]>;
  jammerOptions$: Signal<Skater[][]>;
  pivotOptions$: Signal<Skater[][]>;
  blockerOptions$: Signal<Skater[][]>;
  skaterHighlights$: Signal<(Skater | undefined)[][][]>;
  lineHighlight$: Signal<(TeamLine | undefined)[][]>;
  showPivot$: Signal<boolean[]>;
  canEdit$: Signal<boolean>;
  canEditJams$: Signal<boolean>;
  periodScores$: Signal<number[][]>;
  totalScores$: Signal<number[]>;
  isFinished$: Signal<boolean>;
  trackWidth$: Signal<number>;

  constructor() {
    // Simple state-derived signals
    this.showPivot$ = this.state$.signal((state) => state.data.showPivot);
    this.canEdit$ = this.state$.signal((state) => state.canEdit);
    this.canEditJams$ = this.state$.signal((state) => state.canEditJams);
    this.periodScores$ = this.state$.signal((state) => state.data.periodScores);
    this.isFinished$ = this.state$.signal(
      (state) => !!state.data.game?.isFinished,
    );
    this.trackWidth$ = this.state$.signal((state) => state.data.trackWidth);
    this.totalScores$ = this.state$.signal((state) => [
      state.data.periodScores[0][0] + state.data.periodScores[0][1],
      state.data.periodScores[1][0] + state.data.periodScores[1][1],
    ]);

    // Pre-computed jam view data - computed ONCE per state change, not per-jam
    this.periodJamData$ = this.state$.signal(
      (state) => state.data.periodJamData,
    );

    // Page service subscription
    this.state$
      .get((state) => ({
        team1Name: state.team1Name,
        team2Name: state.team2Name,
        game: state.data.game,
        autoRefresh: state.data.autoRefresh,
        showPivot: state.data.showPivot,
        smartCompletion: state.data.smartCompletion,
      }))
      .subscribe((data) => {
        this.pageService.invoke((page) =>
          page
            .reset(data.team1Name + ' vs ' + data.team2Name)
            .withBackButton(() => this.goToGames())
            .withActions([
              {
                text: 'Auto Refresh',
                icon: 'refresh_auto',
                visible: true,
                enabled: true,
                primary: false,
                active: data.autoRefresh,
                onClick: () => this.toggleAutoRefresh(),
              },
              {
                text: data.game?.isLive ? 'Live' : 'Go Live',
                icon: 'live',
                visible: true,
                enabled: true,
                primary: false,
                active: !!data.game?.isLive,
                onClick: () => this.toggleLiveStatistics(),
              },
              {
                text: 'Auto Complete',
                icon: 'magic',
                visible: true,
                enabled: true,
                primary: false,
                active: data.smartCompletion,
                onClick: () => this.toggleSmartCompletion(),
              },
            ])
            .withTabs(
              Tabs.of(
                [
                  Tab.of('Info', true, () => this.goToGame()),
                  Tab.of('Jams'),
                  Tab.of('Jams 🆕', Objects.isNotNull(data.game?.id), () =>
                    this.goToGameJams2(),
                  ),
                  Tab.of('Stats', Objects.isNotNull(data.game?.id), () =>
                    this.goToGameStats(),
                  ),
                ],
                1,
              ),
            ),
        );
      });

    // Static options - computed once when skaters/lines change
    this.backgroundColors$ = this.state$.getSignal(
      (state) => state.data.game,
      (game) => ColorTools.teamColors(game?.teamColorHex1, game?.teamColorHex2),
    );
    this.lineOptions$ = this.state$.signal((state) => [
      state.data.lines1,
      state.data.lines2,
    ]);
    this.jammerOptions$ = this.state$.getSignal(
      (state) => ({
        skaters1: state.data.skaters1,
        skaters2: state.data.skaters2,
      }),
      (data) => [
        data.skaters1.filter((skater) => skater.isJammer),
        data.skaters2.filter((skater) => skater.isJammer),
      ],
    );
    this.pivotOptions$ = this.state$.getSignal(
      (state) => ({
        skaters1: state.data.skaters1,
        skaters2: state.data.skaters2,
      }),
      (data) => [
        data.skaters1.filter((skater) => skater.isPivot),
        data.skaters2.filter((skater) => skater.isPivot),
      ],
    );
    this.blockerOptions$ = this.state$.signal((state) => [
      state.data.skaters1,
      state.data.skaters2,
    ]);
    this.skaterHighlights$ = this.state$.signal(
      (state) => state.data.skaterHighlights,
    );
    this.lineHighlight$ = this.state$.signal(
      (state) => state.data.lineHighlights,
    );
  }

  // Helper methods moved from state to avoid async pipe
  getHeatMapEditable(
    periodIndex: number,
    jamIndex: number,
    teamIndex: number,
  ): boolean {
    return this.state$
      .getValue()
      .getHeatMapEditable(periodIndex, jamIndex, teamIndex);
  }

  getTeamColor(teamIndex: number): string {
    return this.state$.getValue().getTeamColor(teamIndex);
  }

  getLapInfos(
    periodIndex: number,
    jamIndex: number,
    teamIndex: number,
  ): LapInfo[] {
    return this.state$.getValue().getLapInfos(periodIndex, jamIndex, teamIndex);
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, (params) => {
      const id = RouterTools.toNumber(params, 'gameId');
      this.state$.invoke((state) => state.withQueryId(id));
    });
    this.state$
      .get((state) => '' + state.data.gameId)
      .subscribe(() => {
        this.refresh();
      });
  }

  ngOnDestroy(): void {
    clearInterval(this.refreshTimeoutReference);
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      const jamListWidth = this.jamList.nativeElement.offsetWidth;
      this.state$.invoke((state) =>
        state.withTrackWidth((jamListWidth - 300) / 2),
      );
    });
    this.refreshJams();
  }

  public toggleSmartCompletion(): void {
    this.state$.invoke((state) =>
      state.withSmartCompletion(!state.data.smartCompletion),
    );
  }

  public toggleShowPivot(teamIndex: number): void {
    this.state$.invoke((state) =>
      state.withShowPivot(teamIndex, !state.data.showPivot[teamIndex]),
    );
  }

  public toggleLiveStatistics(): void {
    const state = this.state$.getValue();
    const game = state.data.game;
    if (!game) {
      return;
    }

    if (!game.isLive) {
      this.doToggleLiveStatistics();
    } else {
      this.dialogService.show(
        DialogOptions.create(
          'Stop Live Statistics',
          'Are you sure you want to end live stats?',
        ).withConfirm(() => this.doToggleLiveStatistics()),
      );
    }
  }

  private doToggleLiveStatistics(): void {
    const state = this.state$.getValue();
    const game = state.data.game;
    if (!game) {
      return;
    }
    this.gameService.update(game.id, { isLive: !game.isLive }).subscribe({
      next: (game) => {
        this.state$.invoke((state) => state.refreshGame(game));
      },
      error: () => {
        this.notificationService.show(
          Message.error(`Failed to toggle live statistics`),
        );
      },
    });
  }

  public toggleGameFinished(): void {
    const state = this.state$.getValue();
    const game = state.data.game;
    if (!game) {
      return;
    }

    this.gameService
      .update(game.id, { isFinished: !game.isFinished })
      .subscribe({
        next: (game) => {
          this.state$.invoke((state) => state.refreshGame(game));
        },
        error: () => {
          this.notificationService.show(
            Message.error(`Failed to toggle game finished`),
          );
        },
      });
  }

  public gameId(): number | undefined {
    return this.state$.getValue().data.gameId;
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const gameId = state.data.gameId;
    if (!gameId) {
      this.state$.invoke((state) => state.refreshGame(undefined));
      return;
    }

    this.gameService.oneById(gameId).subscribe({
      next: (game) => {
        this.state$.invoke((state) => state.refreshGame(game));
        this.loadStaticThenRefresh(game);
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to load game`));
      },
    });
  }

  // Teams, skaters, lines and actions don't change during a game, so fetch them
  // once up front (with a full jam set) and let polling fetch only game + jam deltas.
  private loadStaticThenRefresh(game: Game): void {
    forkJoin([
      this.teamService.getTeam(game.teamId1),
      this.teamService.getTeam(game.teamId2),
      this.skaterService.getSkatersByTeamId(game.teamId1),
      this.skaterService.getSkatersByTeamId(game.teamId2),
      this.teamLineService.getTeamLinesByTeamId(game.teamId1),
      this.teamLineService.getTeamLinesByTeamId(game.teamId2),
      this.jamService.getActions(),
      this.jamService.getJamByGameId(game.id),
    ]).subscribe({
      next: ([
        team1,
        team2,
        skaters1,
        skaters2,
        lines1,
        lines2,
        actions,
        jams,
      ]) => {
        this.team1 = team1;
        this.team2 = team2;
        this.skaters1 = skaters1;
        this.skaters2 = skaters2;
        this.lines1 = lines1;
        this.lines2 = lines2;
        this.actions = actions;
        this.pushState(game, jams);
        this.delayedRefreshPeriodically();
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to load game`));
      },
    });
  }

  private pushState(game: Game | undefined, jams: Jam[]): void {
    if (!this.team1 || !this.team2) {
      return;
    }
    this.state$.invoke((state) =>
      state.refresh(
        this.team1!,
        this.team2!,
        this.skaters1,
        this.skaters2,
        this.lines1,
        this.lines2,
        game,
        jams,
        this.actions,
      ),
    );
  }

  public newJam(periodIndex: number): void {
    const state = this.state$.getValue();
    const gameId = state.data.gameId;
    if (!gameId) {
      return;
    }

    const jams = state.data.jams;
    const allLines = [state.data.lines1, state.data.lines2];
    const allSkaters = [state.data.skaters1, state.data.skaters2];
    let jamGuess = {};
    if (state.data.smartCompletion) {
      jamGuess = PredictionTools.predictNextJam(jams, allLines, allSkaters);
    }
    this.createOrUpdateJam({
      ...jamGuess,
      gameId: gameId,
      period: periodIndex + 1,
      jamNumber: state.getNewJamNumber(periodIndex + 1),
      team1Score: 0,
      team2Score: 0,
    });
  }

  public createOrUpdateJam(jam: Partial<Jam>): void {
    this.jamService.createOrUpdateJam(jam).subscribe({
      next: (jam) => {
        this.state$.invoke((state) => state.refreshJam(jam));
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to save jam`));
      },
    });
  }

  public deleteLastJam(periodIndex: number): void {
    this.dialogService.show(
      DialogOptions.create(
        'Delete Jam',
        'Are you sure you want to delete this jam?',
      ).withConfirm(() => this.doDeleteLastJam(periodIndex)),
    );
  }

  private doDeleteLastJam(periodIndex: number): void {
    const state = this.state$.getValue();
    const gameId = state.data.gameId;
    if (!gameId) {
      return;
    }

    const jam = state.getLastJam(periodIndex);
    if (!jam) {
      return;
    }

    this.jamService.deleteJam(gameId, jam.period, jam.jamNumber).subscribe({
      next: () => {
        this.state$.invoke((state) =>
          state.deleteJam(jam.period, jam.jamNumber),
        );
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to delete jam`));
      },
    });
  }

  public toggleAutoRefresh(): void {
    const state = this.state$.getValue();
    const autoRefresh = !state.data.autoRefresh;
    this.state$.invoke((state) => state.withAutoRefresh(autoRefresh));
    if (autoRefresh) {
      this.refreshJams();
    }
  }

  private refreshJams(): void {
    this.clearRefreshTimeout();
    const game = this.state$.getValue().data.game;
    if (!game) {
      return;
    }

    const since = JamMerge.latestUpdatedOn(this.state$.getValue().data.jams);
    forkJoin({
      game: this.gameService.oneById(game.id),
      jams: since
        ? this.jamService.getJamDelta(game.id, since)
        : this.jamService.getJamByGameId(game.id),
    }).subscribe({
      next: ({ game: freshGame, jams }) => {
        // Re-read the current jams at response time so a jam created locally
        // while the request was in flight is not lost during the merge.
        const current = this.state$.getValue().data.jams;
        const merged = Array.isArray(jams)
          ? jams
          : JamMerge.merge(current, jams);
        this.pushState(freshGame, merged);
        this.delayedRefreshPeriodically();
      },
      error: () => {
        console.error(`Failed to load jams`);
        this.delayedRefreshPeriodically();
      },
    });
  }

  private clearRefreshTimeout(): void {
    if (this.refreshTimeoutReference) {
      clearTimeout(this.refreshTimeoutReference);
      this.refreshTimeoutReference = undefined;
    }
  }

  private delayedRefreshPeriodically(): void {
    this.clearRefreshTimeout();
    const state = this.state$.getValue();
    if (state.data.autoRefresh) {
      console.debug('Scheduling auto refresh');
      this.refreshTimeoutReference = setTimeout(
        () => this.refreshJams(),
        this.refreshTimeout,
      );
    }
  }

  public withLead(periodIndex: number, jamIndex: number, lead: number): void {
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      lead: Objects.ifNull(lead, -1),
    });
  }

  public withTeam1Jammer(
    periodIndex: number,
    jamIndex: number,
    skater?: Skater,
  ): void {
    const skaterId = skater?.id;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1JammerId: Objects.ifNull(skaterId, -1),
    });
  }

  public withTeam2Jammer(
    periodIndex: number,
    jamIndex: number,
    skater?: Skater,
  ): void {
    const skaterId = skater?.id;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2JammerId: Objects.ifNull(skaterId, -1),
    });
  }

  public withBlocker(
    periodIndex: number,
    jamIndex: number,
    team: number,
    blockerIndex: number,
    skater?: Skater,
  ): void {
    const skaterId = skater?.id;
    let jam = {
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
    } as Partial<Jam>;

    if (team === 0) {
      if (blockerIndex === 0) {
        jam = { ...jam, team1PivotId: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 1) {
        jam = { ...jam, team1Blocker1Id: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 2) {
        jam = { ...jam, team1Blocker2Id: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 3) {
        jam = { ...jam, team1Blocker3Id: Objects.ifNull(skaterId, -1) };
      } else {
        return;
      }
    } else if (team === 1) {
      if (blockerIndex === 0) {
        jam = { ...jam, team2PivotId: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 1) {
        jam = { ...jam, team2Blocker1Id: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 2) {
        jam = { ...jam, team2Blocker2Id: Objects.ifNull(skaterId, -1) };
      } else if (blockerIndex === 3) {
        jam = { ...jam, team2Blocker3Id: Objects.ifNull(skaterId, -1) };
      } else {
        return;
      }
    } else {
      return;
    }

    this.createOrUpdateJam(jam);
  }

  public withTeam1Line(
    periodIndex: number,
    jamIndex: number,
    teamLine?: TeamLine,
  ): void {
    const lineId = teamLine?.id;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1LineId: Objects.ifNull(lineId, -1),
    });
  }

  public withTeam2Line(
    periodIndex: number,
    jamIndex: number,
    teamLine?: TeamLine,
  ): void {
    const lineId = teamLine?.id;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2LineId: Objects.ifNull(lineId, -1),
    });
  }

  public withTeam1StarPass(
    periodIndex: number,
    jamIndex: number,
    checked: boolean,
  ): void {
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1StarPass: checked,
    });
  }

  public withTeam2StarPass(
    periodIndex: number,
    jamIndex: number,
    checked: boolean,
  ): void {
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2StarPass: checked,
    });
  }

  public withTeam1Score(
    periodIndex: number,
    jamIndex: number,
    event: Event,
  ): void {
    const score = Number((event.target as HTMLInputElement).value);
    if (score < 0) {
      return;
    }
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1Score: score,
    });
  }

  public withTeam2Score(
    periodIndex: number,
    jamIndex: number,
    event: Event,
  ): void {
    const score = Number((event.target as HTMLInputElement).value);
    if (score < 0) {
      return;
    }
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2Score: score,
    });
  }

  public decreaseTeam1Score(periodIndex: number, jamIndex: number): void {
    const state = this.state$.getValue();
    const score = (state.toTeam1Score(periodIndex + 1, jamIndex + 1) || 0) - 1;
    if (score < 0) {
      return;
    }
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1Score: score,
    });
  }

  public decreaseTeam2Score(periodIndex: number, jamIndex: number): void {
    const state = this.state$.getValue();
    const score = (state.toTeam2Score(periodIndex + 1, jamIndex + 1) || 0) - 1;
    if (score < 0) {
      return;
    }
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2Score: score,
    });
  }

  public increaseTeam1Score(
    periodIndex: number,
    jamIndex: number,
    amount: number = 1,
  ): void {
    const state = this.state$.getValue();
    const score =
      (state.toTeam1Score(periodIndex + 1, jamIndex + 1) || 0) + amount;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team1Score: score,
    });
  }

  public increaseTeam2Score(
    periodIndex: number,
    jamIndex: number,
    amount: number = 1,
  ): void {
    const state = this.state$.getValue();
    const score =
      (state.toTeam2Score(periodIndex + 1, jamIndex + 1) || 0) + amount;
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      team2Score: score,
    });
  }

  public withJammerPenaltyCount(
    periodIndex: number,
    jamIndex: number,
    teamIndex: number,
    count: number,
  ): void {
    if (count < 0) {
      return;
    }

    const state = this.state$.getValue();
    if (!state.canEdit) {
      return;
    }

    const jam = state.data.jams.find(
      (j) => j.period === periodIndex + 1 && j.jamNumber === jamIndex + 1,
    );
    if (!jam) {
      return;
    }
    const jammerId = state.getJammer(teamIndex, periodIndex, jamIndex)?.id;
    if (!jammerId) {
      return;
    }
    const extraData = JamExtraData.fromJson(jam.extraData)
      .withPenaltyCount(jammerId, count)
      .toJson();
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: periodIndex + 1,
      jamNumber: jamIndex + 1,
      extraData: extraData,
    });
  }

  public withLap(
    periodIndex: number,
    jamIndex: number,
    teamIndex: number,
    trackSegment: TrackSegment,
  ): void {
    const state = this.state$.getValue();
    const jam = state.data.jams.find(
      (j) => j.period === periodIndex + 1 && j.jamNumber === jamIndex + 1,
    );
    if (!jam) {
      console.warn(`No jam found`);
      return;
    }
    const jammer =
      teamIndex === 0
        ? state.data.skaters1.find((skater) => skater.id === jam.team1JammerId)
        : state.data.skaters2.find((skater) => skater.id === jam.team2JammerId);
    if (!jammer) {
      console.warn(`No jammer found`);
      return;
    }
    const extraData = JamExtraData.fromJson(jam.extraData)
      .withLap({
        skaterId: jammer.id,
        segment: trackSegment.segment,
        lane: trackSegment.lane,
      })
      .toJson();
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: jam.period,
      jamNumber: jam.jamNumber,
      extraData: extraData,
    });
  }

  public undoLap(
    periodIndex: number,
    jamIndex: number,
    teamIndex: number,
  ): void {
    const state = this.state$.getValue();
    const jam = state.data.jams.find(
      (j) => j.period === periodIndex + 1 && j.jamNumber === jamIndex + 1,
    );
    if (!jam) {
      console.warn(`No jam found`);
      return;
    }
    const jammer =
      teamIndex === 0
        ? state.data.skaters1.find((skater) => skater.id === jam.team1JammerId)
        : state.data.skaters2.find((skater) => skater.id === jam.team2JammerId);
    if (!jammer) {
      console.warn(`No jammer found`);
      return;
    }
    const extraData = JamExtraData.fromJson(jam.extraData)
      .deleteLastLap(jammer.id)
      .toJson();
    this.createOrUpdateJam({
      gameId: this.gameId(),
      period: jam.period,
      jamNumber: jam.jamNumber,
      extraData: extraData,
    });
  }

  public withMore(
    periodIndex: number | undefined,
    jamIndex: number | undefined,
  ): void {
    this.state$.invoke((state) => state.withSelection(periodIndex, jamIndex));
  }

  public goToGame(): void {
    RouterTools.goToGame(this.router, this.gameId()!);
  }

  public goToGameJams2(): void {
    RouterTools.goToGameJams2(this.router, this.gameId()!);
  }

  public goToGameStats(): void {
    RouterTools.goToGameStats(this.router, this.gameId()!);
  }

  public goToGames(): void {
    RouterTools.goToGames(this.router);
  }
}
