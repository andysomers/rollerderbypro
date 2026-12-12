import {JamExtraData} from './jam-extra-data';

describe('JamExtraData', () => {
  describe('fromJson', () => {
    it('is empty for undefined and for an empty string', () => {
      expect(JamExtraData.fromJson(undefined)).toEqual(JamExtraData.empty());
      expect(JamExtraData.fromJson('')).toEqual(JamExtraData.empty());
    });

    it('parses a JSON string', () => {
      const data = JamExtraData.fromJson('{"penalties":[{"skaterId":1,"code":"C"}],"laps":[{"skaterId":1,"segment":2,"lane":3}]}');
      expect(data.penalties).toEqual([{skaterId: 1, code: 'C'}]);
      expect(data.laps).toEqual([{skaterId: 1, segment: 2, lane: 3}]);
    });

    it('throws on invalid JSON text', () => {
      expect(() => JamExtraData.fromJson('{not json')).toThrow(SyntaxError);
    });

    it('accepts an already parsed object', () => {
      const data = JamExtraData.fromJson({penalties: [{skaterId: 2, code: 'X'}]});
      expect(data.penalties).toEqual([{skaterId: 2, code: 'X'}]);
      expect(data.laps).toEqual([]);
    });

    it('defaults missing or null lists to empty', () => {
      const data = JamExtraData.fromJson('{"penalties":null}');
      expect(data.penalties).toEqual([]);
      expect(data.laps).toEqual([]);
    });

    it('round-trips through toJson', () => {
      const original = JamExtraData.empty().withPenaltyCount(1, 2).withLap({skaterId: 1, segment: 0, lane: 1});
      const copy = JamExtraData.fromJson(original.toJson());
      expect(copy.penalties).toEqual(original.penalties);
      expect(copy.laps).toEqual(original.laps);
    });
  });

  describe('withPenaltyCount', () => {
    const base = JamExtraData.fromJson({
      penalties: [
        {skaterId: 1, code: 'A'},
        {skaterId: 2, code: 'B'},
        {skaterId: 1, code: 'C'},
        {skaterId: 1, code: 'D'},
      ],
    });

    it('adds placeholder penalties with code "?" up to the count', () => {
      const result = JamExtraData.empty().withPenaltyCount(7, 3);
      expect(result.penalties).toEqual([
        {skaterId: 7, code: '?'}, {skaterId: 7, code: '?'}, {skaterId: 7, code: '?'},
      ]);
    });

    it('keeps the existing penalties of the skater (and their codes) when growing', () => {
      const result = base.withPenaltyCount(2, 3);
      expect(result.penalties.filter(p => p.skaterId === 2)).toEqual([
        {skaterId: 2, code: 'B'}, {skaterId: 2, code: '?'}, {skaterId: 2, code: '?'},
      ]);
      expect(result.penalties.filter(p => p.skaterId === 1).map(p => p.code)).toEqual(['A', 'C', 'D']);
    });

    it('drops the last penalties of the skater when shrinking, other skaters untouched', () => {
      const result = base.withPenaltyCount(1, 1);
      expect(result.penalties.filter(p => p.skaterId === 1)).toEqual([{skaterId: 1, code: 'A'}]);
      expect(result.penalties.filter(p => p.skaterId === 2)).toEqual([{skaterId: 2, code: 'B'}]);
      expect(result.penalties).toHaveLength(2);
    });

    it('removes all penalties of the skater at count 0', () => {
      const result = base.withPenaltyCount(1, 0);
      expect(result.penalties).toEqual([{skaterId: 2, code: 'B'}]);
    });

    it('treats a negative count like 0', () => {
      expect(base.withPenaltyCount(1, -2).penalties).toEqual([{skaterId: 2, code: 'B'}]);
    });

    it('does not change the original and keeps the laps', () => {
      const withLap = base.withLap({skaterId: 1, segment: 1, lane: 1});
      const result = withLap.withPenaltyCount(1, 0);
      expect(base.penalties).toHaveLength(4);
      expect(result.laps).toEqual(withLap.laps);
    });
  });

  describe('withLap', () => {
    it('appends the lap to a new instance and leaves the original alone', () => {
      const first = {skaterId: 1, segment: 1, lane: 1};
      const second = {skaterId: 2, segment: 4, lane: 3};
      const a = JamExtraData.empty().withLap(first);
      const b = a.withLap(second);
      expect(a.laps).toEqual([first]);
      expect(b.laps).toEqual([first, second]);
    });
  });

  describe('deleteLastLap', () => {
    const lap = (skaterId: number, segment: number) => ({skaterId, segment, lane: 1});

    it('removes only the most recent lap of that skater, keeping order', () => {
      const data = JamExtraData.empty()
        .withLap(lap(1, 0)).withLap(lap(2, 1)).withLap(lap(1, 2)).withLap(lap(2, 3));
      const result = data.deleteLastLap(1);
      expect(result.laps).toEqual([lap(1, 0), lap(2, 1), lap(2, 3)]);
    });

    it('changes nothing when the skater has no laps', () => {
      const data = JamExtraData.empty().withLap(lap(1, 0));
      expect(data.deleteLastLap(9).laps).toEqual([lap(1, 0)]);
    });

    it('does not change the original and keeps penalties', () => {
      const data = JamExtraData.empty().withPenaltyCount(1, 1).withLap(lap(1, 0));
      const result = data.deleteLastLap(1);
      expect(result.laps).toEqual([]);
      expect(data.laps).toEqual([lap(1, 0)]);
      expect(result.penalties).toEqual(data.penalties);
    });
  });
});
