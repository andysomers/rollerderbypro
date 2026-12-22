import {PredictionTools} from './predictionTools';

describe('PredictionTools', () => {
  beforeEach(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  describe('predictNextId', () => {
    it('is undefined for an empty sequence', () => {
      expect(PredictionTools.predictNextId([], [1, 2], true, 2)).toBeUndefined();
    });

    it('is undefined when the last jam had no one assigned', () => {
      expect(PredictionTools.predictNextId([1, 2, undefined], [1, 2], true, 2)).toBeUndefined();
    });

    it('picks the one who has waited longest in a repeating rotation', () => {
      // 1 last skated 3 jams ago, 2 only 2 jams ago (both eligible, same rotation)
      expect(PredictionTools.predictNextId([1, 2, 3, 1, 2, 3, 4, 1, 2], [1, 2, 3, 4], true, 2)).toBe(3);
    });

    it('does not pick someone who skated within the last minRotation jams', () => {
      // [1,2,1,2]: 2 skated last jam (lastOccurrence 1 < 2)
      expect(PredictionTools.predictNextId([1, 2, 1, 2], [1, 2], true, 2)).toBe(1);
      // with minRotation 3 neither qualifies
      expect(PredictionTools.predictNextId([1, 2, 1, 2], [1, 2], true, 3)).toBeUndefined();
    });

    it('ignores candidates that never skated', () => {
      expect(PredictionTools.predictNextId([1, 2, 1, 2], [1, 2, 9], true, 2)).toBe(1);
      expect(PredictionTools.predictNextId([1, 1, 1], [8, 9], true, 2)).toBeUndefined();
    });

    it('falls back to a single-occurrence candidate only when allowed', () => {
      // 3 skated once, 1 and 2 are mid-rotation but too recent to repeat
      const sequence = [1, 2, 3, 1, 2];
      expect(PredictionTools.predictNextId(sequence, [1, 2, 3], true, 2)).toBe(3);
      expect(PredictionTools.predictNextId(sequence, [1, 2, 3], false, 2)).toBeUndefined();
    });

    it('follows a full rotation of four to the one who has not skated yet this round', () => {
      expect(PredictionTools.predictNextId([1, 2, 3, 4, 1, 2, 3], [1, 2, 3, 4], true, 2)).toBe(4);
    });

    it('ignores candidates who last skated too long ago (twice the roster size or more)', () => {
      const sequence = [1, 2, 2, 2, 2, 2];
      // 1 last skated 6 jams ago: not < 3 * 2
      expect(PredictionTools.predictNextId(sequence, [1, 2, 3], true, 2)).toBeUndefined();
      // with a larger roster 1 is still considered recent (6 < 4 * 2)
      expect(PredictionTools.predictNextId(sequence, [1, 2, 3, 4], true, 2)).toBe(1);
    });
  });

  describe('predictNextJam', () => {
    const skater = (id: number, isJammer: boolean) => ({id, isJammer}) as any;
    const line = (id: number) => ({id}) as any;

    it('starts at period 1, jam 1 with no predictions when there are no jams', () => {
      const result = PredictionTools.predictNextJam([], [[line(1)], [line(2)]], [[skater(1, true)], [skater(2, true)]]);
      expect(result.period).toBe(1);
      expect(result.jamNumber).toBe(1);
      expect(result.team1LineId).toBeUndefined();
      expect(result.team2JammerId).toBeUndefined();
      expect(result.team1PivotId).toBeUndefined();
    });

    it('continues the period and numbering of the last jam', () => {
      const jams = [
        {period: 1, jamNumber: 20},
        {period: 2, jamNumber: 4}
      ] as any[];
      const result = PredictionTools.predictNextJam(jams, [[], []], [[], []]);
      expect(result.period).toBe(2);
      expect(result.jamNumber).toBe(5);
    });

    it("predicts per team from that team's own history", () => {
      const jams = [
        {period: 1, jamNumber: 1, team1LineId: 5, team2LineId: 7, team1JammerId: 11, team2JammerId: 21},
        {period: 1, jamNumber: 2, team1LineId: 6, team2LineId: 8, team1JammerId: 12, team2JammerId: 22},
        {period: 1, jamNumber: 3, team1LineId: 5, team2LineId: 7, team1JammerId: 11, team2JammerId: 21},
        {period: 1, jamNumber: 4, team1LineId: 6, team2LineId: 8, team1JammerId: 12, team2JammerId: 22}
      ] as any[];
      const lines = [
        [line(5), line(6)],
        [line(7), line(8)]
      ];
      const skaters = [
        [skater(11, true), skater(12, true), skater(13, false)],
        [skater(21, true), skater(22, true), skater(23, false)]
      ];

      const result = PredictionTools.predictNextJam(jams, lines, skaters);

      expect(result.jamNumber).toBe(5);
      expect(result.team1LineId).toBe(5);
      expect(result.team2LineId).toBe(7);
      expect(result.team1JammerId).toBe(11);
      expect(result.team2JammerId).toBe(21);
    });
  });

  describe('predictNextLineId / predictNextJammerId / predictNextPivotId', () => {
    it('line: undefined when the team has no lines', () => {
      expect(PredictionTools.predictNextLineId([{team1LineId: 1} as any], [[], []], 0)).toBeUndefined();
    });

    it('jammer: only skaters flagged as jammers are candidates; undefined without any', () => {
      const jams = [{team1JammerId: 1}, {team1JammerId: 2}, {team1JammerId: 1}, {team1JammerId: 2}] as any[];
      const none = [
        [
          {id: 1, isJammer: false},
          {id: 2, isJammer: false}
        ],
        []
      ] as any;
      expect(PredictionTools.predictNextJammerId(jams, none, 0)).toBeUndefined();

      const some = [
        [
          {id: 1, isJammer: true},
          {id: 2, isJammer: true},
          {id: 3, isJammer: false}
        ],
        []
      ] as any;
      expect(PredictionTools.predictNextJammerId(jams, some, 0)).toBe(1);
    });

    it('pivot: undefined without skaters, otherwise follows the pivot rotation of that team', () => {
      expect(PredictionTools.predictNextPivotId([], [[], []], 1)).toBeUndefined();
      const jams = [{team2PivotId: 5}, {team2PivotId: 6}, {team2PivotId: 5}, {team2PivotId: 6}] as any[];
      const skaters = [[], [{id: 5}, {id: 6}]] as any;
      expect(PredictionTools.predictNextPivotId(jams, skaters, 1)).toBe(5);
    });
  });
});
