import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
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
import { Message } from '../../models/message';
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

function jam(
  id: number,
  updatedOn?: string,
  extra: Partial<Jam> = {},
): Jam {
  return {
    id,
    gameId: 71,
    period: 1,
    jamNumber: id,
    updatedOn: updatedOn as unknown as Date,
    ...extra,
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
    // Every test that loads a game starts the auto-refresh timer.
    vi.useFakeTimers();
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

  afterEach(() => {
    // Runs even when an assertion failed: cancel the scheduled auto-refresh
    // and give the next test real timers again.
    TestBed.inject(Jams2Component).ngOnDestroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  // Loads game 71 with the given jams (the first fetch returns exactly these).
  function load(jams: Jam[] = [jam(1, '2024-01-01T10:00:00.000000Z')]) {
    jamService.getJamByGameId.mockReturnValue(of(jams));
    const comp = TestBed.inject(Jams2Component);
    comp.state$.invoke((state) => state.withQueryId(71));
    comp.refresh();
    return comp;
  }

  it('loads the game, teams, skaters, lines, actions and jams on refresh', () => {
    const comp = load();

    expect(gameService.oneById).toHaveBeenCalledWith(71);
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamByGameId).toHaveBeenCalledWith(71);

    const data = comp.state$.getValue().data;
    expect(data.team1?.displayName).toBe('T1');
    expect(data.team2?.displayName).toBe('T2');
    expect(data.jams.map((j) => j.id)).toEqual([1]);
  });

  it('saves a jam and shows what the server answered, not what was sent', () => {
    const comp = load();
    jamService.createOrUpdateJam.mockReturnValue(
      of({
        id: 9,
        gameId: 71,
        period: 1,
        jamNumber: 2,
        team1Score: 5, // the server stored a different score than requested
        team2Score: 0,
        updatedOn: '2024-01-01T10:09:00.000000Z',
      }),
    );

    comp.createOrUpdateJam({
      gameId: 71,
      period: 1,
      jamNumber: 2,
      team1Score: 4,
    });

    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
      gameId: 71,
      period: 1,
      jamNumber: 2,
      team1Score: 4,
    });
    const state = comp.state$.getValue();
    expect(state.data.jams.map((j) => j.id)).toEqual([1, 9]);
    expect(state.data.jams[1].updatedOn).toBe('2024-01-01T10:09:00.000000Z');
    expect(state.railItems.map((item) => item.team1Score)).toEqual([0, 5]);
  });

  it('shows an error and keeps the old jam when saving fails', () => {
    const comp = load([
      jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3 }),
    ]);
    const before = comp.state$.getValue().data.jams;
    jamService.createOrUpdateJam.mockReturnValue(
      throwError(() => new Error('server down')),
    );

    comp.changeScore(0, 4);

    expect(notificationService.show).toHaveBeenCalledTimes(1);
    expect(notificationService.show).toHaveBeenCalledWith(
      Message.error('Failed to save jam'),
    );
    expect(comp.state$.getValue().data.jams).toEqual(before);
    expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(3);
  });

  it('adds the next jam in the visible period and selects it', () => {
    const comp = load();

    comp.addJam();

    expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
      gameId: 71,
      period: 1,
      jamNumber: 2,
      team1Score: 0,
      team2Score: 0,
    });
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(2);
  });

  it('shows an error and adds no jam when adding fails', () => {
    const comp = load();
    jamService.createOrUpdateJam.mockReturnValue(
      throwError(() => new Error('server down')),
    );

    comp.addJam();

    expect(notificationService.show).toHaveBeenCalledWith(
      Message.error('Failed to add jam'),
    );
    expect(comp.state$.getValue().data.jams.map((j) => j.jamNumber)).toEqual([
      1,
    ]);
    expect(comp.state$.getValue().data.selectedJamNumber).toBe(1);
  });

  it('navigates to previous and next jams, adding a new jam from the last jam', () => {
    const comp = load([
      jam(1, '2024-01-01T10:00:00.000000Z'),
      jam(2, '2024-01-01T10:01:00.000000Z'),
    ]);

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
    const comp = load();

    comp.deleteSelectedJam();

    expect(dialogService.show).toHaveBeenCalled();
    expect(jamService.deleteJam).not.toHaveBeenCalled(); // nothing before confirming
    vi.mocked(dialogService.show).mock.lastCall[0].onConfirm();
    expect(jamService.deleteJam).toHaveBeenCalledWith(71, 1, 1);
    expect(comp.state$.getValue().data.jams).toEqual([]);
  });

  describe('editor commands', () => {
    it('adds to the score and sends only the change for the selected jam', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3 }),
      ]);
      jamService.createOrUpdateJam.mockReturnValue(
        of(jam(1, '2024-01-01T10:01:00.000000Z', { team1Score: 7 })),
      );

      comp.changeScore(0, 4);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledTimes(1);
      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1ScoreDelta: 4,
      });
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(7);
    });

    it('keeps every quick tap and ignores an older response arriving late', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 5 }),
      ]);
      const first = new Subject<Jam>();
      const second = new Subject<Jam>();
      const third = new Subject<Jam>();
      jamService.createOrUpdateJam
        .mockReturnValueOnce(first)
        .mockReturnValueOnce(second)
        .mockReturnValueOnce(third);

      comp.changeScore(0, 1);
      comp.changeScore(0, 1);
      comp.changeScore(0, 1);

      // The screen already shows all three points; only the first save has gone out.
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(8);
      expect(jamService.createOrUpdateJam).toHaveBeenCalledTimes(1);

      first.next(jam(1, '2024-01-01T10:00:01.000000Z', { team1Score: 6 }));
      first.complete();
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(8);
      second.next(jam(1, '2024-01-01T10:00:02.000000Z', { team1Score: 7 }));
      second.complete();
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(8);
      third.next(jam(1, '2024-01-01T10:00:03.000000Z', { team1Score: 8 }));
      third.complete();
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(8);
      expect(jamService.createOrUpdateJam).toHaveBeenCalledTimes(3);
      expect(jamService.createOrUpdateJam).toHaveBeenLastCalledWith(
        expect.objectContaining({ team1ScoreDelta: 1 }),
      );
    });

    it('tells the server which skater a penalty belongs to, so another editor\'s skaters are kept', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3 }),
      ]);

      comp.changeSkaterPenalty(5, 1);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith(
        expect.objectContaining({ extraDataSkaterIds: [5] }),
      );
    });

    it('scores team 2 independently of team 1', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3, team2Score: 2 }),
      ]);

      comp.changeScore(1, 1);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team2ScoreDelta: 1,
      });
    });

    it('shows the score the server answered when it differs from the request', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3 }),
      ]);
      jamService.createOrUpdateJam.mockReturnValue(
        of(jam(1, '2024-01-01T10:02:00.000000Z', { team1Score: 10 })),
      );

      comp.changeScore(0, 4); // asks for 7, the server stored 10

      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(10);
    });

    it('allows the score to reach 0 but never goes below', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 3 }),
      ]);

      comp.changeScore(0, -4); // would be -1
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(3);

      comp.changeScore(0, -3); // exactly 0
      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1ScoreDelta: -3,
      });
      expect(comp.state$.getValue().selectedEditor?.team1Score).toBe(0);
    });

    it('sets the lead for a team that has none', () => {
      const comp = load([jam(1, '2024-01-01T10:00:00.000000Z')]);

      comp.setLead(1);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        lead: 1,
      });
      expect(comp.state$.getValue().selectedEditor?.lead).toBe(1);
    });

    it('switches the lead to the other team', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { lead: 1 }),
      ]);

      comp.setLead(2);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        lead: 2,
      });
    });

    it('clears the lead when the current lead is clicked again', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { lead: 1 }),
      ]);

      comp.setLead(1);

      expect(jamService.createOrUpdateJam).toHaveBeenCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        lead: -1,
      });
      expect(comp.state$.getValue().selectedEditor?.lead).toBe(-1);
    });

    it('toggles the star pass on and off', () => {
      const comp = load([jam(1, '2024-01-01T10:00:00.000000Z')]);

      comp.toggleStarPass(0);
      expect(jamService.createOrUpdateJam).toHaveBeenLastCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1StarPass: true,
      });
      expect(comp.state$.getValue().selectedEditor?.team1StarPass).toBe(true);

      comp.toggleStarPass(0);
      expect(jamService.createOrUpdateJam).toHaveBeenLastCalledWith({
        gameId: 71,
        period: 1,
        jamNumber: 1,
        team1StarPass: false,
      });
      expect(comp.state$.getValue().selectedEditor?.team1StarPass).toBe(false);
    });

    it('does nothing without a selected jam', () => {
      const comp = load([]);

      comp.changeScore(0, 1);
      comp.setLead(1);
      comp.toggleStarPass(1);

      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });
  });

  it('toggles page chrome while keeping page actions available', () => {
    const comp = load();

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
  });

  describe('polling', () => {
    it('fetches static data once, then polls only the game and jam delta', () => {
      load();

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
    });

    it('merges the delta into the jams and asks for newer changes next time', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 1 }),
      ]);
      jamService.getJamDelta.mockReturnValue(
        of({
          jams: [
            jam(1, '2024-01-01T10:05:00.000000Z', { team1Score: 6 }), // rescored
            jam(2, '2024-01-01T10:06:00.000000Z', { team2Score: 3 }), // new
          ],
          allIds: [1, 2],
        }),
      );

      vi.advanceTimersByTime(3000);

      const state = comp.state$.getValue();
      expect(state.data.jams.map((j) => [j.id, j.team1Score, j.team2Score])).toEqual([
        [1, 6, undefined],
        [2, undefined, 3],
      ]);
      expect(state.railItems.map((item) => item.team1Score)).toEqual([6, 0]);

      vi.advanceTimersByTime(3000);
      expect(jamService.getJamDelta).toHaveBeenLastCalledWith(
        71,
        '2024-01-01T10:06:00.000000Z',
      );
    });

    it('drops a jam the server no longer lists and moves the selection', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z'),
        jam(2, '2024-01-01T10:01:00.000000Z'),
      ]);
      expect(comp.state$.getValue().data.selectedJamNumber).toBe(2);
      jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [1] }));

      vi.advanceTimersByTime(3000);

      const state = comp.state$.getValue();
      expect(state.data.jams.map((j) => j.id)).toEqual([1]);
      expect(state.data.selectedJamNumber).toBe(1);
    });

    it('fetches the full jam list while no jam carries a timestamp', () => {
      const comp = load([jam(1)]);
      jamService.getJamByGameId.mockReturnValue(
        of([jam(1, undefined, { team1Score: 2 }), jam(2)]),
      );

      vi.advanceTimersByTime(3000);

      expect(jamService.getJamDelta).not.toHaveBeenCalled();
      expect(jamService.getJamByGameId).toHaveBeenCalledTimes(2);
      expect(
        comp.state$.getValue().data.jams.map((j) => [j.id, j.team1Score]),
      ).toEqual([
        [1, 2],
        [2, undefined],
      ]);
    });

    it('keeps the jams and polls again after a failed poll', () => {
      const comp = load([
        jam(1, '2024-01-01T10:00:00.000000Z', { team1Score: 1 }),
      ]);
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      jamService.getJamDelta.mockReturnValue(
        throwError(() => new Error('offline')),
      );

      vi.advanceTimersByTime(3000);
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(comp.state$.getValue().data.jams.map((j) => j.team1Score)).toEqual([
        1,
      ]);

      vi.advanceTimersByTime(3000);
      expect(jamService.getJamDelta).toHaveBeenCalledTimes(2);
      consoleError.mockRestore();
    });

    it('stops polling when auto refresh is switched off', () => {
      const comp = load();

      comp.toggleAutoRefresh();
      expect(comp.state$.getValue().data.autoRefresh).toBe(false);

      vi.advanceTimersByTime(9000);
      expect(jamService.getJamDelta).not.toHaveBeenCalled();
    });
  });
});
