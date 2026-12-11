import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Jams2Component } from './jams2.component';
import { TeamService } from '../../services/team.service';
import { TeamLineService } from '../../services/team-line.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { JamService } from '../../services/jam.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Game } from '../../models/game';
import { Jam } from '../../models/jam';
import { Action } from '../../models/action';
import { PageState } from '../../models/page.state';

function game(): Game {
  return {
    id: 71,
    location: '',
    teamId1: 1,
    teamColor1: 'pink',
    teamId2: 2,
    teamColor2: 'black',
    isLive: true,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [],
  } as Game;
}

function jam(id: number, updatedOn?: string): Jam {
  return {
    id,
    gameId: 71,
    period: 1,
    jamNumber: id,
    updatedOn: updatedOn as unknown as Date,
  } as Jam;
}

describe('Jams2Component', () => {
  let teamService: any,
    teamLineService: any,
    skaterService: any,
    gameService: any,
    jamService: any,
    notificationService: any,
    dialogService: any,
    pageService: any;

  beforeEach(() => {
    teamService = {
      getTeam: vi.fn().mockName('TeamService.getTeam'),
    };
    teamService.getTeam.mockImplementation((id: number) =>
      of({ id, leagueId: 1, displayName: 'T' + id }),
    );
    teamLineService = {
      getTeamLinesByTeamId: vi
        .fn()
        .mockName('TeamLineService.getTeamLinesByTeamId'),
    };
    teamLineService.getTeamLinesByTeamId.mockReturnValue(of([]));
    skaterService = {
      getSkatersByTeamId: vi.fn().mockName('SkaterService.getSkatersByTeamId'),
    };
    skaterService.getSkatersByTeamId.mockReturnValue(of([]));
    gameService = {
      oneById: vi.fn().mockName('GameService.oneById'),
    };
    gameService.oneById.mockReturnValue(of(game()));
    jamService = {
      getActions: vi.fn().mockName('JamService.getActions'),
      getJamByGameId: vi.fn().mockName('JamService.getJamByGameId'),
      getJamDelta: vi.fn().mockName('JamService.getJamDelta'),
      createOrUpdateJam: vi.fn().mockName('JamService.createOrUpdateJam'),
      deleteJam: vi.fn().mockName('JamService.deleteJam'),
    };
    jamService.getActions.mockReturnValue(of([Action.EDIT]));
    jamService.getJamByGameId.mockReturnValue(
      of([jam(1, '2024-01-01T10:00:00.000000Z')]),
    );
    jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [1] }));
    jamService.createOrUpdateJam.mockImplementation((j: Partial<Jam>) =>
      of(j as Jam),
    );
    jamService.deleteJam.mockReturnValue(of(undefined));
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    dialogService = {
      show: vi.fn().mockName('DialogService.show'),
    };
    let pageState = PageState.create({} as Router);
    pageService = {
      invoke: vi.fn().mockName('PageService.invoke'),
    };
    pageService.invoke.mockImplementation(
      (fn: (page: PageState) => PageState) => {
        pageState = fn(pageState);
      },
    );
    pageService.current = () => pageState;

    TestBed.configureTestingModule({
      providers: [
        Jams2Component,
        { provide: TeamService, useValue: teamService },
        { provide: TeamLineService, useValue: teamLineService },
        { provide: SkaterService, useValue: skaterService },
        { provide: GameService, useValue: gameService },
        { provide: JamService, useValue: jamService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        { provide: PageService, useValue: pageService },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
  });

  it('loads the game, teams, skaters, lines, actions and jams on refresh', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    expect(gameService.oneById).toHaveBeenCalledWith(71);
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamByGameId).toHaveBeenCalledWith(71);

    const data = comp.state$.getValue().data;
    expect(data.team1?.displayName).toBe('T1');
    expect(data.team2?.displayName).toBe('T2');
    expect(data.jams.length).toBe(1);

    comp.ngOnDestroy(); // cancel the scheduled auto-refresh
  });

  it('saves a jam and merges it into the state', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    comp.createOrUpdateJam({
      gameId: 71,
      period: 1,
      jamNumber: 2,
      team1Score: 4,
    });

    expect(jamService.createOrUpdateJam).toHaveBeenCalled();
    expect(comp.state$.getValue().data.jams.length).toBe(2);

    comp.ngOnDestroy();
  });

  it('adds the next jam in the visible period and selects it', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    comp.addJam();

    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
      gameId: 71,
      period: 1,
      jamNumber: 2,
      team1Score: 0,
      team2Score: 0,
    });
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(2);

    comp.ngOnDestroy();
  });

  it('navigates to previous and next jams, adding a new jam from the last jam', () => {
    jamService.getJamByGameId.mockReturnValue(
      of([
        jam(1, '2024-01-01T10:00:00.000000Z'),
        jam(2, '2024-01-01T10:01:00.000000Z'),
      ]),
    );
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    const editor2 = comp.state$.getValue().selectedEditor!;
    expect(editor2.jamNumber).toBe(2);
    comp.goToPreviousJam(editor2);
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(1);

    const editor1 = comp.state$.getValue().selectedEditor!;
    comp.goToNextJam(editor1);
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(2);

    comp.goToNextJam(comp.state$.getValue().selectedEditor!);
    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
      gameId: 71,
      period: 1,
      jamNumber: 3,
      team1Score: 0,
      team2Score: 0,
    });
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(3);

    comp.ngOnDestroy();
  });

  it('uses the selected pivot as the empty line placeholder', () => {
    const comp = TestBed.inject(Jams2Component);

    expect(
      comp.pivotPlaceholder({
        id: 11,
        teamId: 1,
        derbyName: 'Pivot One',
        derbyNumber: '011',
        isActive: true,
        isJammer: false,
        isCaptain: false,
        isPivot: true,
      }),
    ).toBe('Pivot: 011 Pivot One');
    expect(comp.pivotPlaceholder()).toBe('Select line');
  });

  it('confirms before deleting the selected jam and removes it from state', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    comp.deleteSelectedJam();

    expect(dialogService.show).toHaveBeenCalled();
    vi.mocked(dialogService.show).mock.lastCall[0].onConfirm();
    expect(jamService.deleteJam).toHaveBeenCalledWith(71, 1, 1);
    expect(comp.state$.getValue().data.jams).toEqual([]);

    comp.ngOnDestroy();
  });

  it('updates the selected jam through editor commands', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    comp.changeScore(0, 4);
    comp.setLead(1);
    comp.toggleStarPass(0);

    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1Score: 4,
      }),
    );
    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        lead: 1,
      }),
    );
    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1StarPass: true,
      }),
    );

    comp.ngOnDestroy();
  });

  it('toggles page chrome while keeping page actions available', () => {
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    comp.toggleChrome();

    expect(pageService.current().data.chromeHidden).toBe(true);
    const actions = pageService.current().data.allActions;
    expect(actions.map((action: any) => action.text)).toEqual([
      'Auto Refresh',
      'Restore',
      'Delete Jam',
    ]);
    expect(
      actions.find((action: any) => action.text === 'Restore').active,
    ).toBe(true);

    comp.toggleChrome();

    expect(pageService.current().data.chromeHidden).toBe(false);
    expect(
      pageService.current().data.allActions.map((action: any) => action.text),
    ).toEqual(['Auto Refresh', 'Maximize', 'Delete Jam']);

    comp.ngOnDestroy();
  });

  it('fetches static data once, then polls only the game and jam delta', () => {
    vi.useFakeTimers();
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();

    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000);

    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledWith(
      71,
      '2024-01-01T10:00:00.000000Z',
    );
    expect(gameService.oneById).toHaveBeenCalledTimes(2);

    comp.ngOnDestroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });
});
