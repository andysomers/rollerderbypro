import {TestQuestionAnswer} from "./test-question-answer";

export interface TestQuestion {
  id: number;
  testId: number;
  question: string;
  rationale?: string;
  answers: TestQuestionAnswer[];
}
