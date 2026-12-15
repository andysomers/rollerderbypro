import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  Signal,
  signal,
  ViewChild,
  WritableSignal,
  ChangeDetectionStrategy,
  inject
} from '@angular/core';
import {StateSubject} from '../../tools/state.subject';
import {catchError, concatMap, forkJoin, map, of, Subject} from 'rxjs';
import {Game} from '../../models/game';
import {Jam} from '../../models/jam';
import {Message} from '../../models/message';
import {Team} from '../../models/team';
import {Action} from '../../models/action';
import {TeamLine} from '../../models/team-line';
import {TrackSegment} from '../../models/track-segment';
import {LapInfo} from '../../models/lapInfo';
import {TeamService} from '../../services/team.service';
import {TeamLineService} from '../../services/team-line.service';
import {SkaterService} from '../../services/skater.service';
import {GameService} from '../../services/game.service';
import {JamService} from '../../services/jam.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {ActivatedRoute, Router} from '@angular/router';
import {RouterTools} from '../../tools/router.tools';
import {Objects} from '../../tools/objects';
import {JamMerge} from '../../tools/jam-merge';
import {RendererTools} from '../../tools/renderer.tools';
import {Tabs} from '../../models/tabs';
import {Tab} from '../../models/tab';
import {Skater} from '../../models/skater';
import {JamExtraData} from '../../models/jam-extra-data';
import {DialogOptions} from '../../models/dialog-options';
import {ColorTools} from '../../tools/color.tools';
import {Jams2Blocker, Jams2Editor, Jams2RailItem, Jams2State} from './jams2.state';
import {IconComponent} from '../icon/icon.component';
import {Jams2SkaterTileComponent} from './jams2-skater-tile.component';
import {TrackComponent} from '../track/track.component';
import {SelectComponent} from '../select/select.component';

// How long the score buttons must be held for a +/- 4 instead of +/- 1.
const SCORE_LONG_PRESS_MS = 350;

interface Jams2PageInfo {
  team1Name: string;
  team2Name: string;
  gameId?: number;
  autoRefresh: boolean;
  canDeleteSelectedJam: boolean;
}

