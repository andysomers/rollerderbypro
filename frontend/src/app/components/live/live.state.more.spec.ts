import { LiveState } from './live.state';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';
import { Jam } from '../../models/jam';
import { TeamLine } from '../../models/team-line';
import { Game } from '../../models/game';

//
// Additional LiveState statistics: jam list with predictions (updateJamInfos), score
// prediction, combos, lap infos, skater infos, relative scores and penalty rules.
// Fixtures follow live.state.spec.ts. All expected numbers are worked out by hand in
// the comments.
//

const T1 = { id: 1, leagueId: 1, displayName: 'Team Alpha' } as Team;
const T2 = { id: 8, leagueId: 1, displayName: 'Team Bravo' } as Team;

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

function line(id: number, teamId: number, displayName: string): TeamLine {
  return { id, teamId, displayName, isActive: true };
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
    isFinished: true,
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
  team1Blocker1Id?: number;
  team1LineId?: number;
  team1Score?: number;
  team2Score?: number;
  penalties?: { skaterId: number; code: string }[];
  laps?: { skaterId: number; segment: number; lane: number }[];
}

// Scores stay undefined unless given (a jam that has no score yet).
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

function build(opts: {
  skaters1: Skater[];
  skaters2: Skater[];
  jams: Jam[];
  lines1?: TeamLine[];
  lines2?: TeamLine[];
  game?: Game;
}): LiveState {
  return LiveState.create().refresh(
    T1,
    T2,
    opts.skaters1,
    opts.skaters2,
    opts.lines1 ?? [],
    opts.lines2 ?? [],
    opts.game ?? game(),
    opts.jams,
  );
}

