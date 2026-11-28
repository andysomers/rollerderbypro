export class TestType {

  public static readonly MANDATORY = new TestType('mandatory', 'Mandatory test');
  public static readonly TEST = new TestType('test', 'Regular test');
  public static readonly PRACTICE = new TestType('practice', 'Practice test');
  public static readonly NONE = new TestType('none', 'Not available as a test');

  public static readonly VALUES = [
    TestType.MANDATORY,
    TestType.TEST,
    TestType.PRACTICE,
    TestType.NONE,
  ]

  public readonly code?: string;
  public readonly displayName: string;

  private constructor(code: string | undefined, displayName: string) {
    this.code = code;
    this.displayName = displayName;
  }

  public static fromCode(code?: string): TestType {
    return this.VALUES.find(category => category.code === code) || this.NONE;
  }
}
