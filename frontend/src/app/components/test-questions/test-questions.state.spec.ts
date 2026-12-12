import {TestQuestionsState} from './test-questions.state';
import {Action} from '../../models/action';
import {TestType} from '../../models/learning/domain/test-type';

describe('TestQuestionsState', () => {
  function test(over: any = {}): any {
    return {id: 1, displayName: 'Quiz', description: 'Desc', type: TestType.TEST, isStudySession: false, deadline: undefined, ...over};
  }

  function q(text: string, answers: [string, boolean][]): any {
    return {id: 1, testId: 1, question: text, answers: answers.map(([text, isCorrect]) => ({text, isCorrect}))};
  }

  function loaded(t: any, questions: any[] = [], actions: Action[] = []): TestQuestionsState {
    return TestQuestionsState.create().refresh(1, t, questions, actions);
  }

  describe('refresh', () => {
    it('copies the test details', () => {
      const s = loaded(test({deadline: '2024-06-15 12:00:00'}), [q('x', [['a', true]])], [Action.EDIT]);
      expect(s.data.displayName).toBe('Quiz');
      expect(s.data.description).toBe('Desc');
      expect(s.data.type).toBe(TestType.TEST);
      expect(s.data.deadline!.toISOString()).toBe('2024-06-15T12:00:00.000Z');
      expect(s.data.questions.length).toBe(1);
      expect(s.data.loading).toBe(false);
    });

    it('uses defaults without a test', () => {
      const s = loaded(undefined);
      expect(s.data.displayName).toBe('');
      expect(s.data.description).toBe('');
      expect(s.data.type).toBe(TestType.NONE);
      expect(s.data.isStudySession).toBe(false);
      expect(s.data.deadline).toBeUndefined();
    });
  });

  describe('permissions', () => {
    it('reads edit and delete from the actions', () => {
      expect(loaded(test(), [], [Action.READ]).canEdit).toBe(false);
      expect(loaded(test(), [], [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(test(), [], [Action.EDIT]).canDelete).toBe(false);
      expect(loaded(test(), [], [Action.DELETE]).canDelete).toBe(true);
    });

    it('shows questions to editors, and for practice and study tests', () => {
      expect(loaded(test(), [], [Action.EDIT]).showQuestions).toBe(true);
      expect(loaded(test({type: TestType.PRACTICE})).showQuestions).toBe(true);
      expect(loaded(test({isStudySession: true})).showQuestions).toBe(true);
      expect(loaded(test()).showQuestions).toBe(false);
      expect(loaded(undefined, [], [Action.EDIT]).showQuestions).toBe(false);
    });
  });

  describe('toQuestionText', () => {
    it('writes one line per question with answers separated by semicolons and correct ones prefixed', () => {
      const s = loaded(test(), [
        q('Capital of France?', [['Paris', true], ['Rome', false]]),
        q('Two primes?', [['2', true], ['3', true], ['4', false]]),
      ]);
      expect(s.toQuestionText()).toBe('Capital of France?;correct:Paris;Rome\nTwo primes?;correct:2;correct:3;4');
    });

    it('is empty without questions', () => {
      expect(loaded(test()).toQuestionText()).toBe('');
    });
  });

  describe('questionAnswers', () => {
    it('returns the answers of the question at the index', () => {
      const s = loaded(test(), [q('a', [['x', true]]), q('b', [['y', false], ['z', true]])]);
      expect(s.questionAnswers(1).map(a => a.text)).toEqual(['y', 'z']);
    });
  });

  it('sets loading and query id', () => {
    const s = TestQuestionsState.create().withLoading(false).withQueryId(4);
    expect(s.data.loading).toBe(false);
    expect(s.data.testId).toBe(4);
  });
});