describe('LiveState jam list', () => {
  const jammers1 = [
    skater(6, 1, 'Jammer A', { isJammer: true }),
    skater(7, 1, 'Jammer B', { isJammer: true }),
  ];
  const jammers2 = [skater(108, 8, 'Jammer C', { isJammer: true })];

  function titles(state: LiveState, period = 0) {
    return state.data.jamInfos[period].map((i) => i.title);
  }

  describe('a finished game', () => {
    const state = build({
      skaters1: jammers1,
      skaters2: jammers2,
      game: game({ isFinished: true }),
      jams: [
        jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5, team2Score: 0, lead: 1 }),
        jam(2, { team1JammerId: 7, team2JammerId: 108, team1Score: 3, team2Score: 4 }),
        jam(1, { period: 2, team1JammerId: 6, team2JammerId: 108, team1Score: 2, team2Score: 2 }),
      ],
    });

    it('lists exactly the played jams per period with their scores and no predictions', () => {
      expect(state.data.jamInfos[0].map((i) => [i.title, i.score])).toEqual([
        ['1', '5 - 0'],
        ['2', '3 - 4'],
      ]);
      expect(state.data.jamInfos[1].map((i) => [i.title, i.score])).toEqual([['1', '2 - 2']]);
      expect(state.data.jamInfos.flat().some((i) => i.isPredictedScore || i.isPredictedJammer1)).toBe(false);
    });

    it('keeps jammer, lead and separate scores of each jam', () => {
      const first = state.data.jamInfos[0][0];
      expect(first.jammer1?.id).toBe(6);
      expect(first.jammer2?.id).toBe(108);
      expect(first.lead).toBe(1);
      expect(first.score1).toBe(5);
      expect(first.score2).toBe(0);
    });

    it('marks the separator only on the first jam of period 2', () => {
      expect(state.data.jamInfos[0].map((i) => i.showSeparator)).toEqual([false, false]);
      expect(state.data.jamInfos[1][0].showSeparator).toBe(true);
    });

    it('has no current jam', () => {
      expect(state.data.currentJamInfo).toBeUndefined();
    });

    it('shows question marks for a jam without scores', () => {
      const s = build({ skaters1: jammers1, skaters2: jammers2, jams: [jam(1, { team1JammerId: 6 })] });
      expect(s.data.jamInfos[0][0].score).toBe('? - ?');
    });
  });

  describe('a game that is still live', () => {
    it('predicts the score of the current jam as a win from the head to head average', () => {
      // jammers 6 v 108: jam 1.1 diff 5-1 = 4, jam 1.2 diff 0-0 = 0 -> total 4 over 2 jams, avg 2
      // predicted score for the current jam 1.2: team 1 = 2, team 2 = 0 -> Win
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5, team2Score: 1 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108 }),
        ],
      });
      const current = state.data.currentJamInfo!;
      expect(current.title).toBe('2 *');
      expect(current.score).toBe('Win');
      expect(current.score1).toBe(2);
      expect(current.score2).toBe(0);
      expect(current.isPredictedScore).toBe(true);
      expect(current.isPredictedJammer1).toBe(false);
      expect(current.isCurrentJammer1).toBe(true);
      expect(current).toBe(state.data.jamInfos[0][1]);
      // the finished jam before it is shown as played
      expect(state.data.jamInfos[0][0].score).toBe('5 - 1');
      expect(state.data.jamInfos[0][0].isPredictedScore).toBe(false);
    });

    it('predicts a loss when team 2 has the better head to head average', () => {
      // 6 v 108: jam 1.1 diff 1-5 = -4, jam 1.2 diff 0 -> avg round(-4/2) = -2 -> team 2 scores 2
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 1, team2Score: 5 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108, team1Score: 0, team2Score: 0 }),
        ],
      });
      const current = state.data.currentJamInfo!;
      expect([current.score1, current.score2]).toEqual([0, 2]);
      expect(current.score).toBe('Loss');
    });

    it('predicts a tie when the head to head average is zero', () => {
      // 6 v 108: jam 1.1 3-3 and the unscored current jam both count 0 -> avg 0 -> 0 - 0 guess
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 3, team2Score: 3 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108 }),
        ],
      });
      const current = state.data.currentJamInfo!;
      expect(current.isPredictedScore).toBe(true);
      expect(current.score).toBe('Tie');
    });

    it('keeps real scores of the current jam and does not predict them', () => {
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5, team2Score: 1 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108, team1Score: 1, team2Score: 0 }),
        ],
      });
      const current = state.data.currentJamInfo!;
      expect(current.score).toBe('1 - 0');
      expect(current.isPredictedScore).toBe(false);
      expect(current.title).toBe('2');
    });

    it('appends two predicted jams after the played ones, numbered on, and unknown without history', () => {
      // 1.1 and 1.2 have the same jammers, so nobody is due next (rotation too short):
      // predicted jams 3 and 4 have no jammers and the score is just "?"
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5, team2Score: 1 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108, team1Score: 0, team2Score: 0 }),
        ],
      });
      expect(titles(state)).toEqual(['1', '2 *', '3 *', '4 *']);
      const [, , third, fourth] = state.data.jamInfos[0];
      expect(third.score).toBe('?');
      expect(third.jammer1).toBeUndefined();
      expect(third.isPredictedJammer1).toBe(true);
      expect(third.isCurrentJammer1).toBe(false);
      expect(fourth.score).toBe('?');
    });

    it('predicts the jammer of a jam that has none yet from the rotation', () => {
      // team 1 jammers 6, 7, 6, 7 in jams 1-4: next in the rotation is 6 (rotation 2, last used 2 jams ago)
      // jam 1.5 has no jammer and no score yet.
      const jams = [6, 7, 6, 7].map((id, i) =>
        jam(i + 1, { team1JammerId: id, team2JammerId: 108, team1Score: 1, team2Score: 0 }),
      );
      jams.push(jam(5, { team2JammerId: undefined }));
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams,
      });
      const current = state.data.currentJamInfo!;
      expect(current.title).toBe('5 *');
      expect(current.jammer1?.id).toBe(6);
      expect(current.isPredictedJammer1).toBe(true);
      expect(current.isCurrentJammer1).toBe(false); // the jam itself has no jammer 6
      expect(current.jammer2).toBeUndefined();
      // two more predicted jams follow
      expect(titles(state).slice(-2)).toEqual(['6 *', '7 *']);
      expect(state.data.jamInfos[0]).toHaveLength(7);
    });

    it('puts a played jam of period 2 into the second list', () => {
      const state = build({
        skaters1: jammers1,
        skaters2: jammers2,
        game: game({ isFinished: false }),
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5, team2Score: 1 }),
          jam(1, { period: 2, team1JammerId: 6, team2JammerId: 108, team1Score: 2, team2Score: 1 }),
        ],
      });
      expect(titles(state, 0)).toEqual(['1']);
      expect(state.data.jamInfos[1][0].title).toBe('1');
      expect(state.data.jamInfos[1][0].showSeparator).toBe(true);
    });
  });

  it('has no jam list when there are no jams', () => {
    const state = build({ skaters1: jammers1, skaters2: jammers2, jams: [] });
    expect(state.data.jamInfos).toEqual([]);
    expect(state.data.currentJamInfo).toBeUndefined();
  });
});

