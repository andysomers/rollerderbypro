import {TestQuestionState} from './test-question.state';
import {Action} from '../../models/action';

describe('TestQuestionState', () => {
  function q(id: number, text: string, answers: [string, boolean][] = [['yes', true], ['no', false]], rationale?: string): any {
    return {id, testId: 1, question: text, rationale, answers: answers.map(([text, isCorrect]) => ({text, isCorrect}))};
  }

  const list = () => [q(3, 'Cherry'), q(1, 'Apple'), q(2, 'Banana')];

  function loaded(id: number | undefined, actions: Action[] = [Action.EDIT], questions: any[] = list()): TestQuestionState {
    return TestQuestionState.create().withQueryIds(1, id).refresh(undefined, questions, actions);
  }

  describe('refresh', () => {
    it('loads the selected question into the editable fields', () => {
      const s = loaded(2, [Action.EDIT], [q(2, 'Banana', [['a', true], ['b', false]], 'why')]);
      expect(s.data.question).toBe('Banana');
      expect(s.data.answers).toEqual([{text: 'a', isCorrect: true}, {text: 'b', isCorrect: false}]);
      expect(s.data.rationale).toBe('why');
      expect(s.data.dirty).toBe(false);
      expect(s.data.loading).toBe(false);
      expect(s.data.valid).toBe(true);
      expect(s.canSave).toBe(false);
    });

    it('starts a new question with one empty correct answer and a required-question error', () => {
      const s = loaded(undefined);
      expect(s.data.testQuestion).toBeUndefined();
      expect(s.data.question).toBe('');
      expect(s.data.answers).toEqual([{text: '', isCorrect: true}]);
      expect(s.data.rationale).toBe('');
      expect(s.data.questionError).toBe('Question is required');
      expect(s.data.answersError).toBe('All answers must have text');
      expect(s.data.valid).toBe(false);
    });

    it('sorts the questions by text', () => {
      expect(loaded(1).data.questions.map(x => x.question)).toEqual(['Apple', 'Banana', 'Cherry']);
    });
  });

  describe('previous and next', () => {
    it('has a previous and a next question in the middle', () => {
      const s = loaded(2);
      expect(s.previousQuestionId).toBe(1);
      expect(s.nextQuestionId).toBe(3);
    });

    it('has no previous question at the start', () => {
      const s = loaded(1);
      expect(s.previousQuestionId).toBeUndefined();
      expect(s.nextQuestionId).toBe(2);
    });

    it('has no next question at the end', () => {
      const s = loaded(3);
      expect(s.previousQuestionId).toBe(2);
      expect(s.nextQuestionId).toBeUndefined();
    });
  });

  describe('permissions and answer limits', () => {
    it('reads edit and delete from the actions', () => {
      expect(loaded(1, [Action.READ]).canEdit).toBe(false);
      expect(loaded(1, [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(1, [Action.EDIT]).canDelete).toBe(false);
      expect(loaded(1, [Action.DELETE]).canDelete).toBe(true);
    });

    it('can add an answer while editing and under 10 answers', () => {
      const nine = Array.from({length: 9}, (_, i): [string, boolean] => [`a${i}`, i === 0]);
      const ten = [...nine, ['a9', false] as [string, boolean]];
      expect(loaded(1, [Action.EDIT], [q(1, 'Apple', nine)]).canAddAnswer).toBe(true);
      expect(loaded(1, [Action.EDIT], [q(1, 'Apple', ten)]).canAddAnswer).toBe(false);
      expect(loaded(1, [Action.READ], [q(1, 'Apple', nine)]).canAddAnswer).toBe(false);
    });

    it('can delete an answer only while editing and with more than one answer', () => {
      expect(loaded(1, [Action.EDIT]).canDeleteAnswer).toBe(true);
      expect(loaded(1, [Action.EDIT], [q(1, 'Apple', [['a', true]])]).canDeleteAnswer).toBe(false);
      expect(loaded(1, [Action.READ]).canDeleteAnswer).toBe(false);
    });
  });

  describe('question validation', () => {
    it('requires a question', () => {
      const s = loaded(1).withQuestion('');
      expect(s.data.questionError).toBe('Question is required');
      expect(s.data.valid).toBe(false);
      expect(s.canSave).toBe(false);
    });

    it('requires at least 3 characters', () => {
      const s = loaded(1).withQuestion('ab');
      expect(s.data.questionError).toBe('Question must be at least 3 characters');
      expect(s.data.valid).toBe(false);
    });

    it('accepts 3 characters and becomes saveable', () => {
      const s = loaded(1).withQuestion('abc');
      expect(s.data.questionError).toBe('');
      expect(s.data.dirty).toBe(true);
      expect(s.canSave).toBe(true);
    });
  });

  describe('answer validation', () => {
    it('requires at least one answer', () => {
      const s = loaded(1).deleteAnswer(0).deleteAnswer(0);
      expect(s.data.answers).toEqual([]);
      expect(s.data.answersError).toBe('At least one answer is required');
      expect(s.canSave).toBe(false);
    });

    it('requires text for every answer', () => {
      const s = loaded(1).withAnswerText(1, '');
      expect(s.data.answersError).toBe('All answers must have text');
      expect(s.data.valid).toBe(false);
    });

    it('treats whitespace-only text as empty', () => {
      expect(loaded(1).withAnswerText(0, '   ').data.answersError).toBe('All answers must have text');
    });

    it('requires at least one correct answer', () => {
      const s = loaded(1).withAnswerIsCorrect(0, false);
      expect(s.data.answersError).toBe('At least one correct answer is required');
      expect(s.canSave).toBe(false);
    });

    it('allows several correct answers', () => {
      const s = loaded(1).withAnswerIsCorrect(1, true);
      expect(s.data.answersError).toBe('');
      expect(s.canSave).toBe(true);
    });
  });

  describe('editing answers', () => {
    it('adds an empty answer that is not correct when others exist, and marks dirty', () => {
      const s = loaded(1).addAnswer();
      expect(s.data.answers.length).toBe(3);
      expect(s.data.answers[2]).toEqual({text: '', isCorrect: false});
      expect(s.data.dirty).toBe(true);
      expect(s.data.answersError).toBe('All answers must have text');
    });

    it('makes the first added answer correct when there are none', () => {
      const s = loaded(1).deleteAnswer(0).deleteAnswer(0).addAnswer();
      expect(s.data.answers).toEqual([{text: '', isCorrect: true}]);
    });

    it('changes only the answer at the index', () => {
      const s = loaded(1).withAnswerText(1, 'changed');
      expect(s.data.answers).toEqual([{text: 'yes', isCorrect: true}, {text: 'changed', isCorrect: false}]);
    });

    it('deletes the answer at the index', () => {
      const s = loaded(1).deleteAnswer(0);
      expect(s.data.answers).toEqual([{text: 'no', isCorrect: false}]);
      expect(s.data.answersError).toBe('At least one correct answer is required');
    });

    it('does not change the loaded question when editing answers', () => {
      const questions = [q(1, 'Apple')];
      loaded(1, [Action.EDIT], questions).withAnswerText(0, 'zzz').deleteAnswer(1);
      expect(questions[0].answers).toEqual([{text: 'yes', isCorrect: true}, {text: 'no', isCorrect: false}]);
    });

    it('sets the rationale and marks dirty', () => {
      const s = loaded(1).withRationale('because');
      expect(s.data.rationale).toBe('because');
      expect(s.canSave).toBe(true);
    });
  });

  it('sets loading', () => {
    expect(loaded(1).withLoading(true).data.loading).toBe(true);
  });
});
