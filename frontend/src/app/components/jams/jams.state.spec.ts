import { JamsState } from './jams.state';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';
import { Jam } from '../../models/jam';
import { TeamLine } from '../../models/team-line';
import { Game } from '../../models/game';
import { Action } from '../../models/action';

//
// JamsState is a plain immutable class (no Angular), so it is tested directly.
// Numbers in the tests are worked out by hand in the comments.
//

const T1 = team(1, 'Team Alpha');
const T2 = team(8, 'Team Bravo');

function team(id: number, displayName: string): Team {
  return { id, leagueId: 1, displayName };
}

function skater(id: number, teamId: number, derbyName: string, opts: Partial<Skater> = {}): Skater {
  return {
    id,
    teamId,
    derbyName,
    derbyNumber: String(id),
    isActive: true,
    isJammer: false,
    isCaptain: false,
    isPivot: false,
    ...opts,
  };
}

function line(id: number, teamId: number, displayName: string, isActive = true): TeamLine {
  return { id, teamId, displayName, isActive };
}

function game(overrides: Partial<Game> = {}): Game {
  return {
    id: 71,
    location: 'Test',
    teamId1: 1,
    teamColor1: 'pink',
    teamId2: 8,
    teamColor2: 'black',
    isLive: false,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [1],
    ...overrides,
  };
}

interface JamOpts {
  period?: number;
  lead?: number;
  team1JammerId?: number;
  team2JammerId?: number;
  team1PivotId?: number;
  team2PivotId?: number;
  team1Blocker1Id?: number;
  team1LineId?: number;
  team2LineId?: number;
  team1StarPass?: boolean;
  team1Score?: number;
  team2Score?: number;
  penalties?: { skaterId: number; code: string }[];
  laps?: { skaterId: number; segment: number; lane: number }[];
}

function jam(jamNumber: number, opts: JamOpts = {}): Jam {
  const { penalties, laps, period, ...rest } = opts;
  return {
    gameId: 71,
    jamNumber,
    period: period ?? 1,
    ...rest,
    extraData: JSON.stringify({ penalties: penalties ?? [], laps: laps ?? [] }),
  };
}

const SKATERS1 = [skater(1, 1, 'Ann'), skater(2, 1, 'Bea')];
const SKATERS2 = [skater(101, 8, 'Cy'), skater(102, 8, 'Di')];

function build(
  jams: Jam[],
  extra: {
    skaters1?: Skater[];
    skaters2?: Skater[];
    lines1?: TeamLine[];
    lines2?: TeamLine[];
    game?: Game | undefined;
    actions?: Action[];
  } = {},
): JamsState {
  return JamsState.create().refresh(
    T1,
    T2,
    extra.skaters1 ?? SKATERS1,
    extra.skaters2 ?? SKATERS2,
    extra.lines1 ?? [],
    extra.lines2 ?? [],
    'game' in extra ? extra.game : game(),
    // copy: refresh sorts the array it is given
    jams.slice(),
    extra.actions ?? [Action.EDIT],
  );
}

