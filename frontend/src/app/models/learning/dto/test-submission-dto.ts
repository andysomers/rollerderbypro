export interface TestSubmissionDto {
  id?: number;
  testId?: number;
  userId: number;
  userDisplayName?: string;
  isFinished: boolean;
  answers: string;
}
