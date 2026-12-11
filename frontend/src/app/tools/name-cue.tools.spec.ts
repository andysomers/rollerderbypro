import {NameCueTools} from './name-cue.tools';

describe('NameCueTools', () => {

  it('adds the name cue to the name of the team', () => {
    expect(NameCueTools.teamName('Toaster City', 'Toaster')).toBe('Toaster City (Toaster)');
    expect(NameCueTools.teamName('Toaster City', '')).toBe('Toaster City');
    expect(NameCueTools.teamName('Toaster', 'toaster')).toBe('Toaster');
  });

  it('does not allow numbers', () => {
    expect(NameCueTools.error('Toaster 2')).not.toBe('');
    expect(NameCueTools.error('Toaster')).toBe('');
  });

  it('finds colors as whole words only', () => {
    expect(NameCueTools.colorIn('red Rolls', ['Black', 'Red'])).toBe('Red');
    expect(NameCueTools.colorIn('Reddish', ['Black', 'Red'])).toBeUndefined();
  });
});
