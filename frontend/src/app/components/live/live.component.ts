import {Component, OnDestroy, OnInit, ChangeDetectionStrategy} from "@angular/core";
import {StateSubject} from "../../tools/state.subject";
import {LiveMode, LiveState, VersusMode} from "./live.state";
import {TeamService} from "../../services/team.service";
import {SkaterService} from "../../services/skater.service";
import {GameService} from "../../services/game.service";
import {ColorService} from "../../services/color.service";
import {JamService} from "../../services/jam.service";
import {catchError, forkJoin, Observable, of} from "rxjs";
import {TeamLineService} from "../../services/team-line.service";
import {StatsBookService} from "../../services/statsbook.service";
import {RouterTools} from "../../tools/router.tools";
import {ActivatedRoute, Router} from "@angular/router";
import {Objects} from "../../tools/objects";
import {Game} from "../../models/game";
import {Team} from "../../models/team";
import {Skater} from "../../models/skater";
import {TeamLine} from "../../models/team-line";
import {Jam} from "../../models/jam";
import {JamMerge} from "../../tools/jam-merge";
import {Tabs} from "../../models/tabs";
import {Tab} from "../../models/tab";
import {PageService} from "../../services/page.service";
import {Chart, registerables} from "chart.js";

Chart.register(...registerables);

