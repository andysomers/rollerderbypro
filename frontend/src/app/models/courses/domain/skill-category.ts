/** A course category, as chosen by name in the course and skill forms. */
export class SkillCategory {
  /** The category of a skill that has none. */
  public static readonly NONE = new SkillCategory('', 'No category');

  constructor(
    public readonly code: string,
    public readonly displayName: string,
    public readonly id?: number
  ) {}
}
