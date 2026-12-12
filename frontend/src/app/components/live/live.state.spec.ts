import { ColorTools } from '../../tools/color.tools';
import { LiveState } from './live.state';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';
import { Jam } from '../../models/jam';
import { TeamLine } from '../../models/team-line';
import { Game } from '../../models/game';

//
// Test fixtures
//
// These tests exercise the pure stats calculations performed by LiveState.refresh().
// LiveState has no Angular dependencies, so it can be tested as a plain class.
//

function team(id: number, displayName: string): Team {
  return { id, leagueId: 1, displayName };
}

function skater(
  id: number,
  teamId: number,
  derbyName: string,
  opts: Partial<Skater> = {},
): Skater {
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
  team2PivotId?: number;
  team1Blocker1Id?: number;
  team1LineId?: number;
  team2LineId?: number;
  team1Score?: number;
  team2Score?: number;
  penalties?: {
    skaterId: number;
    code?: string;
  }[];
}

function jam(jamNumber: number, opts: JamOpts = {}): Jam {
  const extraData = JSON.stringify({
    penalties: opts.penalties || [],
    laps: [],
  });
  return {
    gameId: 71,
    jamNumber,
    period: opts.period ?? 1,
    lead: opts.lead,
    team1JammerId: opts.team1JammerId,
    team2JammerId: opts.team2JammerId,
    team1PivotId: opts.team1PivotId,
    team2PivotId: opts.team2PivotId,
    team1Blocker1Id: opts.team1Blocker1Id,
    team1LineId: opts.team1LineId,
    team2LineId: opts.team2LineId,
    team1Score: opts.team1Score ?? 0,
    team2Score: opts.team2Score ?? 0,
    extraData,
  };
}

function buildState(opts: {
  skaters1: Skater[];
  skaters2: Skater[];
  jams: Jam[];
  lines1?: TeamLine[];
  lines2?: TeamLine[];
  game?: Game;
}): LiveState {
  const t1 = team(1, 'Team Alpha');
  const t2 = team(8, 'Team Bravo');
  return LiveState.create().refresh(
    t1,
    t2,
    opts.skaters1,
    opts.skaters2,
    opts.lines1 || [],
    opts.lines2 || [],
    opts.game || game(),
    opts.jams,
  );
}

