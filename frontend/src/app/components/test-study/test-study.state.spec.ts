import {TestStudyState} from './test-study.state';

describe('TestStudyState', () => {
  function q(text: string, answers: [string, boolean][] = [['right', true], ['wrong', false]], rationale?: string): any {
    return {id: 1, testId: 1, question: text, rationale, answers: answers.map(([text, isCorrect]) => ({text, isCorrect}))};
  }

  const questions = (n: number) => Array.from({length: n}, (_, i) => q(`question ${i}`));
  const order = (s: TestStudyState) => s.data.cards.map(c => c.questionIndex);

  function study(n: number): TestStudyState {
    return TestStudyState.create().refresh(undefined, questions(n), undefined);
  }

  describe('refresh', () => {
    it('creates one new card per question in order when nothing was persisted', () => {
      const s = study(3);
      expect(s.data.cards).toEqual([
        {questionIndex: 0, hard: 0, good: 0, easy: 0},
        {questionIndex: 1, hard: 0, good: 0, easy: 0},
        {questionIndex: 2, hard: 0, good: 0, easy: 0},
      ]);
      expect(s.data.loading).toBe(false);
      expect(s.data.isAnswerVisible).toBe(false);
    });

    it('keeps valid persisted cards', () => {
      const saved = [{questionIndex: 1, hard: 1, good: 0, easy: 0}, {questionIndex: 0, hard: 0, good: 2, easy: 0}];
      const s = TestStudyState.create().refresh(undefined, questions(2), saved);
      expect(s.data.cards).toBe(saved);
    });

    it('accepts numeric strings in persisted cards', () => {
      const saved: any[] = [{questionIndex: '1', hard: '0', good: '0', easy: '0'}];
      expect(TestStudyState.create().refresh(undefined, questions(2), saved).data.cards).toBe(saved);
    });

    it('replaces persisted cards that are empty, incomplete or not numeric', () => {
      const invalid: any[][] = [
        [],
        [{questionIndex: 0, hard: 0, good: 0}],
        [{questionIndex: 0, hard: 0, good: 0, easy: 'x'}],
        [{questionIndex: 0, hard: 0, good: 0, easy: null}],
        [{questionIndex: 0, hard: 0, good: 0, easy: 0}, null],
      ];
      for (const saved of invalid) {
        const s = TestStudyState.create().refresh(undefined, questions(2), saved);
        expect(order(s)).toEqual([0, 1]);
        expect(s.data.cards).not.toBe(saved);
      }
    });

    it('has no cards without questions', () => {
      expect(study(0).data.cards).toEqual([]);
    });
  });

  describe('counts and current card', () => {
    it('counts new, in-progress and done cards', () => {
      const saved = [
        {questionIndex: 0, hard: 0, good: 0, easy: 0},
        {questionIndex: 1, hard: 1, good: 0, easy: 0},
        {questionIndex: 2, hard: 0, good: 3, easy: 0},
      ];
      const s = TestStudyState.create().refresh(undefined, questions(5), saved);
      expect(s.newCount).toBe(1);
      expect(s.progressCount).toBe(2);
      expect(s.doneCount).toBe(2);
    });

    it('shows question, correct answer texts and rationale of the first card', () => {
      const list = [q('first'), q('second', [['a', true], ['b', true], ['c', false]], 'because')];
      const saved = [{questionIndex: 1, hard: 0, good: 0, easy: 0}, {questionIndex: 0, hard: 0, good: 0, easy: 0}];
      const s = TestStudyState.create().refresh(undefined, list, saved);
      expect(s.question).toBe('second');
      expect(s.answers).toEqual(['a', 'b']);
      expect(s.rationale).toBe('because');
    });

    it('is empty when there are no cards left', () => {
      const s = study(0);
      expect(s.question).toBe('');
      expect(s.answers).toEqual([]);
      expect(s.rationale).toBe('');
    });

    it('has an empty rationale when the question has none', () => {
      expect(study(1).rationale).toBe('');
    });
  });

  describe('showAnswer', () => {
    it('shows the answer and the rationale when there is one', () => {
      const s = TestStudyState.create().refresh(undefined, [q('x', undefined, 'why')], undefined).showAnswer();
      expect(s.data.isAnswerVisible).toBe(true);
      expect(s.data.isRationaleVisible).toBe(true);
    });

    it('does not show the rationale when it is missing or blank', () => {
      expect(study(1).showAnswer().data.isRationaleVisible).toBe(false);
      const blank = TestStudyState.create().refresh(undefined, [q('x', undefined, '   ')], undefined).showAnswer();
      expect(blank.data.isAnswerVisible).toBe(true);
      expect(blank.data.isRationaleVisible).toBe(false);
    });
  });

  describe('rating a card', () => {
    it('hard: moves the card 10 positions back and counts it', () => {
      const s = study(12).showAnswer().onHard();
      expect(order(s)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0, 11]);
      expect(s.data.cards[10]).toEqual({questionIndex: 0, hard: 1, good: 0, easy: 0});
      expect(s.data.isAnswerVisible).toBe(false);
      expect(s.data.isRationaleVisible).toBe(false);
    });

    it('hard: goes to the end when fewer than 10 cards remain', () => {
      expect(order(study(3).onHard())).toEqual([1, 2, 0]);
    });

    it('good: moves the card 50 positions back, i.e. to the end of a short deck', () => {
      const s = study(4).onGood();
      expect(order(s)).toEqual([1, 2, 3, 0]);
      expect(s.data.cards[3]).toEqual({questionIndex: 0, hard: 0, good: 1, easy: 0});
    });

    it('good: is inserted behind 50 other cards in a long deck', () => {
      const s = study(60).onGood();
      expect(s.data.cards[50].questionIndex).toBe(0);
      expect(s.data.cards.length).toBe(60);
    });

    it('easy: removes the card from the deck', () => {
      const s = study(3).onEasy();
      expect(order(s)).toEqual([1, 2]);
      expect(s.doneCount).toBe(1);
    });

    it('a card that was rated easy before is dropped again on any rating', () => {
      const saved = [{questionIndex: 0, hard: 0, good: 0, easy: 1}, {questionIndex: 1, hard: 0, good: 0, easy: 0}];
      const s = TestStudyState.create().refresh(undefined, questions(2), saved).onHard();
      expect(order(s)).toEqual([1]);
    });

    it('accumulates counters over repeated ratings', () => {
      const s = study(1).onHard().onGood().onHard();
      expect(s.data.cards).toEqual([{questionIndex: 0, hard: 2, good: 1, easy: 0}]);
      expect(s.newCount).toBe(0);
      expect(s.progressCount).toBe(1);
    });

    it('does nothing without cards', () => {
      const s = study(0);
      expect(s.onHard()).toBe(s);
      expect(s.onGood()).toBe(s);
      expect(s.onEasy()).toBe(s);
    });

    it('does not mutate the previous state', () => {
      const s = study(3);
      s.onEasy();
      expect(order(s)).toEqual([0, 1, 2]);
    });
  });

  describe('setters', () => {
    it('sets loading and query id', () => {
      const s = TestStudyState.create().withLoading(false).withQueryId(8);
      expect(s.data.loading).toBe(false);
      expect(s.data.testId).toBe(8);
    });
  });
});
