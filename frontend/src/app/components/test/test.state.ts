import {Test} from "../../models/learning/domain/test";
import {Action} from "../../models/action";
import {TestQuestion} from "../../models/learning/domain/test-question";
import {TestSubmission} from "../../models/learning/domain/test-submission";
import {DateTools} from "../../tools/date.tools";
import {TestTools} from "../../tools/test.tools";
import {TestCategory} from "../../models/learning/domain/test-category";
import {TestDifficulty} from "../../models/learning/domain/test-difficulty";
import {TestType} from "../../models/learning/domain/test-type";
import {Tenant} from "../../models/tenant";

export interface TestSubmissionInfo {
  submission: TestSubmission;
  displayName: string;
  score: number;
}

export interface TestData {
  userId?: number;
  testId?: number;
  test?: Test;
  submissions: TestSubmission[];
  submissionInfos: TestSubmissionInfo[];
  actions: Action[];
  displayName: string;
  displayNameError: string;
  description: string;
  category?: TestCategory;
  difficulty?: TestDifficulty;
  difficulties: TestDifficulty[];
  type: TestType;
  types: TestType[];
  isStudySession: boolean;
  deadline?: Date;
  isPublic: boolean;
  dirty: boolean;
  categories: TestCategory[];
  valid: boolean;
  loading: boolean;
  allTenants: Tenant[];
  selectedTenantIds: number[];
  defaultTenantId: number | null;
}

export class TestState {
  readonly data: TestData;

  constructor(data: TestData) {
    this.data = data;
  }