describe('LiveState stats calculations', () => {
  describe('colors', () => {
    const COLORS = ['#000000', '#36454f', '#ff77cc', '#ffa500'].map((hex) => ({
      code: hex,
      name: hex,
      hex: hex,
    }));
    const opts = {
      skaters1: [
        skater(6, 1, 'Jammer A', { isJammer: true }),
        skater(7, 1, 'Jammer B', { isJammer: true }),
      ],
      skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
      jams: [
        jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 5 }),
        jam(2, { team1JammerId: 7, team2JammerId: 108, team1Score: 3 }),
      ],
      game: game({ teamColorHex1: '#ff77cc', teamColorHex2: '#36454f' }),
    };

    it('keeps the teams and all chart bars readable', () => {
      const state = buildState(opts)
        .withColors(COLORS)
        .refresh(
          team(1, 'Team Alpha'),
          team(8, 'Team Bravo'),
          opts.skaters1,
          opts.skaters2,
          [],
          [],
          opts.game,
          opts.jams,
        );
      expect(state.data.backgroundColors[0]).toBe('#ff77cc');
      const bars = state.data.jammerDeltaCharts[0].datasets.filter(
        (dataset) => dataset.type === 'bar',
      );
      expect(bars.length).toBe(2);
      for (const color of [
        state.data.backgroundColors[1],
        ...bars.map((bar) => bar.color!),
      ]) {
        expect(
          ColorTools.contrast(color, '#1f252a'),
          color,
        ).toBeGreaterThanOrEqual(3);
      }
      expect(bars[0].color).not.toBe(bars[1].color);
      expect(bars.map((bar) => bar.color)).not.toContain('#ff77cc');
    });

    it('still draws the charts without the list of colors', () => {
      const bars = buildState(opts).data.jammerDeltaCharts[0].datasets.filter(
        (dataset) => dataset.type === 'bar',
      );
      expect(bars.map((bar) => bar.color)).toEqual(['#ff77cc', '#ff77cc']);
    });
  });

  describe('score aggregation', () => {
    it('sums period and total scores per team', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, {
            period: 1,
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 5,
            team2Score: 0,
          }),
          jam(2, {
            period: 1,
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 3,
            team2Score: 4,
          }),
          jam(1, {
            period: 2,
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 2,
            team2Score: 7,
          }),
        ],
      });
      expect(state.data.periodScores[0]).toEqual([8, 2]); // team1: P1=8, P2=2
      expect(state.data.periodScores[1]).toEqual([4, 7]); // team2: P1=4, P2=7
      expect(state.data.totalScores).toEqual([10, 11]);
    });

    it('builds a cumulative score evolution', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 5,
            team2Score: 0,
          }),
          jam(2, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 3,
            team2Score: 4,
          }),
        ],
      });
      expect(state.data.scoreEvolution?.datasets[0].data).toEqual([5, 8]);
      expect(state.data.scoreEvolution?.datasets[1].data).toEqual([0, 4]);
    });

    it('builds team delta lines and jammer delta bars with jammer number labels', () => {
      const state = buildState({
        skaters1: [
          skater(6, 1, 'Jammer A', { derbyNumber: '06', isJammer: true }),
          skater(7, 1, 'Jammer B', { derbyNumber: '07', isJammer: true }),
        ],
        skaters2: [
          skater(108, 8, 'Jammer C', { derbyNumber: '108', isJammer: true }),
          skater(109, 8, 'Jammer D', { derbyNumber: '109', isJammer: true }),
        ],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 5,
            team2Score: 0,
          }),
          jam(2, {
            team1JammerId: 7,
            team2JammerId: 109,
            team1Score: 3,
            team2Score: 4,
          }),
          jam(3, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 2,
            team2Score: 6,
          }),
        ],
      });

      const team1Chart = state.data.jammerDeltaCharts[0];
      expect(team1Chart.labels).toEqual(['1.1', '1.2', '1.3']);
      expect(team1Chart.datasets[0].label).toBe('Team Alpha');
      expect(team1Chart.datasets[0].type).toBe('line');
      expect(team1Chart.datasets[0].data).toEqual([5, 2, 0]);
      expect(
        team1Chart.datasets.find((dataset) => dataset.label === '06')?.type,
      ).toBe('bar');
      expect(
        team1Chart.datasets.find((dataset) => dataset.label === '06')?.data,
      ).toEqual([5, null, -4]);
      expect(
        team1Chart.datasets.find((dataset) => dataset.label === '07')?.data,
      ).toEqual([null, -1, null]);

      const team2Chart = state.data.jammerDeltaCharts[1];
      expect(team2Chart.datasets[0].label).toBe('Team Bravo');
      expect(team2Chart.datasets[0].type).toBe('line');
      expect(team2Chart.datasets[0].data).toEqual([-5, -2, 0]);
      expect(
        team2Chart.datasets.find((dataset) => dataset.label === '108')?.type,
      ).toBe('bar');
      expect(
        team2Chart.datasets.find((dataset) => dataset.label === '108')?.data,
      ).toEqual([-5, null, 4]);
      expect(
        team2Chart.datasets.find((dataset) => dataset.label === '109')?.data,
      ).toEqual([null, 1, null]);
    });

    it('builds optional line and pivot delta bars from played lines and pivots', () => {
      const state = buildState({
        skaters1: [
          skater(6, 1, 'Jammer A', { derbyNumber: '06', isJammer: true }),
          skater(16, 1, 'Pivot A', { derbyNumber: '16', isPivot: true }),
          skater(17, 1, 'Pivot B', { derbyNumber: '17', isPivot: true }),
        ],
        skaters2: [
          skater(108, 8, 'Jammer C', { derbyNumber: '108', isJammer: true }),
          skater(118, 8, 'Pivot C', { derbyNumber: '118', isPivot: true }),
        ],
        lines1: [
          { id: 500, teamId: 1, displayName: 'Line X', isActive: true },
          { id: 501, teamId: 1, displayName: 'Line Y', isActive: true },
        ],
        lines2: [{ id: 800, teamId: 8, displayName: 'Line Z', isActive: true }],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1PivotId: 16,
            team2PivotId: 118,
            team1LineId: 500,
            team2LineId: 800,
            team1Score: 5,
            team2Score: 0,
          }),
          jam(2, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1PivotId: 17,
            team2PivotId: 118,
            team1LineId: 501,
            team2LineId: 800,
            team1Score: 2,
            team2Score: 4,
          }),
        ],
      });

      const team1LineChart = state.data.lineDeltaCharts[0];
      expect(team1LineChart.datasets[0].type).toBe('line');
      expect(
        team1LineChart.datasets.find((dataset) => dataset.label === 'Line X')
          ?.type,
      ).toBe('bar');
      expect(
        team1LineChart.datasets.find((dataset) => dataset.label === 'Line X')
          ?.data,
      ).toEqual([5, null]);
      expect(
        team1LineChart.datasets.find((dataset) => dataset.label === 'Line Y')
          ?.data,
      ).toEqual([null, -2]);

      const team2LineChart = state.data.lineDeltaCharts[1];
      expect(
        team2LineChart.datasets.find((dataset) => dataset.label === 'Line Z')
          ?.data,
      ).toEqual([-5, 2]);

      const team1PivotChart = state.data.pivotDeltaCharts[0];
      expect(
        team1PivotChart.datasets.find((dataset) => dataset.label === '16')
          ?.data,
      ).toEqual([5, null]);
      expect(
        team1PivotChart.datasets.find((dataset) => dataset.label === '17')
          ?.data,
      ).toEqual([null, -2]);

      const team2PivotChart = state.data.pivotDeltaCharts[1];
      expect(
        team2PivotChart.datasets.find((dataset) => dataset.label === '118')
          ?.data,
      ).toEqual([-5, 2]);
    });
  });

  describe('jammer infos', () => {
    it('computes jamsPlayed, leads, score, scoreMin and scoreAvg', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 5,
            team2Score: 0,
            lead: 1,
          }),
          jam(2, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 3,
            team2Score: 4,
          }),
        ],
      });
      const a = state.data.jammerInfos[0].find((i) => i.id === 6)!;
      expect(a.displayName).toBe('Jammer A');
      expect(a.jamsPlayed).toBe(2);
      expect(a.leads).toBe(1);
      expect(a.score).toBe(8); // 5 + 3
      expect(a.scoreMin).toBe(4); // 0 + 4 (opponent points while she jammed)
      expect(a.scoreAvg).toBe(2); // round((8 - 4) / 2)

      const c = state.data.jammerInfos[1].find((i) => i.id === 108)!;
      expect(c.scoreAvg).toBe(-2); // round((4 - 8) / 2)
    });

    // Regression: a jammer who actually jammed must
    // appear in the Jammers card, even with low participation. The original code
    // dropped any jammer below 5% of total jams (2 / 46 = 4.3% -> hidden).
    it('includes a low-participation jammer who jammed at least one jam', () => {
      const jams: Jam[] = [];
      for (let n = 1; n <= 46; n++) {
        // Jammer Three (id 3) jams jam 3 and 9; jammer A (id 6) jams the rest.
        const team1JammerId = n === 3 || n === 9 ? 3 : 6;
        jams.push(
          jam(n, {
            team1JammerId,
            team2JammerId: 108,
            team1Score: 0,
            team2Score: 1,
          }),
        );
      }
      const state = buildState({
        skaters1: [
          skater(6, 1, 'Jammer A', { isJammer: true }),
          skater(3, 1, 'Jammer Three', { isJammer: true }),
        ],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams,
      });
      const partTimer = state.data.jammerInfos[0].find((i) => i.id === 3);
      expect(state.data.jammerInfos[0].map((i) => i.id)).toEqual([3, 6]); // sorted by derby number
      expect(partTimer?.jamsPlayed).toBe(2);
    });

    it('excludes skaters who never jammed', () => {
      const state = buildState({
        skaters1: [
          skater(6, 1, 'Jammer A', { isJammer: true }),
          skater(99, 1, 'Pure Blocker'),
        ],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Blocker1Id: 99 }),
        ],
      });
      expect(state.data.jammerInfos[0].map((i) => i.id)).toEqual([6]);
    });

    // Penalties on the Jammers card must count only penalties taken while jamming,
    // not penalties taken in jams where the skater blocked or pivoted.
    it('counts only penalties taken while jamming', () => {
      const state = buildState({
        skaters1: [
          skater(10, 1, 'Dual Role', { isJammer: true }),
          skater(20, 1, 'Jammer B', { isJammer: true }),
        ],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          // jam 1: skater 10 jams and takes a penalty -> counts
          jam(1, {
            team1JammerId: 10,
            team2JammerId: 108,
            penalties: [{ skaterId: 10 }],
          }),
          // jam 2: skater 10 blocks (someone else jams) and takes a penalty -> must NOT count
          jam(2, {
            team1JammerId: 20,
            team2JammerId: 108,
            team1Blocker1Id: 10,
            penalties: [{ skaterId: 10 }],
          }),
        ],
      });
      const dual = state.data.jammerInfos[0].find((i) => i.id === 10)!;
      expect(dual.penalties).toBe(1);
    });
  });

  describe('jammer visibility rule', () => {
    // Rule: show on the Jammers card if isJammer (any participation), or - since the
    // flag is unreliable - if a non-jammer jammed more than one jam. A non-jammer who
    // jammed a single jam (e.g. a pivot/blocker starting one jam as jammer) is hidden.
    function ruleState() {
      return buildState({
        skaters1: [
          skater(6, 1, 'Flagged Heavy', { isJammer: true }),
          skater(52, 1, 'Flagged OneJam', { isJammer: true }),
          skater(50, 1, 'Unflagged OneJam', { isJammer: false }),
          skater(51, 1, 'Unflagged TwoJam', { isJammer: false }),
        ],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108 }),
          jam(2, { team1JammerId: 52, team2JammerId: 108 }), // flagged, 1 jam
          jam(3, { team1JammerId: 50, team2JammerId: 108 }), // unflagged, 1 jam
          jam(4, { team1JammerId: 51, team2JammerId: 108 }), // unflagged, jam 1 of 2
          jam(5, { team1JammerId: 51, team2JammerId: 108 }), // unflagged, jam 2 of 2
        ],
      });
    }

    it('shows a flagged jammer even with a single jam', () => {
      expect(ruleState().data.jammerInfos[0].map((i) => i.id)).toContain(52);
      expect(
        ruleState().data.jammerInfos[0].find((i) => i.id === 52)?.jamsPlayed,
      ).toBe(1);
    });

    it('hides a non-jammer who jammed only one jam', () => {
      // Exactly the flagged jammers and the non-jammer who jammed twice (sorted
      // by derby number); 50 is hidden.
      expect(ruleState().data.jammerInfos[0].map((i) => i.id)).toEqual([
        51, 52, 6,
      ]);
    });

    it('shows a non-jammer who jammed more than one jam', () => {
      const info = ruleState().data.jammerInfos[0].find((i) => i.id === 51);
      expect(info?.displayName).toBe('Unflagged TwoJam');
      expect(info?.jamsPlayed).toBe(2);
    });
  });

  describe('jammer vs jammer', () => {
    it('computes head-to-head score differential', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 5,
            team2Score: 0,
          }),
          jam(2, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1Score: 3,
            team2Score: 4,
          }),
        ],
      });
      const cell = state.data.jammerVsJammerInfos[0][0];
      expect(cell.jamsPlayed).toBe(2);
      expect(cell.score).toBe(4); // (5-0) + (3-4)
      expect(cell.scoreAvg).toBe(2); // round(4 / 2)
    });
  });

  describe('line infos', () => {
    it('includes a line that played at least one jam', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        lines1: [{ id: 500, teamId: 1, displayName: 'Line X', isActive: true }],
        jams: [
          jam(1, {
            team1JammerId: 6,
            team2JammerId: 108,
            team1LineId: 500,
            team1Score: 4,
            team2Score: 1,
          }),
        ],
      });
      const line = state.data.lineInfos[0].find((i) => i.id === 500)!;
      expect(state.data.lineInfos[0].map((i) => i.id)).toEqual([500]);
      expect(line.displayName).toBe('Line X');
      expect(line.jamsPlayed).toBe(1);
      expect(line.score).toBe(4);
      expect(line.scoreMin).toBe(1);
    });
  });

  describe('hand-worked game', () => {
    // Team 1 (Alpha, index 0): jammers 6 and 7, pivots 16 and 17, lines 500 and 501.
    // Team 2 (Bravo, index 1): jammers 108 and 109, pivots 118 and 119, lines 800 and 801.
    //
    //   jam | T1 jammer/pivot/line | T2 jammer/pivot/line | score T1-T2 | lead
    //   1.1 |  6 / 16 / 500        | 108 / 118 / 800      |  5 - 0      | team 1
    //   1.2 |  6 / 17 / 501        | 109 / 118 / 800      |  3 - 4      | team 2
    //   1.3 |  7 / 16 / 500        | 108 / 119 / 801      |  2 - 5      | none
    function worked() {
      return buildState({
        skaters1: [
          skater(6, 1, 'Jammer A', { derbyNumber: '06', isJammer: true }),
          skater(7, 1, 'Jammer B', { derbyNumber: '07', isJammer: true }),
          skater(16, 1, 'Pivot A', { derbyNumber: '16', isPivot: true }),
          skater(17, 1, 'Pivot B', { derbyNumber: '17', isPivot: true }),
        ],
        skaters2: [
          skater(108, 8, 'Jammer C', { derbyNumber: '108', isJammer: true }),
          skater(109, 8, 'Jammer D', { derbyNumber: '109', isJammer: true }),
          skater(118, 8, 'Pivot C', { derbyNumber: '118', isPivot: true }),
          skater(119, 8, 'Pivot D', { derbyNumber: '119', isPivot: true }),
        ],
        lines1: [
          { id: 500, teamId: 1, displayName: 'Line X', isActive: true },
          { id: 501, teamId: 1, displayName: 'Line Y', isActive: true },
        ],
        lines2: [
          { id: 800, teamId: 8, displayName: 'Line V', isActive: true },
          { id: 801, teamId: 8, displayName: 'Line W', isActive: true },
        ],
        jams: [
          jam(1, {
            team1JammerId: 6, team2JammerId: 108,
            team1PivotId: 16, team2PivotId: 118,
            team1LineId: 500, team2LineId: 800,
            team1Score: 5, team2Score: 0, lead: 1,
          }),
          jam(2, {
            team1JammerId: 6, team2JammerId: 109,
            team1PivotId: 17, team2PivotId: 118,
            team1LineId: 501, team2LineId: 800,
            team1Score: 3, team2Score: 4, lead: 2,
          }),
          jam(3, {
            team1JammerId: 7, team2JammerId: 108,
            team1PivotId: 16, team2PivotId: 119,
            team1LineId: 500, team2LineId: 801,
            team1Score: 2, team2Score: 5,
          }),
        ],
      });
    }

    function summary(infos: { id: number; jamsPlayed: number; leads: number; score: number; scoreMin: number; scoreAvg: number }[]) {
      return infos.map((i) => [i.id, i.jamsPlayed, i.leads, i.score, i.scoreMin, i.scoreAvg]);
    }

    it('computes the jammer infos', () => {
      // [id, jams, leads, score, scoreMin (points of the other team), scoreAvg]
      // 6:   jams 1.1 + 1.2 -> score 5+3=8, opponents 0+4=4, avg round((8-4)/2)=2, lead in 1.1
      // 7:   jam 1.3        -> score 2, opponents 5, avg round(-3)=-3
      // 108: jams 1.1 + 1.3 -> score 0+5=5, opponents 5+2=7, avg round(-2/2)=-1, no lead
      // 109: jam 1.2        -> score 4, opponents 3, avg 1, lead in 1.2
      const state = worked();
      expect(summary(state.data.jammerInfos[0])).toEqual([
        [6, 2, 1, 8, 4, 2],
        [7, 1, 0, 2, 5, -3],
      ]);
      expect(summary(state.data.jammerInfos[1])).toEqual([
        [108, 2, 0, 5, 7, -1],
        [109, 1, 1, 4, 3, 1],
      ]);
    });

    it('computes the pivot infos', () => {
      // 16:  jams 1.1 + 1.3 -> score 5+2=7, opponents 0+5=5, avg round(2/2)=1, lead in 1.1
      // 17:  jam 1.2        -> score 3, opponents 4, avg -1
      // 118: jams 1.1 + 1.2 -> score 0+4=4, opponents 5+3=8, avg round(-4/2)=-2, lead in 1.2
      // 119: jam 1.3        -> score 5, opponents 2, avg 3
      const state = worked();
      expect(summary(state.data.pivotInfos[0])).toEqual([
        [16, 2, 1, 7, 5, 1],
        [17, 1, 0, 3, 4, -1],
      ]);
      expect(summary(state.data.pivotInfos[1])).toEqual([
        [118, 2, 1, 4, 8, -2],
        [119, 1, 0, 5, 2, 3],
      ]);
      expect(state.data.pivotInfos[0].map((i) => i.displayName)).toEqual([
        'Pivot A',
        'Pivot B',
      ]);
    });

    it('computes the line infos', () => {
      // Lines play the same jams as their pivots here, so the numbers match the pivots.
      const state = worked();
      expect(summary(state.data.lineInfos[0])).toEqual([
        [500, 2, 1, 7, 5, 1],
        [501, 1, 0, 3, 4, -1],
      ]);
      expect(summary(state.data.lineInfos[1])).toEqual([
        [800, 2, 1, 4, 8, -2],
        [801, 1, 0, 5, 2, 3],
      ]);
    });

    it('scales the bars of a card against its largest score', () => {
      // The largest score or opponent score on the pivot card is 8 (pivot 118).
      const pivot16 = worked().data.pivotInfos[0][0];
      expect(pivot16.scoreRel).toBe(7 / 8);
      expect(pivot16.scoreMinRel).toBe(5 / 8);
    });

    it('computes the jammer against jammer matrix per pair', () => {
      // rows: 6, 7 (team 1); columns: 108, 109 (team 2); cell = [jams, score, avg]
      // 6-108: 1.1 -> 5-0=5      6-109: 1.2 -> 3-4=-1
      // 7-108: 1.3 -> 2-5=-3     7-109: never met
      const matrix = worked().data.jammerVsJammerInfos;
      expect(
        matrix.map((row) => row.map((c) => [c.jamsPlayed, c.score, c.scoreAvg])),
      ).toEqual([
        [[1, 5, 5], [1, -1, -1]],
        [[1, -3, -3], [0, 0, 0]],
      ]);
    });

    it('computes the jammer against line matrix from both sides', () => {
      // Team 1 jammers (6, 7) against team 2 lines (800, 801):
      //   6-800: 1.1 (5-0=5) + 1.2 (3-4=-1) = 4 over 2 jams -> avg 2;  6-801: never
      //   7-800: never;                                   7-801: 1.3 (2-5=-3)
      // Team 2 jammers (108, 109) against team 1 lines (500, 501):
      //   108-500: 1.1 (0-5=-5) + 1.3 (5-2=3) = -2 over 2 jams -> avg -1;  108-501: never
      //   109-500: never;                                 109-501: 1.2 (4-3=1)
      const cells = (m: { jamsPlayed: number; score: number; scoreAvg: number }[][]) =>
        m.map((row) => row.map((c) => [c.jamsPlayed, c.score, c.scoreAvg]));
      const data = worked().data;
      expect(cells(data.jammerVsLineInfos[0])).toEqual([
        [[2, 4, 2], [0, 0, 0]],
        [[0, 0, 0], [1, -3, -3]],
      ]);
      expect(cells(data.jammerVsLineInfos[1])).toEqual([
        [[2, -2, -1], [0, 0, 0]],
        [[0, 0, 0], [1, 1, 1]],
      ]);
    });

    it('computes the jammer against pivot matrix from both sides', () => {
      // Team 1 jammers (6, 7) against team 2 pivots (118, 119):
      //   6-118: 1.1 (5) + 1.2 (-1) = 4 over 2 jams -> avg 2;  6-119: never
      //   7-118: never;                                  7-119: 1.3 (-3)
      // Team 2 jammers (108, 109) against team 1 pivots (16, 17):
      //   108-16: 1.1 (-5) + 1.3 (3) = -2 over 2 jams -> avg -1;  108-17: never
      //   109-16: never;                                  109-17: 1.2 (1)
      const cells = (m: { jamsPlayed: number; score: number; scoreAvg: number }[][]) =>
        m.map((row) => row.map((c) => [c.jamsPlayed, c.score, c.scoreAvg]));
      const data = worked().data;
      expect(cells(data.jammerVsPivotInfos[0])).toEqual([
        [[2, 4, 2], [0, 0, 0]],
        [[0, 0, 0], [1, -3, -3]],
      ]);
      expect(cells(data.jammerVsPivotInfos[1])).toEqual([
        [[2, -2, -1], [0, 0, 0]],
        [[0, 0, 0], [1, 1, 1]],
      ]);
    });
  });

  describe('rounding of the average score', () => {
    // Math.round rounds halves up, so -2.5 becomes -2 while +2.5 becomes 3.
    it('rounds a half point up for both teams', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [
          jam(1, { team1JammerId: 6, team2JammerId: 108, team1Score: 0, team2Score: 3 }),
          jam(2, { team1JammerId: 6, team2JammerId: 108, team1Score: 0, team2Score: 2 }),
        ],
      });
      // Team 1: score 0, opponents 5 -> (0-5)/2 = -2.5 -> -2
      expect(state.data.jammerInfos[0][0].scoreAvg).toBe(-2);
      // Team 2: score 5, opponents 0 -> (5-0)/2 = 2.5 -> 3
      expect(state.data.jammerInfos[1][0].scoreAvg).toBe(3);
      // The head to head cell rounds the same way: -5/2 and 5/2.
      expect(state.data.jammerVsJammerInfos[0][0].scoreAvg).toBe(-2);
    });
  });

  describe('trailing average of the team delta line', () => {
    it('averages the last three jams, rounded to one decimal', () => {
      const scores: [number, number][] = [[1, 0], [0, 0], [0, 0], [3, 0], [0, 1]];
      const state = buildState({
        skaters1: [],
        skaters2: [],
        jams: scores.map(([a, b], n) =>
          jam(n + 1, { team1Score: a, team2Score: b }),
        ),
      });
      // deltas for team 1: 1, 0, 0, 3, -1
      // windows (up to 3 jams): [1] 1 | [1,0] 0.5 | [1,0,0] 0.333 -> 0.3
      //   | [0,0,3] 1 | [0,3,-1] 0.667 -> 0.7
      expect(state.data.jammerDeltaCharts[0].datasets[0].data).toEqual([
        1, 0.5, 0.3, 1, 0.7,
      ]);
      // team 2 is the mirror image; -0.333 and -0.667 round the same way.
      expect(state.data.jammerDeltaCharts[1].datasets[0].data).toEqual([
        -1, -0.5, -0.3, -1, -0.7,
      ]);
    });
  });

  describe('a game without jams', () => {
    it('has zero scores and no cards or matrices', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        lines1: [{ id: 500, teamId: 1, displayName: 'Line X', isActive: true }],
        lines2: [{ id: 800, teamId: 8, displayName: 'Line Z', isActive: true }],
        jams: [],
      });
      expect(state.data.totalScores).toEqual([0, 0]);
      expect(state.data.periodScores).toEqual([[0, 0], [0, 0]]);
      expect(state.data.jammerInfos).toEqual([[], []]);
      expect(state.data.pivotInfos).toEqual([[], []]);
      expect(state.data.lineInfos).toEqual([[], []]);
      expect(state.data.jammerVsJammerInfos).toEqual([]);
      expect(state.data.jammerVsLineInfos).toEqual([[], []]);
      expect(state.data.jammerVsPivotInfos).toEqual([[], []]);
    });

    it('has no head to head matrix when only one team named a jammer', () => {
      const state = buildState({
        skaters1: [skater(6, 1, 'Jammer A', { isJammer: true })],
        skaters2: [skater(108, 8, 'Jammer C', { isJammer: true })],
        jams: [jam(1, { team1JammerId: 6, team1Score: 4 })],
      });
      expect(state.data.jammerInfos[0].map((i) => i.id)).toEqual([6]);
      expect(state.data.jammerInfos[1]).toEqual([]);
      expect(state.data.jammerVsJammerInfos).toEqual([]);
    });
  });
});
