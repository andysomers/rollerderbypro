/**
 * Team name cues, see https://resources.wftda.org/membership/diversity-and-inclusion/team-name-cues-test/
 */
export class NameCueTools {

  /** The name of a team, with its name cue the way WFTDA suggests for scoreboards: Toaster City (Toaster). */
  public static teamName(name: string, cue?: string): string {
    return !cue || cue.toLowerCase() === name.toLowerCase() ? name : `${name} (${cue})`;
  }

  /** Why the name cue isn't allowed, or an empty string if it is. */
  public static error(cue: string): string {
    return /\d/.test(cue) ? 'Name cues may not contain numbers' : '';
  }

  public static isSame(cue1: string, cue2: string): boolean {
    return !!cue1.trim() && cue1.trim().toLowerCase() === cue2.trim().toLowerCase();
  }

  /** The color in the name cue, which WFTDA advises against. */
  public static colorIn(cue: string, colorNames: string[]): string | undefined {
    const words = cue.toLowerCase().split(/[^\p{L}]+/u);
    return colorNames.find(name => words.includes(name.toLowerCase()));
  }
}