@Component({
    selector: 'app-live',
    templateUrl: './live.component.html',
    styleUrls: ['./live.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LiveComponent implements OnInit, OnDestroy {

  protected readonly VersusMode = VersusMode;

  state$: StateSubject<LiveState> = new StateSubject<LiveState>(LiveState.create());
  backgroundColors$: Observable<string[]>;

  private interval: any;

  // Static per-game data, fetched once when the game loads and reused on every poll.
  private team1?: Team;
  private team2?: Team;
  private skaters1: Skater[] = [];
  private skaters2: Skater[] = [];
  private lines1: TeamLine[] = [];
  private lines2: TeamLine[] = [];

  // Incrementally-maintained jam list and the server updatedOn cursor for delta polls.
  private jams: Jam[] = [];
  private since?: string;

  constructor(private teamService: TeamService,
              private teamLineService: TeamLineService,
              private skaterService: SkaterService,
              private gameService: GameService,
              private colorService: ColorService,
              private jamService: JamService,
              private statsBookService: StatsBookService,
              private pageService: PageService,
              private route: ActivatedRoute,
              private router: Router) {
    this.backgroundColors$ = this.state$.get(state => state.data.backgroundColors);
    this.state$.subscribe(state => {
      this.pageService.invoke(page => page.reset(state.teamName(0) + ' vs ' + state.teamName(1))
        .withBackButton(() => this.goToGames())
        .withContentFill(state.showStatsBook)
        .withTabs(Tabs.of([
          Tab.of('Info', true, () => this.goToGame()),
          Tab.of('Jams', true, () => this.goToGameJams()),
          Tab.of('Jams 🆕', true, () => this.goToGameJams2()),
          Tab.of('Stats'),
        ], 3))
        .withActions([
          {
            text: 'Performance',
            icon: 'versus',
            visible: true,
            enabled: state.skaterPerformanceAvailable(),
            primary: false,
            active: state.data.mode === LiveMode.SKATER_PERFORMANCE,
            onClick: () => this.goTo(LiveMode.SKATER_PERFORMANCE)
          },
          {
            text: 'Jams',
            icon: 'laps',
            visible: true,
            enabled: state.jamsAvailable(),
            primary: false,
            active: state.data.mode === LiveMode.JAMS,
            onClick: () => this.goTo(LiveMode.JAMS)
          },
          {
            text: 'Escapes',
            icon: 'fire',
            visible: true,
            enabled: state.escapesAvailable(),
            primary: false,
            active: state.data.mode === LiveMode.ESCAPES,
            onClick: () => this.goTo(LiveMode.ESCAPES)
          },
          {
            text: 'Statsbook',
            icon: 'table',
            visible: true,
            enabled: state.statsBookAvailable(),
            primary: false,
            active: state.data.mode === LiveMode.STATSBOOK,
            onClick: () => this.goTo(LiveMode.STATSBOOK)
          }
        ])
      )
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      const gameId = RouterTools.toNumber(params, 'gameId');
      const mode = Objects.ifNull(params.get('mode'), undefined);
      this.state$.invoke(state => state.withQueryParams(gameId, mode));
    });
    this.state$.get(state => state.data.gameId).subscribe(() => {
      this.refresh();
    });
  }

  ngOnDestroy(): void {
    this.resetPeriodicRefresh();
  }

  public refresh(): void {
    this.resetPeriodicRefresh();
    const gameObserver = {
      next: (game: Game | undefined) => {
        this.state$.invoke(state => state.refreshGame(game));
        this.loadStaticThenPoll(game);
        this.loadStatsBook(game);
      },
      error: () => {
        this.state$.invoke(state => state.refreshGame(undefined));
      }
    };

    const gameId = this.state$.getValue().data.gameId;
    if (Objects.isNull(gameId)) {
      this.gameService.oneByLiveIsTrue().subscribe(gameObserver);
    } else {
      this.gameService.oneById(gameId!).subscribe(gameObserver);
    }
  }

  private resetPeriodicRefresh(): void {
    clearInterval(this.interval);
    this.interval = undefined;
  }

  // Teams, skaters and lines don't change during a game, so fetch them once up
  // front (together with a full jam set) and start polling only game + jam deltas.
  private loadStaticThenPoll(game: Game | undefined): void {
    if (!game) {
      return;
    }

    forkJoin([
      this.teamService.getTeam(game.teamId1),
      this.teamService.getTeam(game.teamId2),
      this.skaterService.getSkatersByTeamId(game.teamId1),
      this.skaterService.getSkatersByTeamId(game.teamId2),
      this.teamLineService.getTeamLinesByTeamId(game.teamId1),
      this.teamLineService.getTeamLinesByTeamId(game.teamId2),
      this.jamService.getJamByGameId(game.id),
      // Only used to tell chart bars apart, so the page also works without.
      this.colorService.getColors().pipe(catchError(() => of([]))),
    ]).subscribe({
      next: ([team1, team2, skaters1, skaters2, lines1, lines2, jams, colors]) => {
        this.state$.invoke(state => state.withColors(colors));
        this.team1 = team1;
        this.team2 = team2;
        this.skaters1 = skaters1;
        this.skaters2 = skaters2;
        this.lines1 = lines1;
        this.lines2 = lines2;
        this.jams = jams;
        this.since = JamMerge.latestUpdatedOn(jams);
        this.applyState(game);
        this.startPolling();
      },
      error: () => {
        console.error(`Failed to load game data`);
      }
    });
  }

  // The StatsBook is of a finished game, so there is no need to poll it.
  private loadStatsBook(game: Game | undefined): void {
    if (!game) {
      return;
    }
    this.statsBookService.jamsByGameId(game.id).subscribe({
      next: jams => {
        this.state$.invoke(state => state.withStatsBookJams(jams ?? []));
      },
      error: () => {
        console.error(`Failed to load StatsBook`);
      }
    });
  }

  private startPolling(): void {
    if (!this.interval) {
      this.interval = setInterval(() => this.pollDynamic(), 1000);
    }
  }

  // Per-tick poll: only the game (live scores/finished flag) and the jam delta.
  private pollDynamic(): void {
    const game = this.state$.getValue().data.game;
    if (!game) {
      return;
    }

    const since = this.since;
    forkJoin({
      game: this.gameService.oneById(game.id),
      jams: since
        ? this.jamService.getJamDelta(game.id, since)
        : this.jamService.getJamByGameId(game.id),
    }).subscribe({
      next: ({game: freshGame, jams}) => {
        this.jams = Array.isArray(jams) ? jams : JamMerge.merge(this.jams, jams);
        this.since = JamMerge.latestUpdatedOn(this.jams);
        this.applyState(freshGame);
      },
      error: () => {
        console.error(`Failed to load jams`);
      }
    });
  }

  private applyState(game: Game | undefined): void {
    if (!this.team1 || !this.team2) {
      return;
    }
    this.state$.invoke(state => state.refresh(
      this.team1!, this.team2!, this.skaters1, this.skaters2, this.lines1, this.lines2, game, this.jams));
  }

  public goToGame(): void {
    const state = this.state$.getValue();
    const gameId = Objects.ifNull(state.data.gameId, state.data.game?.id);
    RouterTools.goToGame(this.router, gameId);
  }

  public goToGameJams(): void {
    const state = this.state$.getValue();
    const gameId = Objects.ifNull(state.data.gameId, state.data.game?.id);
    RouterTools.goToGameJams(this.router, gameId);
  }

  public goToGameJams2(): void {
    const state = this.state$.getValue();
    const gameId = Objects.ifNull(state.data.gameId, state.data.game?.id);
    RouterTools.goToGameJams2(this.router, gameId);
  }

  public goToGames(): void {
    RouterTools.goToGames(this.router);
  }

  public withJammerVsJammerMode(mode: VersusMode): void {
    this.state$.invoke(state => state.withJammerVsJammerMode(mode));
  }

  public withJammerVsLineMode(mode: VersusMode): void {
    this.state$.invoke(state => state.withJammerVsLineMode(mode));
  }

  public withJammerVsPivotMode(mode: VersusMode): void {
    this.state$.invoke(state => state.withJammerVsPivotMode(mode));
  }

  private goTo(mode: LiveMode): void {
    const state = this.state$.getValue();
    const gameId = Objects.ifNull(state.data.gameId, state.data.game?.id);
    RouterTools.goToGameStats(this.router, gameId!, mode);
  }
}