@Component({
  selector: 'app-jams2',
  templateUrl: './jams2.component.html',
  styleUrls: ['./jams2.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent, Jams2SkaterTileComponent, TrackComponent, SelectComponent]
})
export class Jams2Component implements OnInit, OnDestroy {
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
  readonly periods = [1, 2];

  @ViewChild('railScroll') railScroll?: ElementRef<HTMLElement>;

  state$: StateSubject<Jams2State> = new StateSubject<Jams2State>(Jams2State.create());

  team1Name$: Signal<string>;
  team2Name$: Signal<string>;
  canEditJams$: Signal<boolean>;
  railPeriod$: Signal<number>;
  railItems$: Signal<Jams2RailItem[]>;
  nextJamNumber$: Signal<number>;
  editor$: Signal<Jams2Editor | undefined>;
  jammer1Options$: Signal<Skater[]>;
  jammer2Options$: Signal<Skater[]>;
  pivot1Options$: Signal<Skater[]>;
  pivot2Options$: Signal<Skater[]>;
  skaters1$: Signal<Skater[]>;
  skaters2$: Signal<Skater[]>;
  lines1$: Signal<TeamLine[]>;
  lines2$: Signal<TeamLine[]>;
  team1Color$: Signal<string>;
  team2Color$: Signal<string>;
  lapInfos1$: Signal<LapInfo[]>;
  lapInfos2$: Signal<LapInfo[]>;

  // Track width is measured from the rendered track wrapper so the tracks scale
  // with the available space (half width on desktop, full width on mobile).
  trackWidth: WritableSignal<number> = signal(400);

  // Static per-game data, fetched once and reused on every poll.
  private team1?: Team;
  private team2?: Team;
  private skaters1: Skater[] = [];
  private skaters2: Skater[] = [];
  private lines1: TeamLine[] = [];
  private lines2: TeamLine[] = [];
  private actions: Action[] = [];

  private refreshTimeoutReference: ReturnType<typeof setTimeout> | undefined;
  private readonly refreshTimeout = 3000;

  private scoreTimer: ReturnType<typeof setTimeout> | undefined;
  // Saves go out one at a time, in click order. The screen is updated at once, and only the response of the last
  // queued save replaces it, so quick taps never build on a stale value or get overwritten by an older response.
  private readonly saveQueue = new Subject<Partial<Jam>>();
  private pendingSaves = 0;
  private scoreLongFired = false;
  private trackResizeObserver?: ResizeObserver;
  private chromeHidden = false;

  // Observe the first track wrapper to keep the track width in sync with layout.
  @ViewChild('trackMeasure')
  set trackMeasure(el: ElementRef<HTMLElement> | undefined) {
    this.trackResizeObserver?.disconnect();
    if (!el) {
      return;
    }
    this.trackResizeObserver = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width) {
        this.trackWidth.set(width);
      }
    });
    this.trackResizeObserver.observe(el.nativeElement);
  }

  constructor() {
    this.team1Name$ = this.state$.signal(state => state.team1Name);
    this.team2Name$ = this.state$.signal(state => state.team2Name);
    this.canEditJams$ = this.state$.signal(state => state.canEditJams);
    this.railPeriod$ = this.state$.signal(state => state.railPeriod);
    this.railItems$ = this.state$.signal(state => state.railItems);
    this.nextJamNumber$ = this.state$.signal(state => state.nextJamNumber(state.railPeriod));
    this.editor$ = this.state$.signal(state => state.selectedEditor);
    this.jammer1Options$ = this.state$.signal(state => state.data.skaters1.filter(s => s.isJammer));
    this.jammer2Options$ = this.state$.signal(state => state.data.skaters2.filter(s => s.isJammer));
    this.pivot1Options$ = this.state$.signal(state => state.data.skaters1.filter(s => s.isPivot));
    this.pivot2Options$ = this.state$.signal(state => state.data.skaters2.filter(s => s.isPivot));
    this.skaters1$ = this.state$.signal(state => state.data.skaters1);
    this.skaters2$ = this.state$.signal(state => state.data.skaters2);
    this.lines1$ = this.state$.signal(state => state.data.lines1);
    this.lines2$ = this.state$.signal(state => state.data.lines2);
    // Lap data drives the track via signals, so a save re-renders it immediately
    // (the original jams bound a method call, which only refreshed on next event).
    this.lapInfos1$ = this.state$.signal(state => state.selectedLaps(0));
    this.lapInfos2$ = this.state$.signal(state => state.selectedLaps(1));
    // Team accent colours (dark colors are lightened so they stay visible).
    this.team1Color$ = this.state$.signal(
      state => ColorTools.teamColors(state.data.game?.teamColorHex1, state.data.game?.teamColorHex2)[0]
    );
    this.team2Color$ = this.state$.signal(
      state => ColorTools.teamColors(state.data.game?.teamColorHex1, state.data.game?.teamColorHex2)[1]
    );

    this.saveQueue
      .pipe(
        concatMap(patch =>
          this.jamService.createOrUpdateJam(patch).pipe(
            map(jam => ({jam})),
            catchError(() => of({jam: undefined}))
          )
        )
      )
      .subscribe(({jam}) => {
        this.pendingSaves--;
        if (!jam) {
          this.notificationService.show(Message.error(`Failed to save jam`));
        }
        if (this.pendingSaves > 0) {
          return;
        }
        if (jam) {
          this.state$.invoke(state => state.refreshJam(jam));
        } else {
          this.refresh();
        }
      });

    // Keep the page header (title, back button, tabs, actions) in sync.
    this.state$
      .get(state => ({
        team1Name: state.team1Name,
        team2Name: state.team2Name,
        gameId: state.data.game?.id,
        autoRefresh: state.data.autoRefresh,
        canDeleteSelectedJam: state.canEditJams && !!state.selectedEditor?.isLastJamInPeriod
      }))
      .subscribe(data => this.configurePage(data));
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      const id = RouterTools.toNumber(params, 'gameId');
      this.state$.invoke(state => state.withQueryId(id));
    });
    this.state$
      .get(state => '' + state.data.gameId)
      .subscribe(() => {
        this.refresh();
      });
    // Keep the rail scrolled to the selected jam (e.g. the last jam on load).
    this.state$
      .get(state => ({
        period: state.railPeriod,
        selectedPeriod: state.data.selectedPeriod,
        selectedJamNumber: state.data.selectedJamNumber
      }))
      .subscribe(() => {
        setTimeout(() => this.scrollToSelected());
      });
  }

  ngOnDestroy(): void {
    clearTimeout(this.scoreTimer);
    this.saveQueue.complete();
    this.clearRefreshTimeout();
    this.trackResizeObserver?.disconnect();
  }

  //
  // Editor: jammer bar
  //

  // Apply a partial update to the currently selected jam.
  private patchSelectedJam(patch: Partial<Jam>): void {
    const jam = this.state$.getValue().selectedJam;
    const gameId = this.gameId();
    if (!jam || !gameId) {
      return;
    }
    this.createOrUpdateJam({
      gameId,
      period: jam.period,
      jamNumber: jam.jamNumber,
      ...patch
    });
  }

  public setJammer(teamIndex: number, skater?: Skater): void {
    const id = Objects.ifNull(skater?.id, -1);
    this.patchSelectedJam(teamIndex === 0 ? {team1JammerId: id} : {team2JammerId: id});
  }

  public changeScore(teamIndex: number, delta: number): void {
    const editor = this.state$.getValue().selectedEditor;
    if (!editor) {
      return;
    }
    const next = (teamIndex === 0 ? editor.team1Score : editor.team2Score) + delta;
    if (next < 0) {
      return;
    }
    // Send the change, not the total, so a second device editing the same jam adds up instead of overwriting.
    this.patchSelectedJam(teamIndex === 0 ? {team1ScoreDelta: delta} : {team2ScoreDelta: delta});
  }

  // Short press = +/- 1, long press = +/- 4 (direction is +1 or -1).
  public onScoreDown(teamIndex: number, direction: number): void {
    this.scoreLongFired = false;
    clearTimeout(this.scoreTimer);
    this.scoreTimer = setTimeout(() => {
      this.scoreLongFired = true;
      this.changeScore(teamIndex, direction * 4);
    }, SCORE_LONG_PRESS_MS);
  }

  public onScoreUp(teamIndex: number, direction: number): void {
    clearTimeout(this.scoreTimer);
    if (!this.scoreLongFired) {
      this.changeScore(teamIndex, direction);
    }
    this.scoreLongFired = false;
  }

  public onScoreCancel(): void {
    clearTimeout(this.scoreTimer);
    this.scoreLongFired = false;
  }

  // Toggle lead: clicking the active value clears it, otherwise switches to it.
  public setLead(value: number): void {
    const editor = this.state$.getValue().selectedEditor;
    if (!editor) {
      return;
    }
    this.patchSelectedJam({lead: editor.lead === value ? -1 : value});
  }

  public toggleStarPass(teamIndex: number): void {
    const editor = this.state$.getValue().selectedEditor;
    if (!editor) {
      return;
    }
    const next = teamIndex === 0 ? !editor.team1StarPass : !editor.team2StarPass;
    this.patchSelectedJam(teamIndex === 0 ? {team1StarPass: next} : {team2StarPass: next});
  }

  public changePenalty(teamIndex: number, delta: number): void {
    const jam = this.state$.getValue().selectedJam;
    if (!jam) {
      return;
    }
    this.changeSkaterPenalty(teamIndex === 0 ? jam.team1JammerId : jam.team2JammerId, delta);
  }

  public changeSkaterPenalty(skaterId: number | undefined, delta: number): void {
    const jam = this.state$.getValue().selectedJam;
    if (!jam || skaterId == null) {
      return;
    }
    const extra = JamExtraData.fromJson(jam.extraData);
    const next = extra.penalties.filter(p => p.skaterId === skaterId).length + delta;
    if (next < 0) {
      return;
    }
    this.patchSelectedJam({
      extraData: extra.withPenaltyCount(skaterId, next).toJson(),
      extraDataSkaterIds: [skaterId]
    });
  }

  public setLine(teamIndex: number, line?: TeamLine): void {
    const id = Objects.ifNull(line?.id, -1);
    this.patchSelectedJam(teamIndex === 0 ? {team1LineId: id} : {team2LineId: id});
  }

  // Selectable skaters for a blocker tile: pivots get the pivot list (with all
  // skaters available under "More"), other blockers get the full team list.
  public blockerValues(blocker: Jams2Blocker): Skater[] {
    if (blocker.isPivot) {
      return blocker.teamIndex === 0 ? this.pivot1Options$() : this.pivot2Options$();
    }
    return blocker.teamIndex === 0 ? this.skaters1$() : this.skaters2$();
  }

  public blockerMore(blocker: Jams2Blocker): Skater[] {
    return blocker.teamIndex === 0 ? this.skaters1$() : this.skaters2$();
  }

  public setBlocker(teamIndex: number, blockerIndex: number, skater?: Skater): void {
    const id = Objects.ifNull(skater?.id, -1);
    let patch: Partial<Jam>;
    if (teamIndex === 0) {
      patch =
        blockerIndex === 0
          ? {team1PivotId: id}
          : blockerIndex === 1
            ? {team1Blocker1Id: id}
            : blockerIndex === 2
              ? {team1Blocker2Id: id}
              : {team1Blocker3Id: id};
    } else {
      patch =
        blockerIndex === 0
          ? {team2PivotId: id}
          : blockerIndex === 1
            ? {team2Blocker1Id: id}
            : blockerIndex === 2
              ? {team2Blocker2Id: id}
              : {team2Blocker3Id: id};
    }
    this.patchSelectedJam(patch);
  }

  public withLap(teamIndex: number, segment: TrackSegment): void {
    const jam = this.state$.getValue().selectedJam;
    if (!jam) {
      return;
    }
    const jammerId = teamIndex === 0 ? jam.team1JammerId : jam.team2JammerId;
    if (jammerId == null) {
      return;
    }
    const extra = JamExtraData.fromJson(jam.extraData).withLap({
      skaterId: jammerId,
      segment: segment.segment,
      lane: segment.lane
    });
    this.patchSelectedJam({extraData: extra.toJson(), extraDataSkaterIds: [jammerId]});
  }

  public undoLap(teamIndex: number): void {
    const jam = this.state$.getValue().selectedJam;
    if (!jam) {
      return;
    }
    const jammerId = teamIndex === 0 ? jam.team1JammerId : jam.team2JammerId;
    if (jammerId == null) {
      return;
    }
    const extra = JamExtraData.fromJson(jam.extraData).deleteLastLap(jammerId);
    this.patchSelectedJam({extraData: extra.toJson(), extraDataSkaterIds: [jammerId]});
  }

  // Only the last jam in a period may be deleted (the data is positional).
  public deleteSelectedJam(): void {
    const jam = this.state$.getValue().selectedJam;
    if (!jam) {
      return;
    }
    this.dialogService.show(
      DialogOptions.create('Delete Jam', 'Are you sure you want to delete this jam?').withConfirm(() =>
        this.doDeleteSelectedJam(jam.period, jam.jamNumber)
      )
    );
  }

  private doDeleteSelectedJam(period: number, jamNumber: number): void {
    const gameId = this.gameId();
    if (!gameId) {
      return;
    }
    this.jamService.deleteJam(gameId, period, jamNumber).subscribe({
      next: () => {
        this.state$.invoke(state => state.deleteJam(period, jamNumber));
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to delete jam`));
      }
    });
  }

  private scrollToSelected(): void {
    const container = this.railScroll?.nativeElement;
    const selected = container?.querySelector<HTMLElement>('.jams2-rail-item-selected');
    if (!container || !selected) {
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const selectedRect = selected.getBoundingClientRect();
    const delta = selectedRect.top - containerRect.top - (container.clientHeight - selected.clientHeight) / 2;
    container.scrollTop += delta;
  }

  public gameId(): number | undefined {
    return this.state$.getValue().data.gameId;
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const gameId = state.data.gameId;
    if (!gameId) {
      this.state$.invoke(state => state.refreshGame(undefined));
      return;
    }

    this.gameService.oneById(gameId).subscribe({
      next: game => {
        this.state$.invoke(state => state.refreshGame(game));
        this.loadStaticThenRefresh(game);
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to load game`));
      }
    });
  }

  // Teams, skaters and lines don't change during a game: fetch them once, then
  // let polling fetch only the game + jam deltas.
  private loadStaticThenRefresh(game: Game): void {
    forkJoin([
      this.teamService.getTeam(game.teamId1),
      this.teamService.getTeam(game.teamId2),
      this.skaterService.getSkatersByTeamId(game.teamId1),
      this.skaterService.getSkatersByTeamId(game.teamId2),
      this.teamLineService.getTeamLinesByTeamId(game.teamId1),
      this.teamLineService.getTeamLinesByTeamId(game.teamId2),
      this.jamService.getActions(),
      this.jamService.getJamByGameId(game.id)
    ]).subscribe({
      next: ([team1, team2, skaters1, skaters2, lines1, lines2, actions, jams]) => {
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
      }
    });
  }

  private pushState(game: Game | undefined, jams: Jam[]): void {
    if (!this.team1 || !this.team2) {
      return;
    }
    this.state$.invoke(state =>
      state.refresh(this.team1!, this.team2!, this.skaters1, this.skaters2, this.lines1, this.lines2, game, jams, this.actions)
    );
  }

  // Poll the game + jam delta and merge it into the current jams.
  private refreshJams(): void {
    this.clearRefreshTimeout();
    const game = this.state$.getValue().data.game;
    if (!game) {
      return;
    }
    const since = JamMerge.latestUpdatedOn(this.state$.getValue().data.jams);
    forkJoin({
      game: this.gameService.oneById(game.id),
      jams: since ? this.jamService.getJamDelta(game.id, since) : this.jamService.getJamByGameId(game.id)
    }).subscribe({
      next: ({game: freshGame, jams}) => {
        // Re-read current jams at response time so a jam edited locally while the
        // request was in flight is not lost during the merge.
        const current = this.state$.getValue().data.jams;
        const merged = Array.isArray(jams) ? jams : JamMerge.merge(current, jams);
        this.pushState(freshGame, merged);
        this.delayedRefreshPeriodically();
      },
      error: () => {
        console.error('Failed to load jams');
        this.delayedRefreshPeriodically();
      }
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
    if (this.state$.getValue().data.autoRefresh) {
      this.refreshTimeoutReference = setTimeout(() => this.refreshJams(), this.refreshTimeout);
    }
  }

  public toggleAutoRefresh(): void {
    const autoRefresh = !this.state$.getValue().data.autoRefresh;
    this.state$.invoke(state => state.withAutoRefresh(autoRefresh));
    if (autoRefresh) {
      this.refreshJams();
    } else {
      this.clearRefreshTimeout();
    }
  }

  public toggleChrome(): void {
    this.chromeHidden = !this.chromeHidden;
    this.configurePage(this.pageInfo());
  }

  private configurePage(data: Jams2PageInfo): void {
    this.pageService.invoke(page =>
      page
        .reset(data.team1Name + ' vs ' + data.team2Name)
        .withBackButton(() => this.goToGames())
        .withContentFill(true)
        .withChromeHidden(this.chromeHidden)
        .withActions([
          {
            text: 'Auto Refresh',
            icon: 'refresh_auto',
            visible: true,
            enabled: true,
            primary: false,
            active: data.autoRefresh,
            onClick: () => this.toggleAutoRefresh()
          },
          {
            text: this.chromeHidden ? 'Restore' : 'Maximize',
            icon: this.chromeHidden ? 'fullscreen_exit' : 'fullscreen',
            visible: true,
            enabled: true,
            primary: false,
            active: this.chromeHidden,
            onClick: () => this.toggleChrome()
          },
          {
            text: 'Delete Jam',
            icon: 'delete',
            visible: true,
            enabled: data.canDeleteSelectedJam,
            primary: false,
            active: false,
            onClick: () => this.deleteSelectedJam()
          }
        ])
        .withTabs(
          Tabs.of(
            [
              Tab.of('Info', true, () => this.goToGame()),
              Tab.of('Jams', Objects.isNotNull(data.gameId), () => this.goToGameJams()),
              Tab.of('Jams 🆕'),
              Tab.of('Stats', Objects.isNotNull(data.gameId), () => this.goToGameStats())
            ],
            2
          )
        )
    );
  }

  private pageInfo(): Jams2PageInfo {
    const state = this.state$.getValue();
    return {
      team1Name: state.team1Name,
      team2Name: state.team2Name,
      gameId: state.data.game?.id,
      autoRefresh: state.data.autoRefresh,
      canDeleteSelectedJam: state.canEditJams && !!state.selectedEditor?.isLastJamInPeriod
    };
  }

  public pivotPlaceholder(pivot?: Skater): string {
    return pivot ? `Pivot: ${pivot.derbyNumber} ${pivot.derbyName}` : 'Select line';
  }

  public previousJam(editor: Jams2Editor): Jam | undefined {
    const periodJams = this.state$.getValue().data.jams.filter(jam => jam.period === editor.period);
    const index = periodJams.findIndex(jam => jam.jamNumber === editor.jamNumber);
    return index > 0 ? periodJams[index - 1] : undefined;
  }

  public nextJam(editor: Jams2Editor): Jam | undefined {
    const periodJams = this.state$.getValue().data.jams.filter(jam => jam.period === editor.period);
    const index = periodJams.findIndex(jam => jam.jamNumber === editor.jamNumber);
    return index >= 0 && index < periodJams.length - 1 ? periodJams[index + 1] : undefined;
  }

  public goToPreviousJam(editor: Jams2Editor): void {
    const jam = this.previousJam(editor);
    if (jam) {
      this.selectJam(jam.period, jam.jamNumber);
    }
  }

  public goToNextJam(editor: Jams2Editor): void {
    const jam = this.nextJam(editor);
    if (jam) {
      this.selectJam(jam.period, jam.jamNumber);
      return;
    }
    this.addJam(editor.period);
  }

  public selectPeriod(period: number): void {
    this.state$.invoke(state => state.withRailPeriod(period));
  }

  public selectJam(period: number, jamNumber: number): void {
    this.state$.invoke(state => state.withSelection(period, jamNumber));
  }

  // Create the next jam in the rail's current period and select it.
  public addJam(period?: number): void {
    const state = this.state$.getValue();
    const gameId = state.data.gameId;
    if (!gameId) {
      return;
    }
    const targetPeriod = period ?? state.railPeriod;
    const jamNumber = state.nextJamNumber(targetPeriod);
    this.jamService
      .createOrUpdateJam({
        gameId,
        period: targetPeriod,
        jamNumber,
        team1Score: 0,
        team2Score: 0
      })
      .subscribe({
        next: jam => {
          this.state$.invoke(state => state.refreshJam(jam).withRailPeriod(targetPeriod).withSelection(targetPeriod, jamNumber));
        },
        error: () => {
          this.notificationService.show(Message.error(`Failed to add jam`));
        }
      });
  }

  public createOrUpdateJam(patch: Partial<Jam>): void {
    const {team1ScoreDelta, team2ScoreDelta, ...fields} = patch;
    const current = this.state$
      .getValue()
      .data.jams.find(j => j.gameId === patch.gameId && j.period === patch.period && j.jamNumber === patch.jamNumber);
    if (current) {
      const local: Jam = {...current, ...fields};
      delete local.extraDataSkaterIds; // only meaningful for the server
      if (team1ScoreDelta) {
        local.team1Score = Math.max(0, (current.team1Score ?? 0) + team1ScoreDelta);
      }
      if (team2ScoreDelta) {
        local.team2Score = Math.max(0, (current.team2Score ?? 0) + team2ScoreDelta);
      }
      this.state$.invoke(state => state.refreshJam(local));
    }
    this.pendingSaves++;
    this.saveQueue.next(patch);
  }

  public goToGame(): void {
    RouterTools.goToGame(this.router, this.gameId()!);
  }

  public goToGameJams(): void {
    RouterTools.goToGameJams(this.router, this.gameId()!);
  }

  public goToGameStats(): void {
    RouterTools.goToGameStats(this.router, this.gameId()!);
  }

  public goToGames(): void {
    RouterTools.goToGames(this.router);
  }
}