describe('LiveState details of a game', () => {
  // Team 1: jammers 6 and 7, pivot 16, blocker 17. Team 2: jammer 108.
  //   jam | T1 jammer / pivot / line | T2 jammer | score T1-T2 | lead
  //   1.1 | 6 / 16 / 500 (blocker 17)| 108       | 4 - 1       | team 1
  //   1.2 | 7 / 16 / 501             | 108       | 2 - 3       | none
  // penalties 1.1: 6, 6, 17, 16, 108   penalties 1.2: 7, 16, 16
  // laps 1.1: 6, 108a, 17    laps 1.2: 7, 108b
  const lap = (skaterId: number, segment: number, lane: number) => ({ skaterId, segment, lane });
  const lap6 = lap(6, 0, 1);
  const lap17 = lap(17, 1, 1);
  const lap108a = lap(108, 2, 2);
  const lap7 = lap(7, 3, 1);
  const lap108b = lap(108, 4, 2);

  function detailed() {
    return build({
      skaters1: [
        skater(6, 1, 'Jammer A', { derbyNumber: '06', isJammer: true }),
        skater(7, 1, 'Jammer B', { derbyNumber: '07', isJammer: true }),
        skater(16, 1, 'Pivot A', { derbyNumber: '16', isPivot: true }),
        skater(17, 1, 'Blocker A', { derbyNumber: '17' }),
      ],
      skaters2: [
        skater(108, 8, 'Jammer C', { derbyNumber: '108', isJammer: true }),
        skater(118, 8, 'Blocker C', { derbyNumber: '118' }),
      ],
      lines1: [line(500, 1, 'Line X'), line(501, 1, 'Line Y')],
      jams: [
        jam(1, {
          team1JammerId: 6,
          team1PivotId: 16,
          team1Blocker1Id: 17,
          team1LineId: 500,
          team2JammerId: 108,
          team1Score: 4,
          team2Score: 1,
          lead: 1,
          penalties: [
            { skaterId: 6, code: 'C' },
            { skaterId: 6, code: 'X' },
            { skaterId: 17, code: 'F' },
            { skaterId: 16, code: 'B' },
            { skaterId: 108, code: 'C' },
            { skaterId: 118, code: 'C' },
          ],
          laps: [lap6, lap108a, lap17],
        }),
        jam(2, {
          team1JammerId: 7,
          team1PivotId: 16,
          team1LineId: 501,
          team2JammerId: 108,
          team1Score: 2,
          team2Score: 3,
          penalties: [
            { skaterId: 7, code: 'C' },
            { skaterId: 16, code: 'B' },
            { skaterId: 16, code: 'L' },
            { skaterId: 118, code: 'F' },
          ],
          laps: [lap7, lap108b],
        }),
      ],
    });
  }

  describe('penalties', () => {
    it('counts the own penalties of the jammers of each team', () => {
      const state = detailed();
      // jammer 6: two own penalties in 1.1; jammer 7: one in 1.2; jammer 108: one in 1.1
      expect(state.data.jammerInfos[0].map((i) => [i.id, i.penalties])).toEqual([[6, 2], [7, 1]]);
      expect(state.data.jammerInfos[1].map((i) => [i.id, i.penalties])).toEqual([[108, 1]]);
    });

    it('excludes jammers and the other team from the penalties of a line', () => {
      // Line 500 (jam 1.1): non-jammers 17 and 16 = 2; jammer 6 (x2), team 2 jammer 108 and team 2 non-jammer 118 do not count.
      // Line 501 (jam 1.2): 16 twice = 2; jammer 7 does not count.
      const state = detailed();
      expect(state.data.lineInfos[0].map((i) => [i.id, i.penalties])).toEqual([[500, 2], [501, 2]]);
    });

    it('excludes jammers and the other team from the penalties of a pivot', () => {
      // Pivot 16 played 1.1 and 1.2: 17 + 16 in 1.1 (2) and 16 + 16 in 1.2 (2) = 4
      const state = detailed();
      expect(state.data.pivotInfos[0].map((i) => [i.id, i.penalties])).toEqual([[16, 4]]);
    });
  });

  describe('skater infos (all positions)', () => {
    it('lists every skater who played with jams, leads, score, opponent score and average', () => {
      // skater: [jams, leads, score, scoreMin, scoreAvg]
      // 06 jammer: 1.1 -> 1, lead 1, 4, 1, round(3) = 3
      // 07 jammer: 1.2 -> 1, 0, 2, 3, round(-1) = -1
      // 16 pivot: 1.1+1.2 -> 2, 1, 6, 4, round(2/2) = 1
      // 17 blocker: 1.1 -> 1, 1, 4, 1, 3
      const infos = detailed().data.skaterInfos[0];
      expect(infos.map((i) => [i.id, i.jamsPlayed, i.leads, i.score, i.scoreMin, i.scoreAvg])).toEqual([
        [6, 1, 1, 4, 1, 3],
        [7, 1, 0, 2, 3, -1],
        [16, 2, 1, 6, 4, 1],
        [17, 1, 1, 4, 1, 3],
      ]);
    });

    it('computes team 2 from its own point of view', () => {
      // 108 plays both jams: score 1 + 3 = 4, opponents 4 + 2 = 6, no lead for team 2, avg round(-1) = -1
      const infos = detailed().data.skaterInfos[1];
      expect(infos.map((i) => [i.id, i.jamsPlayed, i.leads, i.score, i.scoreMin, i.scoreAvg])).toEqual([
        [108, 2, 0, 4, 6, -1],
      ]);
    });

    it('counts the non-jammer penalties of the team in every jam the skater played', () => {
      // 1.1 non-jammer penalties of team 1: 17 + 16 = 2 (jammer 6's two are not counted); 1.2: 16 x2 = 2
      // skater 6 (1.1): 2, skater 7 (1.2): 2, skater 16 (both): 4, skater 17 (1.1): 2
      const state = detailed();
      expect(state.data.skaterInfos[0].map((i) => [i.id, i.penalties])).toEqual([[6, 2], [7, 2], [16, 4], [17, 2]]);
      // team 2: blocker 118 is penalised once in each jam; jammer 108 plays both jams
      expect(state.data.skaterInfos[1].map((i) => [i.id, i.penalties])).toEqual([[108, 2]]);
    });

    it('gives two skaters of one jam the same count and ignores the jammer', () => {
      const state = build({
        skaters1: [
          skater(6, 1, 'Jammer', { derbyNumber: '06', isJammer: true }),
          skater(17, 1, 'Blocker A', { derbyNumber: '17' }),
          skater(18, 1, 'Blocker B', { derbyNumber: '18' }),
        ],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team1Blocker1Id: 17,
            team1PivotId: 18,
            team2JammerId: 108,
            penalties: [
              { skaterId: 18, code: 'C' },
              { skaterId: 18, code: 'X' },
              { skaterId: 6, code: 'F' },
            ],
          }),
        ],
      });
      const byId = Object.fromEntries(state.data.skaterInfos[0].map((i) => [i.id, i.penalties]));
      expect(byId[17]).toBe(2);
      expect(byId[18]).toBe(2);
      expect(byId[6]).toBe(2);
    });


    it('does not show skaters who did not play', () => {
      const state = build({
        skaters1: [skater(1, 1, 'Bench')],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [jam(1, { team2JammerId: 108, team2Score: 1 })],
      });
      expect(state.data.skaterInfos[0]).toEqual([]);
    });
  });

  describe('relative scores', () => {
    it('scales jammer bars against the largest score or opponent score of all jammers', () => {
      // largest value: jammer 108 scoreMin 6 (opponents scored 4 + 2)
      const [team1, team2] = detailed().data.jammerInfos;
      expect(team1[0].scoreRel).toBeCloseTo(4 / 6); // jammer 6: 4
      expect(team1[0].scoreMinRel).toBeCloseTo(1 / 6);
      expect(team1[1].scoreRel).toBeCloseTo(2 / 6); // jammer 7: 2, opponents 3
      expect(team1[1].scoreMinRel).toBeCloseTo(3 / 6);
      expect(team2[0].scoreRel).toBeCloseTo(4 / 6);
      expect(team2[0].scoreMinRel).toBe(1);
    });

    it('scales line bars against the largest line score or opponent score', () => {
      // lines: 500 score 4 / opp 1, 501 score 2 / opp 3 -> max 4
      const [lines] = detailed().data.lineInfos;
      expect(lines.map((l) => [l.id, l.scoreRel, l.scoreMinRel])).toEqual([
        [500, 1, 0.25],
        [501, 0.5, 0.75],
      ]);
    });

    it('scales skater bars against the largest value, and never divides by less than 1', () => {
      // largest over both teams: 108 opponents = 6
      const [team1] = detailed().data.skaterInfos;
      expect(team1[2].scoreRel).toBe(1); // skater 16: score 6
      expect(team1[2].scoreMinRel).toBeCloseTo(4 / 6);

      const zero = build({
        skaters1: [skater(6, 1, 'A', { isJammer: true })],
        skaters2: [skater(108, 8, 'B', { isJammer: true })],
        jams: [jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 0, team2Score: 0 })],
      });
      expect(zero.data.jammerInfos[0][0].scoreRel).toBe(0);
      expect(zero.data.jammerInfos[0][0].scoreMinRel).toBe(0);
    });
  });

  describe('combos of jammer and line', () => {
    it('has one entry for each jammer and line, jammer first', () => {
      // (jammer, line): jams, leads, penalties of that jammer, score, scoreMin, avg
      // (6, 500): 1.1 -> 1, 1, 2, 4, 1, 3
      // (6, 501): never together -> zeros
      // (7, 500): never together -> zeros
      // (7, 501): 1.2 -> 1, 0, 1, 2, 3, -1
      const combos = detailed().data.comboInfos[0];
      expect(
        combos.map((c) => [c.jammer.id, c.line?.id, c.jamsPlayed, c.leads, c.penalties, c.score, c.scoreMin, c.scoreAvg]),
      ).toEqual([
        [6, 500, 1, 1, 2, 4, 1, 3],
        [6, 501, 0, 0, 0, 0, 0, 0],
        [7, 500, 0, 0, 0, 0, 0, 0],
        [7, 501, 1, 0, 1, 2, 3, -1],
      ]);
    });

    it('scales combo bars against the largest score (4 here)', () => {
      const combos = detailed().data.comboInfos[0];
      expect([combos[0].scoreRel, combos[0].scoreMinRel]).toEqual([1, 0.25]);
      expect([combos[3].scoreRel, combos[3].scoreMinRel]).toEqual([0.5, 0.75]);
    });

    it('has no combos for a team without lines', () => {
      expect(detailed().data.comboInfos[1]).toEqual([]);
    });
  });

  describe('lap infos', () => {
    it('collects the laps of a team from its own skaters only', () => {
      const state = detailed();
      expect(state.data.teamLapInfos[0]).toEqual([lap6, lap17, lap7]);
      expect(state.data.teamLapInfos[1]).toEqual([lap108a, lap108b]);
    });

    it('collects the laps of each jammer who jammed, in jammer order', () => {
      const state = detailed();
      expect(state.data.jammerLapInfos[0]).toEqual([[lap6], [lap7]]);
      expect(state.data.jammerLapInfos[1]).toEqual([[lap108a, lap108b]]);
    });

    it('collects, per line, the laps of the opposing jammer while the line was on the track', () => {
      // line 500 played jam 1.1, where jammer 108 skated lap 108a; line 501 played 1.2 (108b)
      const state = detailed();
      expect(state.data.lineLapInfos[0]).toEqual([[lap108a], [lap108b]]);
      expect(state.data.lineLapInfos[1]).toEqual([]);
    });

    it('collects, per pivot, the laps of the opposing jammer in the pivot jams', () => {
      // pivot 16 played both jams: opposing jammer 108 laps from both
      const state = detailed();
      expect(state.data.pivotLapInfos[0]).toEqual([[lap108a, lap108b]]);
      expect(state.data.pivotLapInfos[1]).toEqual([]);
    });
  });
});
