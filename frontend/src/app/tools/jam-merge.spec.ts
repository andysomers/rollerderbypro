import {JamMerge, JamDelta} from './jam-merge';
import {Jam} from '../models/jam';

function jam(id: number, period: number, jamNumber: number, updatedOn?: string): Jam {
  return {
    id,
    gameId: 1,
    period,
    jamNumber,
    updatedOn: updatedOn as unknown as Date,
  };
}

describe('JamMerge.merge', () => {
  it('upserts changed jams by id', () => {
    const current = [jam(1, 1, 1), jam(2, 1, 2)];
    const delta: JamDelta = {
      jams: [{...jam(2, 1, 2), team1Score: 5}],
      allIds: [1, 2],
    };

    const merged = JamMerge.merge(current, delta);

    expect(merged.length).toBe(2);
    expect(merged.find(j => j.id === 2)!.team1Score).toBe(5);
    expect(merged.find(j => j.id === 1)!.team1Score).toBeUndefined();
  });

  it('adds newly created jams from the delta', () => {
    const current = [jam(1, 1, 1)];
    const delta: JamDelta = {jams: [jam(2, 1, 2)], allIds: [1, 2]};

    const merged = JamMerge.merge(current, delta);

    expect(merged.map(j => j.id)).toEqual([1, 2]);
  });

  it('prunes jams absent from allIds (deleted server-side)', () => {
    const current = [jam(1, 1, 1), jam(2, 1, 2), jam(3, 1, 3)];
    const delta: JamDelta = {jams: [], allIds: [1, 3]};

    const merged = JamMerge.merge(current, delta);

    expect(merged.map(j => j.id)).toEqual([1, 3]);
  });

  it('keeps the result sorted by period then jamNumber', () => {
    const current = [jam(3, 2, 1), jam(1, 1, 1)];
    const delta: JamDelta = {jams: [jam(2, 1, 2)], allIds: [1, 2, 3]};

    const merged = JamMerge.merge(current, delta);

    expect(merged.map(j => [j.period, j.jamNumber])).toEqual([[1, 1], [1, 2], [2, 1]]);
  });

  it('returns the unchanged set when the delta is empty', () => {
    const current = [jam(1, 1, 1), jam(2, 1, 2)];
    const delta: JamDelta = {jams: [], allIds: [1, 2]};

    const merged = JamMerge.merge(current, delta);

    expect(merged.map(j => j.id)).toEqual([1, 2]);
  });
});

describe('JamMerge.latestUpdatedOn', () => {
  it('returns the most recent server timestamp verbatim', () => {
    const jams = [
      jam(1, 1, 1, '2024-01-01T10:00:00.000000Z'),
      jam(2, 1, 2, '2024-01-01T10:05:00.123456Z'),
      jam(3, 1, 3, '2024-01-01T10:02:00.000000Z'),
    ];

    expect(JamMerge.latestUpdatedOn(jams)).toBe('2024-01-01T10:05:00.123456Z');
  });

  it('returns undefined when no jam has a timestamp', () => {
    expect(JamMerge.latestUpdatedOn([jam(1, 1, 1)])).toBeUndefined();
    expect(JamMerge.latestUpdatedOn([])).toBeUndefined();
  });
});
