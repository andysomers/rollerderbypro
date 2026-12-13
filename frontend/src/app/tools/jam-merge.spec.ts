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

describe('JamMerge.merge edge cases', () => {
  it('empties the held jams when the server reports no ids at all', () => {
    const current = [jam(1, 1, 1), jam(2, 1, 2)];

    expect(JamMerge.merge(current, {jams: [], allIds: []})).toEqual([]);
  });

  it('drops a held jam that has no id, even if the delta is empty', () => {
    const noId: Jam = {gameId: 1, period: 1, jamNumber: 1};
    const current = [noId, jam(2, 1, 2)];

    const merged = JamMerge.merge(current, {jams: [], allIds: [2]});

    expect(merged.map(j => j.id)).toEqual([2]);
  });

  it('ignores a delta jam that has no id', () => {
    const noId: Jam = {gameId: 1, period: 1, jamNumber: 9};
    const current = [jam(1, 1, 1)];

    const merged = JamMerge.merge(current, {jams: [noId], allIds: [1]});

    expect(merged.map(j => j.id)).toEqual([1]);
  });

  it('keeps both jams when different ids share period and jam number, in arrival order', () => {
    const current = [jam(5, 1, 3)];
    const delta: JamDelta = {jams: [jam(4, 1, 3)], allIds: [4, 5]};

    const merged = JamMerge.merge(current, delta);

    // sort is stable: the held jam (id 5) came first, the delta jam (id 4) second
    expect(merged.map(j => j.id)).toEqual([5, 4]);
  });

  it('re-sorts a held jam whose period changed in the delta', () => {
    const current = [jam(1, 1, 1), jam(2, 1, 2)];
    const delta: JamDelta = {jams: [jam(1, 2, 1)], allIds: [1, 2]};

    const merged = JamMerge.merge(current, delta);

    expect(merged.map(j => [j.id, j.period, j.jamNumber])).toEqual([[2, 1, 2], [1, 2, 1]]);
  });

  it('still adds a delta jam whose id is missing from allIds', () => {
    // allIds and the changed jams are read separately on the server, so a jam created
    // in between can be in one and not yet in the other; the next poll's allIds prunes it.
    const current = [jam(1, 1, 1)];

    const merged = JamMerge.merge(current, {jams: [jam(9, 1, 9)], allIds: [1]});

    expect(merged.map(j => j.id)).toEqual([1, 9]);
  });

  it('does not change the held list it was given', () => {
    const current = [jam(2, 1, 2), jam(1, 1, 1)];

    JamMerge.merge(current, {jams: [], allIds: [1]});

    expect(current.map(j => j.id)).toEqual([2, 1]);
  });
});

describe('JamMerge.latestUpdatedOn edge cases', () => {
  it('returns the later entry when two timestamps are the same instant', () => {
    const jams = [
      jam(1, 1, 1, '2024-01-01T10:00:00Z'),
      jam(2, 1, 2, '2024-01-01T10:00:00.000Z'),
    ];

    expect(JamMerge.latestUpdatedOn(jams)).toBe('2024-01-01T10:00:00.000Z');
  });

  it('ignores an invalid date string', () => {
    const jams = [
      jam(1, 1, 1, '2024-01-01T10:00:00Z'),
      jam(2, 1, 2, 'not-a-date'),
    ];

    expect(JamMerge.latestUpdatedOn(jams)).toBe('2024-01-01T10:00:00Z');
    expect(JamMerge.latestUpdatedOn([jam(3, 1, 3, 'not-a-date')])).toBeUndefined();
  });

  it('compares offsets by instant, not by string', () => {
    // 11:00+01:00 is 10:00Z, earlier than 10:30Z although its text sorts later
    const jams = [
      jam(1, 1, 1, '2024-01-01T10:30:00Z'),
      jam(2, 1, 2, '2024-01-01T11:00:00+01:00'),
    ];

    expect(JamMerge.latestUpdatedOn(jams)).toBe('2024-01-01T10:30:00Z');
  });

  it('finds the latest regardless of the order of the jams', () => {
    const jams = [
      jam(1, 1, 1, '2024-01-01T10:09:00Z'),
      jam(2, 1, 2, '2024-01-01T10:01:00Z'),
      jam(3, 1, 3, '2024-01-01T10:05:00Z'),
    ];

    expect(JamMerge.latestUpdatedOn(jams)).toBe('2024-01-01T10:09:00Z');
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
