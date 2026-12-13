import {TestState} from './test.state';
import {Action} from '../../models/action';
import {TestType} from '../../models/learning/domain/test-type';
import {TestCategory} from '../../models/learning/domain/test-category';
import {TestDifficulty} from '../../models/learning/domain/test-difficulty';

describe('TestState', () => {
  function test(over: any = {}): any {
    return {
      id: 5,
      displayName: 'Rules quiz',
      description: 'About rules',
      category: TestCategory.RULES,
      difficulty: TestDifficulty.HARD,
      type: TestType.TEST,
      isStudySession: false,
      isPublic: true,
      deadline: undefined,
      tenantIds: [1, 2],
      ...over,
    };
  }

  function question(id: number, correct: boolean[]): any {
    return {id, answers: correct.map(isCorrect => ({isCorrect}))};
  }

  function submission(userId: number, answers: any[], over: any = {}): any {
    return {userId, userDisplayName: `Name ${userId}`, answers, ...over};
  }

  function loaded(t: any = test(), submissions: any[] = [], actions: Action[] = [], questions: any[] = [], userId = 1): TestState {
    return TestState.create().refresh(userId, t === null ? undefined : t, questions, submissions, actions);
  }

  describe('refresh', () => {
    it('copies the test into the editable fields and clears flags', () => {
      const state = loaded(test({deadline: '2024-06-15 12:00:00'}));
      expect(state.data.displayName).toBe('Rules quiz');
      expect(state.data.description).toBe('About rules');
      expect(state.data.category).toBe(TestCategory.RULES);
      expect(state.data.difficulty).toBe(TestDifficulty.HARD);
      expect(state.data.type).toBe(TestType.TEST);
      expect(state.data.isPublic).toBe(true);
      expect(state.data.selectedTenantIds).toEqual([1, 2]);
      expect(state.data.deadline!.toISOString()).toBe('2024-06-15T12:00:00.000Z');
      expect(state.data.dirty).toBe(false);
      expect(state.data.loading).toBe(false);
      expect(state.data.valid).toBe(true);
    });

    it('uses defaults for a new test (no test given)', () => {
      const state = loaded(null);
      expect(state.data.displayName).toBe('');
      expect(state.data.category).toBe(TestCategory.OTHER);
      expect(state.data.difficulty).toBe(TestDifficulty.UNKNOWN);
      expect(state.data.type).toBe(TestType.NONE);
      expect(state.data.isStudySession).toBe(false);
      expect(state.data.isPublic).toBe(false);
      expect(state.data.deadline).toBeUndefined();
    });

    it('preselects the default tenant for a new test only', () => {
      const base = TestState.create().withAllTenants([], 7);
      expect(base.refresh(1, undefined, [], [], []).data.selectedTenantIds).toEqual([7]);
      expect(base.refresh(1, test({tenantIds: []}), [], [], []).data.selectedTenantIds).toEqual([]);
    });

    it('selects no tenant for a new test without a default tenant', () => {
      expect(loaded(null).data.selectedTenantIds).toEqual([]);
    });

    it('is invalid for a new test because the name is empty', () => {
      const state = loaded(null);
      expect(state.data.valid).toBe(false);
      expect(state.data.displayNameError).toBe('Test name is required');
    });
  });

  describe('submission infos', () => {
    const questions = [question(1, [true, false]), question(2, [false, true]), question(3, [true, true]), question(4, [true])];

    it('scores a submission as the rounded percentage of correct answers over all questions', () => {
      // 1 correct of 4 questions -> 25
      const subs = [submission(1, [{testQuestionId: 1, answers: [0]}, {testQuestionId: 2, answers: [0]}])];
      expect(loaded(test(), subs, [], questions).data.submissionInfos[0].score).toBe(25);
    });

    it('rounds 2 of 3 up to 67', () => {
      const three = questions.slice(0, 3);
      const subs = [submission(1, [{testQuestionId: 1, answers: [0]}, {testQuestionId: 2, answers: [1]}, {testQuestionId: 3, answers: [0]}])];
      expect(loaded(test(), subs, [], three).data.submissionInfos[0].score).toBe(67);
    });

    it('scores 100 when all answers are right and 0 when none are', () => {
      const all = submission(1, questions.map(q => ({testQuestionId: q.id, answers: q.answers.map((a: any, i: number) => a.isCorrect ? i : -1).filter((i: number) => i >= 0)})));
      const none = submission(2, [{testQuestionId: 1, answers: [1]}]);
      const infos = loaded(test(), [all, none], [], questions).data.submissionInfos;
      expect(infos.find(i => i.submission === all)!.score).toBe(100);
      expect(infos.find(i => i.submission === none)!.score).toBe(0);
    });

    it('counts an answer as wrong when it is incomplete for a multi-answer question', () => {
      const subs = [submission(1, [{testQuestionId: 3, answers: [0]}])];
      expect(loaded(test(), subs, [], [question(3, [true, true])]).data.submissionInfos[0].score).toBe(0);
    });

    it('marks the current user\'s result', () => {
      const infos = loaded(test(), [submission(1, [])], [], questions, 1).data.submissionInfos;
      expect(infos[0].displayName).toBe('Name 1 (your result)');
    });

    it('does not mark other users\' results', () => {
      const infos = loaded(test(), [submission(2, [])], [], questions, 1).data.submissionInfos;
      expect(infos[0].displayName).toBe('Name 2');
    });

    it('falls back to "User <id>" when the submission has no display name', () => {
      const infos = loaded(test(), [submission(9, [], {userDisplayName: ''})], [], questions, 1).data.submissionInfos;
      expect(infos[0].displayName).toBe('User 9');
    });

    it('sorts by display name', () => {
      const subs = [
        submission(1, [], {userDisplayName: 'Charlie'}),
        submission(2, [], {userDisplayName: 'alice'}),
        submission(3, [], {userDisplayName: 'Bob'}),
      ];
      const names = loaded(test(), subs, [], questions, 99).data.submissionInfos.map(i => i.displayName);
      expect(names).toEqual(['alice', 'Bob', 'Charlie']);
    });

    it('is empty without submissions', () => {
      expect(loaded(test(), [], [], questions).data.submissionInfos).toEqual([]);
    });
  });

  describe('actions', () => {
    it('allows edit and delete only when the actions say so', () => {
      expect(loaded(test(), [], [Action.READ]).canEdit).toBe(false);
      expect(loaded(test(), [], [Action.READ]).canDelete).toBe(false);
      expect(loaded(test(), [], [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(test(), [], [Action.EDIT]).canDelete).toBe(false);
      expect(loaded(test(), [], [Action.DELETE]).canDelete).toBe(true);
    });
  });

  describe('validation', () => {
    it('requires a name', () => {
      const state = loaded().withDisplayName('');
      expect(state.data.displayNameError).toBe('Test name is required');
      expect(state.data.valid).toBe(false);
    });

    it('requires at least 3 characters', () => {
      const state = loaded().withDisplayName('ab');
      expect(state.data.displayNameError).toBe('Test name must be at least 3 characters');
      expect(state.data.valid).toBe(false);
    });

    it('accepts exactly 3 characters', () => {
      const state = loaded().withDisplayName('abc');
      expect(state.data.displayNameError).toBe('');
      expect(state.data.valid).toBe(true);
    });
  });

  describe('dirty and canSave', () => {
    it('is not saveable right after loading', () => {
      expect(loaded().canSave).toBe(false);
    });

    it('becomes dirty and saveable after every field change', () => {
      const changes: ((s: TestState) => TestState)[] = [
        s => s.withDisplayName('New name'),
        s => s.withDescription('d'),
        s => s.withCategory(TestCategory.ROOKIES),
        s => s.withDifficulty(TestDifficulty.EASY),
        s => s.withType(TestType.PRACTICE),
        s => s.withIsStudySession(true),
        s => s.withIsPublic(false),
      ];
      for (const change of changes) {
        const state = change(loaded());
        expect(state.data.dirty).toBe(true);
        expect(state.canSave).toBe(true);
      }
    });

    it('is not saveable while invalid, even when dirty', () => {
      expect(loaded().withDisplayName('x').canSave).toBe(false);
    });

    it('stores the changed values', () => {
      const state = loaded()
        .withDescription('other').withCategory(TestCategory.ROOKIES).withDifficulty(TestDifficulty.EASY)
        .withType(TestType.PRACTICE).withIsStudySession(true).withIsPublic(false);
      expect(state.data.description).toBe('other');
      expect(state.data.category).toBe(TestCategory.ROOKIES);
      expect(state.data.difficulty).toBe(TestDifficulty.EASY);
      expect(state.data.type).toBe(TestType.PRACTICE);
      expect(state.data.isStudySession).toBe(true);
      expect(state.data.isPublic).toBe(false);
    });
  });

  describe('tenants', () => {
    it('is saveable after the tenant selection changes without other edits', () => {
      const state = loaded().withTenantToggle(3, true);
      expect(state.data.selectedTenantIds).toEqual([1, 2, 3]);
      expect(state.tenantsDirty).toBe(true);
      expect(state.canSave).toBe(true);
    });

    it('is not dirty when the same tenants are selected in another order', () => {
      const state = loaded(test({tenantIds: [1, 2]})).withTenantToggle(1, false).withTenantToggle(1, true);
      expect(state.data.selectedTenantIds).toEqual([2, 1]);
      expect(state.tenantsDirty).toBe(false);
    });

    it('is dirty when a tenant is replaced by another of the same count', () => {
      const state = loaded(test({tenantIds: [1, 2]})).withTenantToggle(2, false).withTenantToggle(3, true);
      expect(state.tenantsDirty).toBe(true);
    });

    it('does not add a tenant twice', () => {
      const state = loaded().withTenantToggle(1, true);
      expect(state.data.selectedTenantIds).toEqual([1, 2]);
    });

    it('removes a tenant when unchecked and ignores unchecking an unselected one', () => {
      expect(loaded().withTenantToggle(1, false).data.selectedTenantIds).toEqual([2]);
      expect(loaded().withTenantToggle(9, false).data.selectedTenantIds).toEqual([1, 2]);
    });

    it('compares against an empty list when there is no test', () => {
      const state = loaded(null);
      expect(state.tenantsDirty).toBe(false);
      expect(state.withTenantToggle(1, true).tenantsDirty).toBe(true);
    });

    it('reports selection and the selected tenant objects', () => {
      const tenants: any[] = [{id: 1, name: 'a'}, {id: 2, name: 'b'}, {id: 3, name: 'c'}];
      const state = loaded(test({tenantIds: [1, 3]})).withAllTenants(tenants, null);
      expect(state.isTenantSelected(1)).toBe(true);
      expect(state.isTenantSelected(2)).toBe(false);
      expect(state.selectedTenantObjects).toEqual([tenants[0], tenants[2]]);
    });

    it('applies the default tenant to a new test without selection', () => {
      const state = TestState.create().withAllTenants([], 4);
      expect(state.data.selectedTenantIds).toEqual([4]);
    });

    it('does not apply the default tenant when something is already selected or the test exists', () => {
      expect(TestState.create().withTenantToggle(1, true).withAllTenants([], 4).data.selectedTenantIds).toEqual([1]);
      expect(loaded(test({tenantIds: []})).withAllTenants([], 4).data.selectedTenantIds).toEqual([]);
    });

    it('does not apply a null default tenant', () => {
      expect(TestState.create().withAllTenants([], null).data.selectedTenantIds).toEqual([]);
    });
  });

  describe('visibility and capabilities', () => {
    it('can practice a clean practice test', () => {
      const state = loaded(test({type: TestType.PRACTICE}));
      expect(state.canPractice).toBe(true);
      expect(state.canPracticeOrFillIn).toBe(true);
    });

    it('cannot practice while there are unsaved changes or for other types', () => {
      expect(loaded(test({type: TestType.PRACTICE})).withDescription('x').canPractice).toBe(false);
      expect(loaded(test({type: TestType.TEST})).canPractice).toBe(false);
    });

    it('cannot practice a new test', () => {
      expect(loaded(null).withType(TestType.PRACTICE).canPractice).toBe(false);
    });

    it('can study a clean study-session test only', () => {
      expect(loaded(test({isStudySession: true})).canStudy).toBe(true);
      expect(loaded(test({isStudySession: true})).withDescription('x').canStudy).toBe(false);
      expect(loaded(test({isStudySession: false})).canStudy).toBe(false);
      expect(loaded(null).canStudy).toBe(false);
    });

    it('can fill in a regular or mandatory test the user has not submitted yet', () => {
      expect(loaded(test({type: TestType.TEST})).canFillIn).toBe(true);
      expect(loaded(test({type: TestType.MANDATORY})).canFillIn).toBe(true);
      expect(loaded(test({type: TestType.TEST})).canPracticeOrFillIn).toBe(true);
    });

    it('cannot fill in again after the user submitted, but can when only others did', () => {
      expect(loaded(test(), [submission(1, [])], [], [], 1).canFillIn).toBe(false);
      expect(loaded(test(), [submission(2, [])], [], [], 1).canFillIn).toBe(true);
    });

    it('cannot fill in practice or unavailable tests, or without a test', () => {
      expect(loaded(test({type: TestType.PRACTICE})).canFillIn).toBe(false);
      expect(loaded(test({type: TestType.NONE})).canFillIn).toBe(false);
      expect(loaded(null).canFillIn).toBe(false);
    });

    it('shows results for graded types or when submissions exist', () => {
      expect(loaded(test({type: TestType.TEST})).showResults).toBe(true);
      expect(loaded(test({type: TestType.MANDATORY})).showResults).toBe(true);
      expect(loaded(test({type: TestType.PRACTICE})).showResults).toBe(false);
      expect(loaded(test({type: TestType.PRACTICE}), [submission(2, [])]).showResults).toBe(true);
      expect(loaded(null).showResults).toBe(false);
    });

    it('shows questions to editors, and for practice and study tests', () => {
      expect(loaded(test({type: TestType.TEST}), [], [Action.EDIT]).showQuestions).toBe(true);
      expect(loaded(test({type: TestType.PRACTICE})).showQuestions).toBe(true);
      expect(loaded(test({type: TestType.TEST, isStudySession: true})).showQuestions).toBe(true);
      expect(loaded(test({type: TestType.TEST})).showQuestions).toBe(false);
      expect(loaded(null, [], [Action.EDIT]).showQuestions).toBe(false);
    });

    it('shows the description to editors or when there is one', () => {
      expect(loaded(test({description: ''}), [], [Action.EDIT]).showDescription).toBe(true);
      expect(loaded(test({description: 'x'})).showDescription).toBe(true);
      expect(loaded(test({description: ''})).showDescription).toBe(false);
    });
  });

  describe('other setters', () => {
    it('sets loading and query id without marking dirty', () => {
      const state = loaded().withLoading(true).withQueryId(42);
      expect(state.data.loading).toBe(true);
      expect(state.data.testId).toBe(42);
      expect(state.data.dirty).toBe(false);
    });

    it('does not mutate the previous state', () => {
      const before = loaded();
      before.withDisplayName('changed');
      expect(before.data.displayName).toBe('Rules quiz');
    });
  });
});
