import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { JamsComponent } from './jams.component';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { JamService } from '../../services/jam.service';
import { TeamLineService } from '../../services/team-line.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Game } from '../../models/game';
import { Jam } from '../../models/jam';
import { Skater } from '../../models/skater';
import { Action } from '../../models/action';
import { DialogOptions } from '../../models/dialog-options';

function makeGame(isLive = true): Game {
  return {
    id: 71,
    location: '',
    teamId1: 1,
    teamColor1: 'pink',
    teamId2: 2,
    teamColor2: 'black',
    isLive,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [],
  } as Game;
}

function makeSkater(id: number, teamId: number, isJammer = true): Skater {
  return {
    id,
    teamId,
    derbyName: 'S' + id,
    derbyNumber: String(id),
    isActive: true,
    isJammer,
    isCaptain: false,
    isPivot: false,
  };
}

function makeJam(period: number, jamNumber: number, extra: Partial<Jam> = {}): Jam {
  return { id: period * 100 + jamNumber, gameId: 71, period, jamNumber, ...extra };
}

describe('JamsComponent editing', () => {
  let jamService: any, gameService: any, notificationService: any, dialogService: any;
  let comp: JamsComponent;

  const team = (id: number) => ({ id, leagueId: 1, displayName: 'T' + id }) as any;

  function seed(jams: Jam[], opts: { actions?: Action[]; game?: Game } = {}) {
    comp.state$.invoke((s) =>
      s
        .withQueryId(71)
        .refresh(
          team(1),
          team(2),
          [makeSkater(10, 1), makeSkater(11, 1), makeSkater(12, 1, false)],
          [makeSkater(20, 2), makeSkater(21, 2)],
          [],
          [],
          opts.game ?? makeGame(),
          jams,
          opts.actions ?? [Action.EDIT],
        ),
    );
  }

  function lastPayload(): any {
    const calls = jamService.createOrUpdateJam.mock.calls;
    return calls[calls.length - 1][0];
  }

  function stateJam(period: number, jamNumber: number): Jam | undefined {
    return comp.state$
      .getValue()
      .data.jams.find((j) => j.period === period && j.jamNumber === jamNumber);
  }

  beforeEach(() => {
    jamService = {
      // The server echoes the posted fields merged into the stored jam.
      createOrUpdateJam: vi.fn().mockImplementation((payload: Partial<Jam>) =>
        of({
          ...(comp.state$
            .getValue()
            .data.jams.find(
              (j) => j.period === payload.period && j.jamNumber === payload.jamNumber,
            ) ?? {}),
          ...payload,
        } as Jam),
      ),
      deleteJam: vi.fn().mockReturnValue(of(undefined)),
    };
    gameService = { update: vi.fn() };
    notificationService = { show: vi.fn() };
    dialogService = { show: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        JamsComponent,
        { provide: TeamService, useValue: {} },
        { provide: SkaterService, useValue: {} },
        { provide: TeamLineService, useValue: {} },
        { provide: GameService, useValue: gameService },
        { provide: JamService, useValue: jamService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        { provide: PageService, useValue: { invoke: vi.fn() } },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
    comp = TestBed.inject(JamsComponent);
  });

  describe('scores', () => {
    beforeEach(() => seed([makeJam(1, 1, { team1Score: 3, team2Score: 0 }), makeJam(1, 2)]));

    it('typed score is sent as a number for the right jam and team', () => {
      comp.withTeam1Score(0, 1, { target: { value: '7' } } as unknown as Event);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 2, team1Score: 7 });

      comp.withTeam2Score(0, 0, { target: { value: '12' } } as unknown as Event);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team2Score: 12 });
    });

    it('typing 0 is allowed, a negative score is never sent', () => {
      comp.withTeam1Score(0, 0, { target: { value: '0' } } as unknown as Event);
      expect(lastPayload().team1Score).toBe(0);
      expect(jamService.createOrUpdateJam).toHaveBeenCalledTimes(1);

      comp.withTeam1Score(0, 0, { target: { value: '-1' } } as unknown as Event);
      comp.withTeam2Score(0, 0, { target: { value: '-5' } } as unknown as Event);
      expect(jamService.createOrUpdateJam).toHaveBeenCalledTimes(1);
    });

    it('decrease subtracts one from the current score', () => {
      comp.decreaseTeam1Score(0, 0);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team1Score: 2 });
    });

    it('decrease at 0 sends nothing (score never goes below 0)', () => {
      comp.decreaseTeam1Score(0, 1); // jam 2 has no score
      comp.decreaseTeam2Score(0, 0); // team 2 score is 0
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('decrease works down to exactly 0', () => {
      comp.withTeam2Score(0, 0, { target: { value: '1' } } as unknown as Event);
      jamService.createOrUpdateJam.mockClear();
      comp.decreaseTeam2Score(0, 0);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team2Score: 0 });
    });

    it('increase adds one by default and the given amount otherwise', () => {
      comp.increaseTeam1Score(0, 0);
      expect(lastPayload().team1Score).toBe(4);
      // each save is stored, so the next click builds on 4
      comp.increaseTeam1Score(0, 0, 4);
      expect(lastPayload().team1Score).toBe(8);
      comp.increaseTeam2Score(0, 1);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 2, team2Score: 1 });
      comp.increaseTeam2Score(0, 1, 4);
      expect(lastPayload().team2Score).toBe(5);
    });

    it('a saved score is reflected in the state', () => {
      comp.increaseTeam1Score(0, 0, 4);
      expect(stateJam(1, 1)!.team1Score).toBe(7); // 3 + 4
    });

    it('a failed save shows an error and leaves the state as it was', () => {
      jamService.createOrUpdateJam.mockReturnValue(throwError(() => new Error('x')));
      comp.increaseTeam1Score(0, 0);
      expect(notificationService.show).toHaveBeenCalledTimes(1);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to save jam',
      });
      expect(stateJam(1, 1)!.team1Score).toBe(3);
    });
  });

  describe('jam fields', () => {
    beforeEach(() => seed([makeJam(1, 1), makeJam(2, 1)]));

    it('lead: sends the chosen value, -1 when cleared', () => {
      comp.withLead(1, 0, 2);
      expect(lastPayload()).toEqual({ gameId: 71, period: 2, jamNumber: 1, lead: 2 });
      comp.withLead(0, 0, undefined as any);
      expect(lastPayload().lead).toBe(-1);
      comp.withLead(0, 0, 0);
      expect(lastPayload().lead).toBe(0);
    });

    it('jammers: send the skater id per team, -1 when cleared', () => {
      comp.withTeam1Jammer(0, 0, makeSkater(10, 1));
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team1JammerId: 10 });
      comp.withTeam2Jammer(0, 0, makeSkater(21, 2));
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team2JammerId: 21 });
      comp.withTeam1Jammer(0, 0, undefined);
      expect(lastPayload().team1JammerId).toBe(-1);
      comp.withTeam2Jammer(0, 0, undefined);
      expect(lastPayload().team2JammerId).toBe(-1);
    });

    it('blockers: slot 0 is the pivot, 1-3 the blockers, per team', () => {
      const s = makeSkater(11, 1);
      const expected: { team: string; field: string }[] = [
        { team: '0-0', field: 'team1PivotId' },
        { team: '0-1', field: 'team1Blocker1Id' },
        { team: '0-2', field: 'team1Blocker2Id' },
        { team: '0-3', field: 'team1Blocker3Id' },
        { team: '1-0', field: 'team2PivotId' },
        { team: '1-1', field: 'team2Blocker1Id' },
        { team: '1-2', field: 'team2Blocker2Id' },
        { team: '1-3', field: 'team2Blocker3Id' },
      ];
      for (const e of expected) {
        const [team, slot] = e.team.split('-').map(Number);
        comp.withBlocker(0, 0, team, slot, s);
        expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, [e.field]: 11 });
      }
      comp.withBlocker(0, 0, 1, 2, undefined);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team2Blocker2Id: -1 });
    });

    it('blockers: unknown slot or team sends nothing', () => {
      comp.withBlocker(0, 0, 0, 4, makeSkater(11, 1));
      comp.withBlocker(0, 0, 1, -1, makeSkater(11, 1));
      comp.withBlocker(0, 0, 2, 1, makeSkater(11, 1));
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('lines: send the line id per team, -1 when cleared', () => {
      comp.withTeam1Line(0, 0, { id: 5, teamId: 1, displayName: 'A', isActive: true });
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team1LineId: 5 });
      comp.withTeam2Line(0, 0, { id: 6, teamId: 2, displayName: 'B', isActive: true });
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team2LineId: 6 });
      comp.withTeam1Line(0, 0, undefined);
      expect(lastPayload().team1LineId).toBe(-1);
      comp.withTeam2Line(0, 0, undefined);
      expect(lastPayload().team2LineId).toBe(-1);
    });

    it('star pass: sends the checkbox value, including false', () => {
      comp.withTeam1StarPass(0, 0, true);
      expect(lastPayload()).toEqual({ gameId: 71, period: 1, jamNumber: 1, team1StarPass: true });
      comp.withTeam2StarPass(1, 0, true);
      expect(lastPayload()).toEqual({ gameId: 71, period: 2, jamNumber: 1, team2StarPass: true });
      comp.withTeam1StarPass(0, 0, false);
      expect(lastPayload().team1StarPass).toBe(false);
      comp.withTeam2StarPass(0, 0, false);
      expect(lastPayload().team2StarPass).toBe(false);
    });
  });

  describe('penalties', () => {
    const penalties = [
      { skaterId: 10, code: 'X' },
      { skaterId: 11, code: 'Y' },
      { skaterId: 10, code: 'Z' },
    ];
    const laps = [{ skaterId: 10, segment: 1, lane: 1 }];

    beforeEach(() =>
      seed([
        makeJam(1, 1, {
          team1JammerId: 10,
          team2JammerId: 20,
          extraData: JSON.stringify({ penalties, laps }),
        }),
        makeJam(1, 2), // no jammer
      ]),
    );

    it('fewer penalties drops the surplus ones of that jammer only', () => {
      comp.withJammerPenaltyCount(0, 0, 0, 1);
      const p = lastPayload();
      expect(p).toMatchObject({ gameId: 71, period: 1, jamNumber: 1 });
      expect(JSON.parse(p.extraData)).toEqual({
        penalties: [
          { skaterId: 11, code: 'Y' },
          { skaterId: 10, code: 'X' },
        ],
        laps,
      });
    });

    it('count 0 removes all penalties of the jammer', () => {
      comp.withJammerPenaltyCount(0, 0, 0, 0);
      expect(JSON.parse(lastPayload().extraData).penalties).toEqual([{ skaterId: 11, code: 'Y' }]);
    });

    it('more penalties adds placeholder "?" penalties after the existing ones', () => {
      comp.withJammerPenaltyCount(0, 0, 0, 3);
      expect(JSON.parse(lastPayload().extraData).penalties).toEqual([
        { skaterId: 11, code: 'Y' },
        { skaterId: 10, code: 'X' },
        { skaterId: 10, code: 'Z' },
        { skaterId: 10, code: '?' },
      ]);
    });

    it('uses the jammer of the requested team', () => {
      comp.withJammerPenaltyCount(0, 0, 1, 2);
      expect(JSON.parse(lastPayload().extraData).penalties).toEqual([
        ...penalties,
        { skaterId: 20, code: '?' },
        { skaterId: 20, code: '?' },
      ]);
    });

    it('a negative count sends nothing', () => {
      comp.withJammerPenaltyCount(0, 0, 0, -1);
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('sends nothing without a jam, or without a jammer on the jam', () => {
      comp.withJammerPenaltyCount(1, 0, 0, 1); // period 2 does not exist
      comp.withJammerPenaltyCount(0, 1, 0, 1); // jam 2 has no jammer
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('sends nothing when the user may not edit', () => {
      seed([makeJam(1, 1, { team1JammerId: 10 })], { actions: [Action.READ] });
      comp.withJammerPenaltyCount(0, 0, 0, 1);
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });
  });

  describe('laps', () => {
    const laps = [
      { skaterId: 10, segment: 1, lane: 1 },
      { skaterId: 11, segment: 2, lane: 2 },
      { skaterId: 10, segment: 3, lane: 3 },
    ];

    beforeEach(() =>
      seed([
        makeJam(1, 1, {
          team1JammerId: 10,
          team2JammerId: 20,
          extraData: JSON.stringify({ penalties: [], laps }),
        }),
        makeJam(1, 2),
      ]),
    );

    it('withLap appends a lap for the jammer of the team', () => {
      comp.withLap(0, 0, 0, { segment: 4, lane: 2 });
      const p = lastPayload();
      expect(p).toMatchObject({ gameId: 71, period: 1, jamNumber: 1 });
      expect(JSON.parse(p.extraData).laps).toEqual([...laps, { skaterId: 10, segment: 4, lane: 2 }]);

      // the first lap is stored now; team 2's jammer gets the next one
      comp.withLap(0, 0, 1, { segment: 0, lane: 1 });
      expect(JSON.parse(lastPayload().extraData).laps).toEqual([
        ...laps,
        { skaterId: 10, segment: 4, lane: 2 },
        { skaterId: 20, segment: 0, lane: 1 },
      ]);
    });

    it('withLap sends nothing without a jam or a jammer', () => {
      comp.withLap(1, 0, 0, { segment: 1, lane: 1 });
      comp.withLap(0, 1, 0, { segment: 1, lane: 1 });
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('undoLap removes only the last lap of that jammer', () => {
      comp.undoLap(0, 0, 0);
      expect(JSON.parse(lastPayload().extraData).laps).toEqual([laps[0], laps[1]]);
    });

    it('undoLap for a jammer without laps keeps all laps', () => {
      comp.undoLap(0, 0, 1);
      expect(JSON.parse(lastPayload().extraData).laps).toEqual(laps);
    });

    it('undoLap sends nothing without a jam or a jammer', () => {
      comp.undoLap(1, 0, 0);
      comp.undoLap(0, 1, 1);
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });
  });

  describe('deleteLastJam', () => {
    beforeEach(() => seed([makeJam(1, 1), makeJam(1, 2), makeJam(2, 1)]));

    it('asks for confirmation and deletes nothing before it is given', () => {
      comp.deleteLastJam(0);
      expect(dialogService.show).toHaveBeenCalledTimes(1);
      const options: DialogOptions = dialogService.show.mock.calls[0][0];
      expect(options.title).toBe('Delete Jam');
      expect(jamService.deleteJam).not.toHaveBeenCalled();
    });

    it('cancelling deletes nothing', () => {
      comp.deleteLastJam(0);
      dialogService.show.mock.calls[0][0].onCancel();
      expect(jamService.deleteJam).not.toHaveBeenCalled();
      expect(comp.state$.getValue().data.jams.length).toBe(3);
    });

    it('confirming deletes the last jam of that period and removes it from the state', () => {
      comp.deleteLastJam(0);
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(jamService.deleteJam).toHaveBeenCalledWith(71, 1, 2);
      expect(
        comp.state$.getValue().data.jams.map((j) => [j.period, j.jamNumber]),
      ).toEqual([
        [1, 1],
        [2, 1],
      ]);
    });

    it('confirming for period 2 deletes period 2 jam', () => {
      comp.deleteLastJam(1);
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(jamService.deleteJam).toHaveBeenCalledWith(71, 2, 1);
    });

    it('a period without jams deletes nothing', () => {
      seed([makeJam(1, 1)]);
      comp.deleteLastJam(1);
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(jamService.deleteJam).not.toHaveBeenCalled();
    });

    it('a failed delete shows an error and keeps the jam', () => {
      jamService.deleteJam.mockReturnValue(throwError(() => new Error('x')));
      comp.deleteLastJam(0);
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to delete jam',
      });
      expect(comp.state$.getValue().data.jams.length).toBe(3);
    });
  });

  describe('live and finished toggles', () => {
    it('going live needs no confirmation and sends isLive true', () => {
      seed([], { game: makeGame(false) });
      gameService.update.mockReturnValue(of({ ...makeGame(false), isLive: true }));
      comp.toggleLiveStatistics();
      expect(dialogService.show).not.toHaveBeenCalled();
      expect(gameService.update).toHaveBeenCalledWith(71, { isLive: true });
      expect(comp.state$.getValue().data.game!.isLive).toBe(true);
    });

    it('ending live statistics asks first and only updates once confirmed', () => {
      seed([], { game: makeGame(true) });
      gameService.update.mockReturnValue(of({ ...makeGame(true), isLive: false }));
      comp.toggleLiveStatistics();

      expect(dialogService.show).toHaveBeenCalledTimes(1);
      expect(dialogService.show.mock.calls[0][0].title).toBe('Stop Live Statistics');
      expect(gameService.update).not.toHaveBeenCalled();

      dialogService.show.mock.calls[0][0].onConfirm();
      expect(gameService.update).toHaveBeenCalledWith(71, { isLive: false });
      expect(comp.state$.getValue().data.game!.isLive).toBe(false);
    });

    it('cancelling the live dialog changes nothing', () => {
      seed([], { game: makeGame(true) });
      comp.toggleLiveStatistics();
      dialogService.show.mock.calls[0][0].onCancel();
      expect(gameService.update).not.toHaveBeenCalled();
    });

    it('without a loaded game nothing happens', () => {
      comp.toggleLiveStatistics();
      comp.toggleGameFinished();
      expect(dialogService.show).not.toHaveBeenCalled();
      expect(gameService.update).not.toHaveBeenCalled();
    });

    it('a failed live update shows an error', () => {
      seed([], { game: makeGame(false) });
      gameService.update.mockReturnValue(throwError(() => new Error('x')));
      comp.toggleLiveStatistics();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to toggle live statistics',
      });
    });

    it('toggleGameFinished flips isFinished without asking', () => {
      seed([]);
      gameService.update.mockReturnValue(of({ ...makeGame(), isFinished: true }));
      comp.toggleGameFinished();
      expect(gameService.update).toHaveBeenCalledWith(71, { isFinished: true });
      expect(comp.state$.getValue().data.game!.isFinished).toBe(true);
    });
  });

  describe('newJam', () => {
    it('does nothing without a game id', () => {
      comp.newJam(0);
      expect(jamService.createOrUpdateJam).not.toHaveBeenCalled();
    });

    it('creates the next number in the period with 0-0 scores and no guesses', () => {
      seed([makeJam(1, 1), makeJam(1, 2), makeJam(2, 1)]);
      comp.newJam(0);
      expect(lastPayload()).toEqual({
        gameId: 71,
        period: 1,
        jamNumber: 3,
        team1Score: 0,
        team2Score: 0,
      });
      comp.newJam(1);
      expect(lastPayload()).toMatchObject({ period: 2, jamNumber: 2 });
    });

    it('starts a period at jam 1', () => {
      seed([makeJam(1, 1)]);
      comp.newJam(1);
      expect(lastPayload()).toEqual({
        gameId: 71,
        period: 2,
        jamNumber: 1,
        team1Score: 0,
        team2Score: 0,
      });
    });

    it('with auto complete it pre-fills the jammers that rotate', () => {
      // Each team alternates two jammers: the next jam repeats the older one.
      seed([
        makeJam(1, 1, { team1JammerId: 10, team2JammerId: 20 }),
        makeJam(1, 2, { team1JammerId: 11, team2JammerId: 21 }),
        makeJam(1, 3, { team1JammerId: 10, team2JammerId: 20 }),
        makeJam(1, 4, { team1JammerId: 11, team2JammerId: 21 }),
      ]);
      comp.toggleSmartCompletion();
      comp.newJam(0);
      expect(lastPayload()).toEqual({
        gameId: 71,
        period: 1,
        jamNumber: 5,
        team1Score: 0,
        team2Score: 0,
        team1JammerId: 10,
        team2JammerId: 20,
      });
    });

    it('toggling auto complete twice turns the pre-fill off again', () => {
      seed([
        makeJam(1, 1, { team1JammerId: 10, team2JammerId: 20 }),
        makeJam(1, 2, { team1JammerId: 11, team2JammerId: 21 }),
        makeJam(1, 3, { team1JammerId: 10, team2JammerId: 20 }),
        makeJam(1, 4, { team1JammerId: 11, team2JammerId: 21 }),
      ]);
      comp.toggleSmartCompletion();
      comp.toggleSmartCompletion();
      comp.newJam(0);
      expect(lastPayload().team1JammerId).toBeUndefined();
    });
  });
});
