export interface TestQuestionDto {
  id: number;
  testId: number;
  question: string;
  rationale?: string;
  answers?: string;
}