describe('JamsState', () => {
  describe('permissions', () => {
    it('canEdit is true only when the actions contain edit', () => {
      expect(build([], { actions: [Action.EDIT] }).canEdit).toBe(true);
      expect(build([], { actions: [Action.READ] }).canEdit).toBe(false);
      expect(build([], { actions: [Action.READ, Action.DELETE] }).canEdit).toBe(false);
      expect(build([], { actions: [] }).canEdit).toBe(false);
    });

    it('canEditJams needs edit and a game that is not finished', () => {
      expect(build([], { game: game({ isFinished: false }) }).canEditJams).toBe(true);
      expect(build([], { game: game({ isFinished: true }) }).canEditJams).toBe(false);
      expect(build([], { game: game({ isFinished: false }), actions: [Action.READ] }).canEditJams).toBe(false);
    });

    it('canEditJams is true for a user with edit while the game is not loaded yet', () => {
      expect(build([], { game: undefined }).canEditJams).toBe(true);
    });

    it('canDelete only offers the last jam of a period, and only with edit', () => {
      const jams = [jam(1), jam(2), jam(1, { period: 2 })];
      const state = build(jams);
      expect(state.canDelete(1, 2)).toBe(true);
      expect(state.canDelete(1, 1)).toBe(false);
      expect(state.canDelete(2, 1)).toBe(true);

      const readOnly = build(jams, { actions: [Action.READ] });
      expect(readOnly.canDelete(1, 2)).toBe(false);
    });

    it('canDelete is also allowed on a finished game (it only checks edit)', () => {
      const state = build([jam(1)], { game: game({ isFinished: true }) });
      expect(state.canDelete(1, 1)).toBe(true);
    });
  });

  describe('jam numbering', () => {
    it('getNewJamNumber is 1 for an empty game', () => {
      expect(build([]).getNewJamNumber(1)).toBe(1);
    });

    it('getNewJamNumber is the highest number of that period plus one', () => {
      const state = build([jam(1), jam(2), jam(3), jam(1, { period: 2 })]);
      expect(state.getNewJamNumber(1)).toBe(4);
      expect(state.getNewJamNumber(2)).toBe(2);
    });

    it('getNewJamNumber is 1 for a period that has no jams yet', () => {
      const state = build([jam(1), jam(2)]);
      expect(state.getNewJamNumber(2)).toBe(1);
    });

    it('isLastJamPerPeriod is false for an empty game', () => {
      expect(build([]).isLastJamPerPeriod(1, 1)).toBe(false);
    });

    it('isLastJamPerPeriod is true only for the highest jam of that period', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]);
      expect(state.isLastJamPerPeriod(1, 2)).toBe(true);
      expect(state.isLastJamPerPeriod(1, 1)).toBe(false);
      expect(state.isLastJamPerPeriod(2, 1)).toBe(true);
    });

    it('isLastJamPerPeriod is false for a period without jams', () => {
      // period 2 has no jams: new number is 1, so jam 0 would be "last"; jam 1 is not
      const state = build([jam(1)]);
      expect(state.isLastJamPerPeriod(2, 1)).toBe(false);
    });

    it('isLastJam is true only for the very last jam of the game', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]);
      expect(state.isLastJam(2, 1)).toBe(true);
      expect(state.isLastJam(1, 2)).toBe(false);
      expect(state.isLastJam(1, 1)).toBe(false);
    });

    it('isLastJam is false when there are no jams', () => {
      expect(build([]).isLastJam(1, 1)).toBe(false);
    });

    it('getLastJam returns the last jam overall or of a given (0-based) period', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]);
      expect(state.getLastJam()).toMatchObject({ period: 2, jamNumber: 1 });
      expect(state.getLastJam(0)).toMatchObject({ period: 1, jamNumber: 2 });
      expect(state.getLastJam(1)).toMatchObject({ period: 2, jamNumber: 1 });
      expect(build([jam(1)]).getLastJam(1)).toBeUndefined();
      expect(build([]).getLastJam()).toBeUndefined();
    });
  });

  describe('refresh: sorting and filtering', () => {
    it('sorts jams by period, then jam number, whatever order they arrive in', () => {
      const state = build([
        jam(1, { period: 2 }),
        jam(2),
        jam(1),
      ]);
      expect(state.data.jams.map((j) => [j.period, j.jamNumber])).toEqual([
        [1, 1],
        [1, 2],
        [2, 1],
      ]);
    });

    it('keeps jam extra data in the same order as the sorted jams', () => {
      const state = build([
        jam(2, { penalties: [{ skaterId: 1, code: 'X' }, { skaterId: 2, code: 'Y' }] }),
        jam(1, { penalties: [{ skaterId: 1, code: 'C' }] }),
      ]);
      expect(state.data.jamExtraDatas.map((e) => e.penalties.length)).toEqual([1, 2]);
    });

    it('drops inactive skaters unless a jam uses them', () => {
      const inactiveUnused = skater(3, 1, 'Unused', { isActive: false });
      const inactiveUsed = skater(4, 1, 'Used', { isActive: false });
      const state = build([jam(1, { team1PivotId: 4 })], {
        skaters1: [SKATERS1[0], inactiveUnused, inactiveUsed],
      });
      expect(state.data.skaters1.map((s) => s.id).sort()).toEqual([1, 4]);
    });

    it('sorts skaters by number, then by derby name', () => {
      const state = build([], {
        skaters1: [
          skater(1, 1, 'Zed', { derbyNumber: '5' }),
          skater(2, 1, 'Amy', { derbyNumber: '5' }),
          skater(3, 1, 'Mid', { derbyNumber: '3' }),
        ],
      });
      expect(state.data.skaters1.map((s) => s.derbyName)).toEqual(['Mid', 'Amy', 'Zed']);
    });

    it('drops inactive lines unless a jam uses them, and sorts lines by name', () => {
      const state = build([jam(1, { team1LineId: 12 })], {
        lines1: [
          line(10, 1, 'B line'),
          line(11, 1, 'Old', false),
          line(12, 1, 'A old line', false),
        ],
      });
      expect(state.data.lines1.map((l) => l.displayName)).toEqual(['A old line', 'B line']);
    });

    it('builds id lookup maps per team from the filtered skaters and lines', () => {
      const state = build([], {
        lines1: [line(10, 1, 'A')],
        lines2: [line(20, 8, 'X')],
      });
      expect(state.data.skater1Map[2].derbyName).toBe('Bea');
      expect(state.data.skater2Map[102].derbyName).toBe('Di');
      expect(state.data.skater1Map[102]).toBeUndefined();
      expect(state.data.line1Map[10].displayName).toBe('A');
      expect(state.data.line2Map[20].displayName).toBe('X');
    });

    it('uses default names until the teams are known and the display names after', () => {
      expect(JamsState.create().team1Name).toBe('Team 1');
      expect(JamsState.create().team2Name).toBe('Team 2');
      const state = build([]);
      expect(state.team1Name).toBe('Team Alpha');
      expect(state.team2Name).toBe('Team Bravo');
    });
  });

  describe('refresh: per-jam view data', () => {
    it('resolves jammer, pivot, blockers, line, lead, star pass and score of a jam', () => {
      const state = build(
        [
          jam(1, {
            lead: 1,
            team1JammerId: 1,
            team1PivotId: 2,
            team1Blocker1Id: 1,
            team1LineId: 10,
            team1StarPass: true,
            team2JammerId: 101,
            team1Score: 4,
          }),
        ],
        { lines1: [line(10, 1, 'A')] },
      );
      const view = state.data.periodJamData[0][0];
      expect(view.jamIndex).toBe(0);
      expect(view.periodIndex).toBe(0);
      expect(view.lead).toBe(1);
      expect(view.team1Jammer?.id).toBe(1);
      expect(view.team2Jammer?.id).toBe(101);
      expect(view.team1Line?.id).toBe(10);
      expect(view.team2Line).toBeUndefined();
      expect(view.blockers[0].map((s) => s?.id)).toEqual([2, 1, undefined, undefined]);
      expect(view.blockers[1].map((s) => s?.id)).toEqual([undefined, undefined, undefined, undefined]);
      expect(view.team1StarPass).toBe(true);
      expect(view.team2StarPass).toBe(false);
      expect(view.team1Score).toBe(4);
      expect(view.team2Score).toBe(0);
    });

    it('treats a jam whose skater id is not in the team as no skater', () => {
      // 101 belongs to team 2, so it must not resolve as the team 1 jammer
      const view = build([jam(1, { team1JammerId: 101 })]).data.periodJamData[0][0];
      expect(view.team1Jammer).toBeUndefined();
    });

    it('splits jams by period and sorts them by jam number inside each period', () => {
      const state = build([
        jam(2, { period: 2 }),
        jam(3),
        jam(1, { period: 2 }),
        jam(1),
        jam(2),
      ]);
      expect(state.data.periodJamData[0].map((v) => [v.periodIndex, v.jamIndex])).toEqual([[0, 0], [0, 1], [0, 2]]);
      expect(state.data.periodJamData[1].map((v) => [v.periodIndex, v.jamIndex])).toEqual([[1, 0], [1, 1]]);
    });

    it('stores jams of each period under their own period and 0-based jam index', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]);
      expect(state.data.periodJamData[0].map((v) => v.jamIndex)).toEqual([0, 1]);
      expect(state.data.periodJamData[1].map((v) => v.jamIndex)).toEqual([0]);
      expect(state.data.periodJamData[1][0].periodIndex).toBe(1);
    });

    it('counts penalties per team, ignoring penalties of unknown skaters', () => {
      const state = build([
        jam(1, {
          penalties: [
            { skaterId: 1, code: 'C' },
            { skaterId: 1, code: 'X' },
            { skaterId: 2, code: 'F' },
            { skaterId: 101, code: 'C' },
            { skaterId: 999, code: 'C' },
          ],
        }),
      ]);
      const view = state.data.periodJamData[0][0];
      // team 1: skater 1 twice + skater 2 once = 3; team 2: skater 101 once = 1; 999 is nobody's
      expect(view.team1Penalties).toBe(3);
      expect(view.team2Penalties).toBe(1);
    });

    it('tolerates jams without extra data', () => {
      const bare: Jam = { gameId: 71, period: 1, jamNumber: 1 };
      const view = build([bare]).data.periodJamData[0][0];
      expect(view.team1Penalties).toBe(0);
      expect(view.team2Penalties).toBe(0);
    });

    it('expands only the overall last jam when nothing is selected', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]);
      expect(state.data.periodJamData[0].map((v) => v.isExpanded)).toEqual([false, false]);
      expect(state.data.periodJamData[1].map((v) => v.isExpanded)).toEqual([true]);
    });

    it('expands the selected jam instead of the last one after withSelection', () => {
      const state = build([jam(1), jam(2), jam(1, { period: 2 })]).withSelection(0, 0);
      expect(state.data.selectedPeriodIndex).toBe(0);
      expect(state.data.selectedJamIndex).toBe(0);
      expect(state.data.periodJamData[0].map((v) => v.isExpanded)).toEqual([true, false]);
      expect(state.data.periodJamData[1].map((v) => v.isExpanded)).toEqual([false]);
    });

    it('selecting the selected jam again clears the selection and re-expands the last jam', () => {
      const state = build([jam(1), jam(2)]).withSelection(0, 0).withSelection(0, 0);
      expect(state.data.selectedPeriodIndex).toBeUndefined();
      expect(state.data.selectedJamIndex).toBeUndefined();
      expect(state.data.periodJamData[0].map((v) => v.isExpanded)).toEqual([false, true]);
    });

    it('selecting the last jam leaves the selection empty', () => {
      const state = build([jam(1), jam(2)]).withSelection(0, 1);
      expect(state.data.selectedPeriodIndex).toBeUndefined();
      expect(state.data.periodJamData[0].map((v) => v.isExpanded)).toEqual([false, true]);
    });

    it('isMoreVisible is false for an undefined period when nothing is selected', () => {
      expect(build([jam(1)]).isMoreVisible(undefined, undefined)).toBe(false);
    });
  });

  describe('lap infos', () => {
    const laps1 = [
      { skaterId: 1, segment: 0, lane: 1 },
      { skaterId: 101, segment: 3, lane: 2 },
    ];
    const laps2 = [{ skaterId: 1, segment: 2, lane: 3 }];
    const state = build([jam(1, { laps: laps1 }), jam(2, { laps: laps2 })]);

    it('returns the laps of the given jam that belong to the given team', () => {
      expect(state.getLapInfos(0, 0, 0)).toEqual([laps1[0]]);
      expect(state.getLapInfos(0, 0, 1)).toEqual([laps1[1]]);
    });

    it('selects the jam by 0-based period and jam index', () => {
      expect(state.getLapInfos(0, 1, 0)).toEqual(laps2);
      expect(state.getLapInfos(0, 1, 1)).toEqual([]);
      expect(state.getLapInfos(1, 0, 0)).toEqual([]);
    });

    it('ignores laps of skaters that are not in the filtered team skaters', () => {
      const s = build([jam(1, { laps: [{ skaterId: 55, segment: 1, lane: 1 }] })]);
      expect(s.getLapInfos(0, 0, 0)).toEqual([]);
      expect(s.getLapInfos(0, 0, 1)).toEqual([]);
    });
  });

  describe('scores', () => {
    const jams = [
      jam(1, { team1Score: 3, team2Score: 5 }),
      jam(2, { team1Score: 10, team2Score: 0 }),
      jam(1, { period: 2, team1Score: 7, team2Score: 2 }),
    ];

    it('toTeam1Score / toTeam2Score sum a whole period', () => {
      const state = build(jams);
      // period 1: 3 + 10 = 13 and 5 + 0 = 5; period 2: 7 and 2
      expect(state.toTeam1Score(1)).toBe(13);
      expect(state.toTeam2Score(1)).toBe(5);
      expect(state.toTeam1Score(2)).toBe(7);
      expect(state.toTeam2Score(2)).toBe(2);
    });

    it('toTeam1Score / toTeam2Score return one jam when a jam number is given', () => {
      const state = build(jams);
      expect(state.toTeam1Score(1, 2)).toBe(10);
      expect(state.toTeam2Score(1, 1)).toBe(5);
      expect(state.toTeam1Score(2, 1)).toBe(7);
    });

    it('returns 0 for a jam or period that does not exist, and for jams without score', () => {
      const state = build([{ gameId: 71, period: 1, jamNumber: 1 }]);
      expect(state.toTeam1Score(1, 1)).toBe(0);
      expect(state.toTeam2Score(1)).toBe(0);
      expect(state.toTeam1Score(2)).toBe(0);
      expect(state.toTeam2Score(1, 9)).toBe(0);
    });

    it('recalculates period scores and game totals on refresh', () => {
      const state = build(jams);
      // team 1: 13 + 7 = 20, team 2: 5 + 2 = 7
      expect(state.data.periodScores).toEqual([[13, 7], [5, 2]]);
      expect(state.data.game?.score1).toBe(20);
      expect(state.data.game?.score2).toBe(7);
    });

    it('overwrites a stale score on the game with the total of the jams', () => {
      const state = build(jams, { game: game({ score1: 99, score2: 99 }) });
      expect(state.data.game?.score1).toBe(20);
      expect(state.data.game?.score2).toBe(7);
    });

    it('has zero scores for a game without jams', () => {
      const state = build([]);
      expect(state.data.periodScores).toEqual([[0, 0], [0, 0]]);
      expect(state.data.game?.score1).toBe(0);
      expect(state.data.game?.score2).toBe(0);
    });

    it('still computes period scores when the game is not loaded', () => {
      const state = build(jams, { game: undefined });
      expect(state.data.game).toBeUndefined();
      expect(state.data.periodScores).toEqual([[13, 7], [5, 2]]);
    });
  });

  describe('pivot or line column', () => {
    it('shows pivots for a team that uses more pivots than lines', () => {
      const state = build([
        jam(1, { team1PivotId: 1, team2LineId: 20 }),
        jam(2, { team1PivotId: 2, team2LineId: 20 }),
      ]);
      // team 1: 2 pivots > 0 lines; team 2: 0 pivots > 2 lines is false
      expect(state.data.showPivotCalculated).toBe(true);
      expect(state.data.showPivot).toEqual([true, false]);
    });

    it('shows lines on a tie of pivots and lines', () => {
      const state = build([jam(1, { team1PivotId: 1, team1LineId: 10 })]);
      expect(state.data.showPivot[0]).toBe(false);
    });

    it('is calculated only once, later jam changes do not flip it', () => {
      const first = build([jam(1, { team1LineId: 10 })]);
      expect(first.data.showPivot).toEqual([false, false]);
      const later = first.refreshJam(jam(2, { team1PivotId: 1 })).refreshJam(jam(3, { team1PivotId: 2 }));
      expect(later.data.showPivot).toEqual([false, false]);
    });

    it('withShowPivot changes one team only and leaves the original state alone', () => {
      const state = build([]);
      const next = state.withShowPivot(1, true);
      expect(next.data.showPivot).toEqual([false, true]);
      expect(state.data.showPivot).toEqual([false, false]);
    });
  });

  describe('guessing the next jam', () => {
    it('highlights nothing without jams', () => {
      const state = build([]);
      expect(state.data.skaterHighlights).toEqual([]);
      expect(state.data.lineHighlights).toEqual([]);
    });

    it('highlights nothing when there is no earlier jam to learn from', () => {
      const state = build([jam(1, { team1LineId: 10 })], { lines1: [line(10, 1, 'A'), line(11, 1, 'B')] });
      expect(state.data.lineHighlights).toEqual([[undefined], [undefined]]);
      expect(state.data.skaterHighlights[0]).toEqual([[undefined], [undefined], [undefined], [undefined], [undefined]]);
      expect(state.data.skaterHighlights[1]).toEqual([[undefined], [undefined], [undefined], [undefined], [undefined]]);
    });

    it('highlights the line that is next in an A, B rotation', () => {
      const lineA = line(10, 1, 'A');
      const lineB = line(11, 1, 'B');
      const state = build(
        [
          jam(1, { team1LineId: 10 }),
          jam(2, { team1LineId: 11 }),
          jam(3, { team1LineId: 10 }),
        ],
        { lines1: [lineA, lineB] },
      );
      // the prediction looks at the jams before the last one: [A, B]; only A last played 2 jams
      // ago (B played 1 jam ago and rests too little), so A is guessed
      expect(state.data.lineHighlights[0]).toEqual([lineA]);
      // team 2 has no lines at all
      expect(state.data.lineHighlights[1]).toEqual([undefined]);
    });

    it('highlights the jammer who is next in the jammer rotation', () => {
      const j1 = skater(1, 1, 'J1', { isJammer: true });
      const j2 = skater(2, 1, 'J2', { isJammer: true });
      const state = build(
        [1, 2, 1, 2, 1].map((id, i) => jam(i + 1, { team1JammerId: id })),
        { skaters1: [j1, j2] },
      );
      // the guess looks at the jams before the last one: jammers [1, 2, 1, 2].
      // J1: rotation 2, last used 2 jams ago (enough rest); J2 used 1 jam ago (too recent) -> J1
      expect(state.data.skaterHighlights[0][0]).toEqual([j1]);
      expect(state.data.skaterHighlights[1][0]).toEqual([undefined]);
    });

    it('guesses no jammer when each jammer jammed once', () => {
      const j1 = skater(1, 1, 'J1', { isJammer: true });
      const j2 = skater(2, 1, 'J2', { isJammer: true });
      const state = build(
        [1, 2, 1].map((id, i) => jam(i + 1, { team1JammerId: id })),
        { skaters1: [j1, j2] },
      );
      // previous jammers [1, 2]: no rotation yet and single occurrences are not predicted
      expect(state.data.skaterHighlights[0][0]).toEqual([undefined]);
    });
  });

  describe('refreshJam and deleteJam', () => {
    const base = () => build([jam(1, { team1Score: 3, team2Score: 1 }), jam(2, { team1Score: 4 })]);

    it('replaces the jam with the same game, period and number and recalculates scores', () => {
      const next = base().refreshJam(jam(2, { team1Score: 10, team2Score: 6 }));
      expect(next.data.jams).toHaveLength(2);
      // team 1: 3 + 10 = 13, team 2: 1 + 6 = 7
      expect(next.data.periodScores).toEqual([[13, 0], [7, 0]]);
      expect(next.data.game?.score1).toBe(13);
      expect(next.data.game?.score2).toBe(7);
    });

    it('appends a jam that does not exist yet and keeps the order sorted', () => {
      const next = base().refreshJam(jam(3, { team1Score: 2 }));
      expect(next.data.jams.map((j) => j.jamNumber)).toEqual([1, 2, 3]);
      expect(next.data.periodScores[0][0]).toBe(9); // 3 + 4 + 2
      expect(next.isLastJam(1, 3)).toBe(true);
    });

    it('adds a jam of the second period after the first', () => {
      const next = base().refreshJam(jam(1, { period: 2, team2Score: 8 }));
      expect(next.data.jams.map((j) => [j.period, j.jamNumber])).toEqual([[1, 1], [1, 2], [2, 1]]);
      expect(next.data.periodScores).toEqual([[7, 0], [1, 8]]);
    });

    it('does not touch the jam of another game with the same period and number', () => {
      const other: Jam = { ...jam(2, { team1Score: 50 }), gameId: 72 };
      const next = base().refreshJam(other);
      expect(next.data.jams).toHaveLength(3);
      expect(next.data.jams.filter((j) => j.gameId === 71 && j.jamNumber === 2)[0].team1Score).toBe(4);
    });

    it('does not change the state it was called on', () => {
      const state = base();
      state.refreshJam(jam(3, { team1Score: 2 }));
      expect(state.data.jams).toHaveLength(2);
      expect(state.data.periodScores[0][0]).toBe(7);
    });

    it('deleteJam removes only that period and jam number and recalculates scores', () => {
      const state = build([
        jam(1, { team1Score: 3 }),
        jam(2, { team1Score: 4 }),
        jam(2, { period: 2, team1Score: 5 }),
      ]);
      const next = state.deleteJam(1, 2);
      expect(next.data.jams.map((j) => [j.period, j.jamNumber])).toEqual([[1, 1], [2, 2]]);
      expect(next.data.periodScores[0]).toEqual([3, 5]);
      expect(next.data.game?.score1).toBe(8);
    });

    it('deleting the last jam makes the previous one the last jam', () => {
      const next = base().deleteJam(1, 2);
      expect(next.isLastJam(1, 1)).toBe(true);
      expect(next.data.periodJamData[0].map((v) => v.isExpanded)).toEqual([true]);
    });

    it('deleting the only jam leaves an empty game with zero scores', () => {
      const next = build([jam(1, { team1Score: 3 })]).deleteJam(1, 1);
      expect(next.data.jams).toEqual([]);
      expect(next.data.periodJamData).toEqual([[], []]);
      expect(next.data.game?.score1).toBe(0);
    });
  });

  describe('getJammer and heat map', () => {
    it('getJammer finds the jammer of a jam by 0-based indexes, per team', () => {
      const state = build([jam(1, { team1JammerId: 2, team2JammerId: 102 })]);
      expect(state.getJammer(0, 0, 0)?.id).toBe(2);
      expect(state.getJammer(1, 0, 0)?.id).toBe(102);
      expect(state.getJammer(0, 0, 1)).toBeUndefined();
    });

    it('the heat map is editable only when the jam has a jammer and jams can be edited', () => {
      const jams = [jam(1, { team1JammerId: 1 })];
      expect(build(jams).getHeatMapEditable(0, 0, 0)).toBe(true);
      expect(build(jams).getHeatMapEditable(0, 0, 1)).toBe(false);
      expect(build(jams, { game: game({ isFinished: true }) }).getHeatMapEditable(0, 0, 0)).toBe(false);
      expect(build(jams, { actions: [Action.READ] }).getHeatMapEditable(0, 0, 0)).toBe(false);
    });
  });

  describe('simple setters', () => {
    it('return a new state with only that value changed', () => {
      const state = build([]);
      const next = state.withQueryId(5).withSmartCompletion(true).withAutoRefresh(false).withTrackWidth(300);
      expect(next).not.toBe(state);
      expect(next.data.gameId).toBe(5);
      expect(next.data.smartCompletion).toBe(true);
      expect(next.data.autoRefresh).toBe(false);
      expect(next.data.trackWidth).toBe(300);
      expect(state.data.gameId).toBeUndefined();
      expect(state.data.autoRefresh).toBe(true);
      expect(state.data.trackWidth).toBe(512);
    });

    it('refreshGame swaps the game and keeps everything else', () => {
      const state = build([jam(1)]);
      const next = state.refreshGame(game({ id: 99, isFinished: true }));
      expect(next.data.game?.id).toBe(99);
      expect(next.canEditJams).toBe(false);
      expect(next.data.jams).toBe(state.data.jams);
    });
  });
});
