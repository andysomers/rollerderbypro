import { TeamState } from './team.state';

describe('TeamState name cues', () => {
  function load(): TeamState {
    return TeamState.create().refresh(
      undefined,
      {
        id: 1,
        leagueId: 1,
        displayName: 'Toasted Rolls',
        nameCues: [{ name: 'Toaster', pronunciation: 'TOH-ster' }],
      },
      [],
    );
  }

  it('loads teams with and without name cues', () => {
    expect(load().data.nameCues.length).toBe(1);
    expect(load().canSave).toBe(false);
    const state = TeamState.create().refresh(
      undefined,
      { id: 1, leagueId: 1, displayName: 'Toasted Rolls', nameCues: null },
      [],
    );
    expect(state.data.nameCues).toEqual([]);
  });

  it('adds, changes and deletes name cues', () => {
    const state = load().withAddedNameCue().withNameCue(1, { name: ' Tango ' });
    expect(state.canSave).toBe(true);
    expect(state.filledNameCues).toEqual([
      { name: 'Toaster', pronunciation: 'TOH-ster' },
      { name: 'Tango', pronunciation: '' },
    ]);
    expect(state.withoutNameCue(0).filledNameCues).toEqual([
      { name: 'Tango', pronunciation: '' },
    ]);
  });

  it('does not save empty rows', () => {
    expect(load().withAddedNameCue().filledNameCues.length).toBe(1);
  });

  it('refuses numbers, duplicates and a pronunciation without a name cue', () => {
    const state = load().withAddedNameCue();
    for (const change of [
      { name: 'Toaster 2' },
      { name: 'TOASTER' },
      { pronunciation: 'TAN-go' },
    ]) {
      const changed = state.withNameCue(1, change);
      expect(changed.canSave).toBe(false);
      expect(changed.data.nameCueErrors[1]).not.toBe('');
    }
  });
});
