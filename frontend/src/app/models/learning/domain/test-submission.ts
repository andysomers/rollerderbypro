import {TestAnswer} from "./test-answer";

export interface TestSubmission {
  id?: number;
  testId?: number;
  userId: number;
  userDisplayName?: string;
  isFinished: boolean;
  answers: TestAnswer[];
}