  public static create(): TestState {
    return new TestState({
      userId: undefined,
      testId: undefined,
      test: undefined,
      submissions: [],
      actions: [],
      submissionInfos: [],
      displayName: '',
      displayNameError: '',
      description: '',
      category: undefined,
      difficulty: undefined,
      difficulties: TestDifficulty.VALUES,
      type: TestType.NONE,
      types: TestType.VALUES,
      isStudySession: false,
      deadline: undefined,
      isPublic: false,
      dirty: false,
      categories: TestCategory.VALUES,
      valid: true,
      loading: true,
      allTenants: [],
      selectedTenantIds: [],
      defaultTenantId: null,
    });
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get tenantsDirty(): boolean {
    const original = this.data.test?.tenantIds || [];
    const selected = this.data.selectedTenantIds;
    if (original.length !== selected.length) {
      return true;
    }
    return !original.every(id => selected.includes(id));
  }

  public get canSave(): boolean {
    return (this.data.dirty || this.tenantsDirty) && this.data.valid;
  }

  public get canPracticeOrFillIn(): boolean {
    return this.canPractice || this.canFillIn;
  }

  public get canPractice(): boolean {
    return !!this.data.test && !this.data.dirty && this.data.type === TestType.PRACTICE;
  }

  public get canStudy(): boolean {
    return !!this.data.test && !this.data.dirty && this.data.test.isStudySession;
  }

  public get canFillIn(): boolean {
    return !!this.data.test && (this.data.type === TestType.TEST || this.data.type === TestType.MANDATORY) && this.data.submissions.find(submission => submission.userId === this.data.userId) === undefined;
  }

  public get showResults(): boolean {
    return !!this.data.test && (this.data.submissions.length > 0 || [TestType.TEST, TestType.MANDATORY].includes(this.data.type));
  }

  public get showQuestions(): boolean {
    return !!this.data.test && (this.canEdit || this.data.type === TestType.PRACTICE || this.data.isStudySession);
  }

  public get showDescription(): boolean {
    return this.canEdit || !!this.data.description;
  }

  public refresh(userId: number, test: Test | undefined, questions: TestQuestion[], submissions: TestSubmission[], actions: Action[]): TestState {
    const hasDefaultTenant = this.data.defaultTenantId !== null && this.data.defaultTenantId !== undefined;
    const defaultTenantIds = !test && hasDefaultTenant
      ? [this.data.defaultTenantId!]
      : [];
    return new TestState({
      ...this.data,
      userId: userId,
      test: test,
      submissions: submissions,
      submissionInfos: this.createSubmissionInfos(userId, questions, submissions),
      actions: actions,
      displayName: !test ? '' : test.displayName,
      description: !test ? '' : test.description,
      category: !test ? TestCategory.OTHER : test.category,
      difficulty: !test ? TestDifficulty.UNKNOWN : test.difficulty,
      type: !test ? TestType.NONE : test.type,
      isStudySession: !test ? false : test.isStudySession,
      isPublic: !test ? false : test.isPublic,
      deadline: DateTools.fromUtcString(test?.deadline),
      selectedTenantIds: test?.tenantIds || defaultTenantIds,
      displayNameError: '',
      dirty: false,
      loading: false,
    }).validate();
  }

  public withLoading(loading: boolean): TestState {
    return new TestState({
      ...this.data,
      loading: loading,
    });
  }

  public withQueryId(testId?: number): TestState {
    return new TestState({
      ...this.data,
      testId: testId,
    });
  }

  public withDisplayName(displayName: string): TestState {
    return new TestState({
      ...this.data,
      displayName: displayName,
      dirty: true,
    }).validate();
  }

  public withDescription(description: string): TestState {
    return new TestState({
      ...this.data,
      description: description,
      dirty: true,
    }).validate();
  }

  public withCategory(category?: TestCategory): TestState {
    return new TestState({
      ...this.data,
      category: category,
      dirty: true,
    }).validate();
  }

  public withDifficulty(difficulty?: TestDifficulty): TestState {
    return new TestState({
      ...this.data,
      difficulty: difficulty,
      dirty: true
    }).validate();
  }

  public withType(type: TestType): TestState {
    return new TestState({
      ...this.data,
      type: type,
      dirty: true,
    }).validate();
  }

  public withIsStudySession(isStudySession: boolean): TestState {
    return new TestState({
      ...this.data,
      isStudySession: isStudySession,
      dirty: true,
    }).validate();
  }

  public withIsPublic(isPublic: boolean): TestState {
    return new TestState({
      ...this.data,
      isPublic: isPublic,
      dirty: true,
    }).validate();
  }

  public withAllTenants(tenants: Tenant[], defaultTenantId: number | null): TestState {
    const hasDefaultTenant = defaultTenantId !== null && defaultTenantId !== undefined;
    const shouldApplyDefaultTenant = !this.data.test
      && hasDefaultTenant
      && this.data.selectedTenantIds.length === 0;
    return new TestState({
      ...this.data,
      allTenants: tenants,
      defaultTenantId: defaultTenantId,
      selectedTenantIds: shouldApplyDefaultTenant ? [defaultTenantId!] : this.data.selectedTenantIds,
    });
  }

  public withTenantToggle(tenantId: number, checked: boolean): TestState {
    let selectedTenantIds = [...this.data.selectedTenantIds];
    if (checked && !selectedTenantIds.includes(tenantId)) {
      selectedTenantIds.push(tenantId);
    } else if (!checked) {
      selectedTenantIds = selectedTenantIds.filter(id => id !== tenantId);
    }
    return new TestState({
      ...this.data,
      selectedTenantIds: selectedTenantIds,
    });
  }

  public isTenantSelected(tenantId: number): boolean {
    return this.data.selectedTenantIds.includes(tenantId);
  }

  public get selectedTenantObjects(): Tenant[] {
    return this.data.allTenants.filter(t => this.data.selectedTenantIds.includes(t.id));
  }

  private validate(): TestState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Test name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Test name must be at least 3 characters';
    }

    return new TestState({
      ...this.data,
      displayNameError: displayNameError,
      valid: !displayNameError,
    });
  }

  private createSubmissionInfos(userId: number, questions: TestQuestion[], testSubmissions: TestSubmission[]): TestSubmissionInfo[] {
    return testSubmissions.map(submission => {
      const correctAnswers = submission.answers.filter(answer => TestTools.isCorrect(questions, answer)).length;
      const totalAnswers = questions.length;
      const score = Math.round(correctAnswers / totalAnswers * 100);
      const displayName = submission.userDisplayName || `User ${submission.userId}`;
      return {
        submission: submission,
        displayName: displayName + (userId === submission.userId ? ' (your result)' : ''),
        score: score,
      };
    }).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }
}
