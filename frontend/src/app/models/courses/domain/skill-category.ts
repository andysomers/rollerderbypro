export class SkillCategory {

  public static readonly SKATE = new SkillCategory('SKATE', 'Skate Skills');
  public static readonly CONTACT = new SkillCategory('CONTACT', 'Contact Skills');
  public static readonly THEORY = new SkillCategory('THEORY', 'Gameplay & Strategy');

  public static readonly VALUES = [
    SkillCategory.SKATE,
    SkillCategory.CONTACT,
    SkillCategory.THEORY,
  ]

  public readonly code?: string;
  public readonly displayName: string;

  private constructor(code: string | undefined, displayName: string) {
    this.code = code;
    this.displayName = displayName;
  }

  public static fromCode(code?: string): SkillCategory {
    return this.VALUES.find(category => category.code === code) || this.THEORY;
  }
}
