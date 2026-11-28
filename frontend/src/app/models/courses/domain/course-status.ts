export class CourseStatus {

  public static readonly ENROLLED = new CourseStatus('ENROLLED', 'Enrolled');
  public static readonly PASSED = new CourseStatus('PASSED', 'Passed');

  public static readonly VALUES = [
    CourseStatus.ENROLLED,
    CourseStatus.PASSED
  ]

  public readonly code?: string;
  public readonly displayName: string;

  private constructor(code: string | undefined, displayName: string) {
    this.code = code;
    this.displayName = displayName;
  }

  public static fromCode(code?: string): CourseStatus {
    return this.VALUES.find(category => category.code === code) || this.ENROLLED;
  }
}
