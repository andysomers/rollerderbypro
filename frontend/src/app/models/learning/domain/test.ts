import {TestCategory} from "./test-category";
import {TestDifficulty} from "./test-difficulty";
import {TestType} from "./test-type";

export interface Test {
  id: number;
  displayName: string;
  description: string;
  category: TestCategory;
  difficulty: TestDifficulty;
  type: TestType;
  isStudySession: boolean;
  deadline: string;
  isPublic: boolean;
  tenantIds: number[];
}
