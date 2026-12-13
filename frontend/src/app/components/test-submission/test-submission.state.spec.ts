import {TestSubmissionState} from './test-submission.state';
import {TestType} from '../../models/learning/domain/test-type';

describe('TestSubmissionState', () => {
  function q(id: number, text: string, correct: boolean[], rationale?: string): any {
    return {id, testId: 1, question: text, rationale, answers: correct.map((isCorrect, i) => ({text: `${text}-a${i}`, isCorrect}))};
  }

  function card(question: any, answers: number[] = [], shuffled?: number[]): any {
    return {
      question,
      answer: {testQuestionId: question.id, answers},
      shuffledIndices: shuffled ?? question.answers.map((_: any, i: number) => i),
    };
  }

  function sub(answers: any[], over: any = {}): any {
    return {id: 9, testId: 1, userId: 4, userDisplayName: 'Sub User', isFinished: true, answers, ...over};
  }

  const test = (type: TestType): any => ({id: 1, type});

  /** A state with the given type, questions and cards, mid-test (no submission). */
  function inProgress(type: TestType, cards: any[], cardIndex = 0): TestSubmissionState {
    return new TestSubmissionState({
      ...TestSubmissionState.create().data,
      test: test(type),
      questions: cards.map(c => c.question),
      cards,
      cardIndex,
      loading: false,
    });
  }

  describe('texts', () => {
    it('finish button depends on finished state and type', () => {
      const s = TestSubmissionState.create();
      expect(inProgress(TestType.TEST, []).finishButtonText).toBe('Submit');
      expect(inProgress(TestType.PRACTICE, []).finishButtonText).toBe('Finish');
      expect(new TestSubmissionState({...s.data, finished: true}).finishButtonText).toBe('Summary');
      expect(s.finishButtonText).toBe('Submit');
    });

    it('edit text depends on the type', () => {
      expect(inProgress(TestType.TEST, []).editText).toBe('Fill in');
      expect(inProgress(TestType.MANDATORY, []).editText).toBe('Fill in');
      expect(inProgress(TestType.PRACTICE, []).editText).toBe('Practice');
      expect(inProgress(TestType.NONE, []).editText).toBe('?');
      expect(TestSubmissionState.create().editText).toBe('?');
    });

    it('score title includes the user name when known', () => {
      const s = TestSubmissionState.create();
      expect(s.scoreTitle).toBe('Score:');
      expect(new TestSubmissionState({...s.data, userDisplayName: 'Ann'}).scoreTitle).toBe("Ann's score:");
    });
  });

  describe('score', () => {
    /** `correct` right answers out of `total` answered questions. */
    function scored(correct: number, total: number): TestSubmissionState {
      const questions: any[] = [];
      const answers: any[] = [];
      for (let i = 0; i < total; i++) {
        questions.push(q(i + 1, `q${i}`, [true, false]));
        answers.push({testQuestionId: i + 1, answers: i < correct ? [0] : [1]});
      }
      return new TestSubmissionState({...TestSubmissionState.create().data, questions, submission: sub(answers)});
    }

    it('is the rounded percentage of correct answers', () => {
      expect(scored(1, 3).score).toBe(33);
      expect(scored(2, 3).score).toBe(67);
      expect(scored(5, 8).score).toBe(63);
    });

    it('is 0 without a submission', () => {
      expect(TestSubmissionState.create().score).toBe(0);
    });

    it('is 0 for a submission without answers', () => {
      expect(scored(0, 0).score).toBe(0);
    });

    it('slogan: perfect only at exactly 100', () => {
      expect(scored(100, 100).scoreSlogan).toBe('Perfect!');
      expect(scored(99, 100).scoreSlogan).toBe('Excellent!');
    });

    it('slogan: excellent from 90, well done from 70', () => {
      expect(scored(90, 100).scoreSlogan).toBe('Excellent!');
      expect(scored(89, 100).scoreSlogan).toBe('Well done!');
      expect(scored(70, 100).scoreSlogan).toBe('Well done!');
      expect(scored(69, 100).scoreSlogan).toBe('Keep practicing! (70% to pass)');
    });

    it('slogan: keep practicing from 30, otherwise better luck', () => {
      expect(scored(30, 100).scoreSlogan).toBe('Keep practicing! (70% to pass)');
      expect(scored(29, 100).scoreSlogan).toBe('Better luck next time! (70% to pass)');
      expect(scored(0, 5).scoreSlogan).toBe('Better luck next time! (70% to pass)');
    });
  });

  describe('current card', () => {
    const q1 = q(1, 'a', [true, false, false]);
    const q2 = q(2, 'b', [true, true]);

    it('exposes question text and the shuffled answers of the current card', () => {
      const s = inProgress(TestType.TEST, [card(q1, [], [2, 0, 1]), card(q2)]);
      expect(s.currentQuestion).toBe(q1);
      expect(s.currentQuestionText).toBe('a');
      // original index 0 is now at 2, 1 at 0, 2 at 1
      expect(s.shuffledAnswers.map(a => a.text)).toEqual(['a-a1', 'a-a2', 'a-a0']);
    });

    it('has nothing when the index is past the last card', () => {
      const s = inProgress(TestType.TEST, [card(q1)], 1);
      expect(s.currentCard).toBeUndefined();
      expect(s.currentQuestion).toBeUndefined();
      expect(s.currentQuestionText).toBe('');
      expect(s.currentRationaleText).toBe('');
      expect(s.shuffledAnswers).toEqual([]);
      expect(s.hasAnswered).toBe(false);
      expect(s.canGoNext).toBe(false);
    });

    it('knows whether the question has multiple correct answers', () => {
      expect(inProgress(TestType.TEST, [card(q1), card(q2)], 0).hasMultipleAnswers).toBe(false);
      expect(inProgress(TestType.TEST, [card(q1), card(q2)], 1).hasMultipleAnswers).toBe(true);
    });

    it('reports the rationale text', () => {
      expect(inProgress(TestType.TEST, [card(q(3, 'c', [true], 'because'))]).currentRationaleText).toBe('because');
    });

    it('detects selected answers by the original index', () => {
      const s = inProgress(TestType.TEST, [card(q1, [1], [2, 0, 1])]);
      expect(s.isAnswerSelected(q1.answers[1])).toBe(true);
      expect(s.isAnswerSelected(q1.answers[0])).toBe(false);
    });

    it('has no selected answer when nothing is answered or there is no card', () => {
      expect(inProgress(TestType.TEST, [card(q1)]).isAnswerSelected(q1.answers[0])).toBe(false);
      expect(inProgress(TestType.TEST, []).isAnswerSelected(q1.answers[0])).toBe(false);
    });
  });

  describe('withAnswer', () => {
    const single = q(1, 'single', [true, false, false]);
    const multi = q(2, 'multi', [true, true, false]);

    it('replaces the selection for a single-answer question', () => {
      let s = inProgress(TestType.TEST, [card(single)]);
      s = s.withAnswer(single.answers[1]);
      expect(s.currentCard!.answer.answers).toEqual([1]);
      s = s.withAnswer(single.answers[2]);
      expect(s.currentCard!.answer.answers).toEqual([2]);
    });

    it('deselects an already selected answer', () => {
      const s = inProgress(TestType.TEST, [card(single, [1])]).withAnswer(single.answers[1]);
      expect(s.currentCard!.answer.answers).toEqual([]);
      expect(s.hasAnswered).toBe(false);
    });

    it('adds to the selection for a multi-answer question, kept sorted', () => {
      let s = inProgress(TestType.TEST, [card(multi)]);
      s = s.withAnswer(multi.answers[1]).withAnswer(multi.answers[0]);
      expect(s.currentCard!.answer.answers).toEqual([0, 1]);
      s = s.withAnswer(multi.answers[0]);
      expect(s.currentCard!.answer.answers).toEqual([1]);
    });

    it('changes only the current card', () => {
      const s = inProgress(TestType.TEST, [card(single), card(multi)], 1).withAnswer(multi.answers[0]);
      expect(s.data.cards[0].answer.answers).toEqual([]);
      expect(s.data.cards[1].answer.answers).toEqual([0]);
    });

    it('does not mutate the previous state', () => {
      const before = inProgress(TestType.TEST, [card(single)]);
      before.withAnswer(single.answers[0]);
      expect(before.data.cards[0].answer.answers).toEqual([]);
    });
  });

  describe('canGoNext', () => {
    const multi = q(1, 'multi', [true, true, false]);

    it('needs an answer for tests', () => {
      expect(inProgress(TestType.TEST, [card(multi)]).canGoNext).toBe(false);
      expect(inProgress(TestType.TEST, [card(multi, [2])]).canGoNext).toBe(true);
    });

    it('in practice: allowed when the answer is fully correct', () => {
      expect(inProgress(TestType.PRACTICE, [card(multi, [0, 1])]).canGoNext).toBe(true);
    });

    it('in practice: allowed when an answer is wrong', () => {
      expect(inProgress(TestType.PRACTICE, [card(multi, [0, 2])]).canGoNext).toBe(true);
    });

    it('in practice: blocked when correct so far but incomplete, and when empty', () => {
      expect(inProgress(TestType.PRACTICE, [card(multi, [0])]).canGoNext).toBe(false);
      expect(inProgress(TestType.PRACTICE, [card(multi, [])]).canGoNext).toBe(false);
    });
  });

  describe('rationale and correct/wrong marking', () => {
    const question = q(1, 'm', [true, true, false], 'because');

    it('shows the rationale in practice once answered correctly or wrongly', () => {
      expect(inProgress(TestType.PRACTICE, [card(question, [0, 1])]).showRationale()).toBe(true);
      expect(inProgress(TestType.PRACTICE, [card(question, [2])]).showRationale()).toBe(true);
    });

    it('does not show the rationale for an incomplete but correct-so-far answer', () => {
      expect(inProgress(TestType.PRACTICE, [card(question, [0])]).showRationale()).toBe(false);
    });

    it('does not show the rationale outside practice, without a rationale, or without a card', () => {
      expect(inProgress(TestType.TEST, [card(question, [0, 1])]).showRationale()).toBe(false);
      expect(inProgress(TestType.PRACTICE, [card(q(2, 'n', [true]), [0])]).showRationale()).toBe(false);
      expect(inProgress(TestType.PRACTICE, []).showRationale()).toBe(false);
    });

    it('practice: marks a selected correct answer as correct and nothing as wrong', () => {
      const s = inProgress(TestType.PRACTICE, [card(question, [0])]);
      expect(s.showAsCorrectAnswer(question.answers[0])).toBe(true);
      expect(s.showAsCorrectAnswer(question.answers[1])).toBe(false);
      expect(s.showAsWrongAnswer(question.answers[0])).toBe(false);
    });

    it('practice: after a mistake reveals all correct answers and marks the wrong one', () => {
      const s = inProgress(TestType.PRACTICE, [card(question, [2])]);
      expect(s.showAsCorrectAnswer(question.answers[0])).toBe(true);
      expect(s.showAsCorrectAnswer(question.answers[1])).toBe(true);
      expect(s.showAsCorrectAnswer(question.answers[2])).toBe(false);
      expect(s.showAsWrongAnswer(question.answers[2])).toBe(true);
      expect(s.showAsWrongAnswer(question.answers[0])).toBe(false);
    });

    it('practice: marks nothing before answering', () => {
      const s = inProgress(TestType.PRACTICE, [card(question, [])]);
      expect(s.showAsCorrectAnswer(question.answers[0])).toBe(false);
      expect(s.showAsWrongAnswer(question.answers[2])).toBe(false);
    });

    function finishedTest(type: TestType, score: 'pass' | 'fail', canManage: boolean, isFinished = true): TestSubmissionState {
      const one = q(1, 'one', [true, false]);
      const two = q(2, 'two', [true, false]);
      const answers = score === 'pass'
        ? [{testQuestionId: 1, answers: [0]}, {testQuestionId: 2, answers: [0]}]
        : [{testQuestionId: 1, answers: [1]}, {testQuestionId: 2, answers: [1]}];
      return new TestSubmissionState({
        ...TestSubmissionState.create().data,
        test: test(type),
        questions: [one, two],
        cards: [card(one, answers[0].answers), card(two, answers[1].answers)],
        cardIndex: 0,
        submission: sub(answers, {isFinished}),
        canManage,
      });
    }

    it('graded test: hides correct answers from a user who failed', () => {
      const s = finishedTest(TestType.TEST, 'fail', false);
      expect(s.showAsCorrectAnswer(s.currentQuestion!.answers[0])).toBe(false);
      expect(s.showAsWrongAnswer(s.currentQuestion!.answers[1])).toBe(false);
    });

    it('graded test: shows answers to a user who passed after finishing', () => {
      const s = finishedTest(TestType.MANDATORY, 'pass', false);
      expect(s.showAsCorrectAnswer(s.currentQuestion!.answers[0])).toBe(true);
    });

    it('graded test: managers see answers once the submission is finished', () => {
      const s = finishedTest(TestType.TEST, 'fail', true);
      expect(s.showAsCorrectAnswer(s.data.cards[0].question.answers[0])).toBe(true);
      expect(s.showAsWrongAnswer(s.data.cards[0].question.answers[1])).toBe(true);
    });

    it('graded test: managers see no answers while it is not finished', () => {
      const s = finishedTest(TestType.TEST, 'fail', true, false);
      expect(s.showAsCorrectAnswer(s.data.cards[0].question.answers[0])).toBe(false);
      expect(s.showAsWrongAnswer(s.data.cards[0].question.answers[1])).toBe(false);
    });
  });

  describe('refresh', () => {
    const b = q(2, 'Banana', [true, false]);
    const a = q(1, 'apple', [true, false]);
    const c = q(3, 'Cherry', [true, false]);

    it('sorts questions by text', () => {
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [b, c, a], undefined, undefined);
      expect(s.data.questions.map(x => x.id)).toEqual([1, 2, 3]);
      expect(s.data.loading).toBe(false);
    });

    it('starts a new attempt with shuffled cards, all unanswered, at the first card', () => {
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b, c], undefined, undefined);
      expect(s.data.cards.map(x => x.question.id).sort()).toEqual([1, 2, 3]);
      expect(s.data.cards.every(x => x.answer.answers.length === 0)).toBe(true);
      expect(s.data.cards.every(x => [...x.shuffledIndices].sort().join() === '0,1')).toBe(true);
      expect(s.data.cardIndex).toBe(0);
      expect(s.data.finished).toBe(false);
      expect(s.data.userDisplayName).toBe('Me');
    });

    it('resumes persisted progress at the first unanswered card', () => {
      const saved = [card(a, [0]), card(b, [1]), card(c, [])];
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b, c], saved, undefined);
      expect(s.data.cards).toBe(saved);
      expect(s.data.cardIndex).toBe(2);
    });

    it('stays at the first card when all persisted cards are answered', () => {
      const saved = [card(a, [0]), card(b, [1])];
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b], saved, undefined);
      expect(s.data.cardIndex).toBe(0);
    });

    it('discards malformed persisted cards and starts new ones', () => {
      const bad: any[] = [{question: a, answer: {testQuestionId: 1, answers: []}}];
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b], bad, undefined);
      expect(s.data.cards.length).toBe(2);
      expect(s.data.cards).not.toBe(bad);
    });

    it('discards an empty persisted list', () => {
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b], [], undefined);
      expect(s.data.cards.length).toBe(2);
    });

    it('discards persisted cards when one is malformed among valid ones', () => {
      const bad: any[] = [card(a, [0]), {question: b, answer: {testQuestionId: 2, answers: []}, shuffledIndices: 'x'}];
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a, b], bad, undefined);
      expect(s.data.cards).not.toBe(bad);
      expect(s.data.cards.every(x => x.answer.answers.length === 0)).toBe(true);
    });

    it('shows a stored submission as finished summary with its answers per question', () => {
      const submission = sub([{testQuestionId: 1, answers: [0]}], {userDisplayName: 'Sub User'});
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [b, a], undefined, submission);
      expect(s.data.finished).toBe(true);
      expect(s.data.showSummary).toBe(true);
      expect(s.showSummary).toBe(true);
      expect(s.data.submission).toBe(submission);
      expect(s.data.cards.map(x => x.question.id)).toEqual([1, 2]);
      expect(s.data.cards[0].answer.answers).toEqual([0]);
      // question 2 was not answered: empty answer
      expect(s.data.cards[1].answer).toEqual({testQuestionId: 2, answers: []});
      expect(s.data.cardIndex).toBe(2);
      expect(s.data.userDisplayName).toBe('Sub User');
    });

    it('falls back to the current user name when the submission has none', () => {
      const submission = sub([], {userDisplayName: ''});
      const s = TestSubmissionState.create().refresh(1, 'Me', test(TestType.TEST), [a], undefined, submission);
      expect(s.data.userDisplayName).toBe('Me');
    });
  });

  describe('navigation', () => {
    const q1 = q(1, 'a', [true]);
    const q2 = q(2, 'b', [true]);
    const q3 = q(3, 'c', [true]);
    const cards = () => [card(q1), card(q2), card(q3)];

    it('goes to a valid card', () => {
      expect(inProgress(TestType.TEST, cards()).goTo(2).data.cardIndex).toBe(2);
    });

    it('ignores indices out of range', () => {
      const s = inProgress(TestType.TEST, cards(), 1);
      expect(s.goTo(-1).data.cardIndex).toBe(1);
      expect(s.goTo(4).data.cardIndex).toBe(1);
    });

    it('allows going one past the last card', () => {
      expect(inProgress(TestType.TEST, cards()).goTo(3).data.cardIndex).toBe(3);
    });

    it('shows the summary only when finished and past the last card', () => {
      const open = inProgress(TestType.TEST, cards());
      expect(open.goTo(3).data.showSummary).toBe(false);
      const done = new TestSubmissionState({...open.data, finished: true});
      expect(done.goTo(3).data.showSummary).toBe(true);
      expect(done.goTo(1).data.showSummary).toBe(false);
    });

    it('finish stores the submission and moves to the summary', () => {
      const submission = sub([]);
      const s = inProgress(TestType.TEST, cards(), 1).finish(submission);
      expect(s.data.finished).toBe(true);
      expect(s.data.showSummary).toBe(true);
      expect(s.data.submission).toBe(submission);
      expect(s.data.cardIndex).toBe(3);
    });

    it('reset clears the answers, goes to the first card and keeps all questions', () => {
      const s = inProgress(TestType.TEST, [card(q1, [0]), card(q2, [0]), card(q3, [0])], 2).reset();
      expect(s.data.cards.map(x => x.question.id).sort()).toEqual([1, 2, 3]);
      expect(s.data.cards.every(x => x.answer.answers.length === 0)).toBe(true);
      expect(s.data.cardIndex).toBe(0);
    });
  });

  describe('toSubmission', () => {
    it('collects the answers of all cards for the given user and test', () => {
      const q1 = q(1, 'a', [true, false]);
      const q2 = q(2, 'b', [true, false]);
      const s = inProgress(TestType.TEST, [card(q1, [0]), card(q2, [1])]).withQueryIds(5, 6);
      expect(s.toSubmission(77)).toEqual({
        id: undefined,
        testId: 5,
        userId: 77,
        isFinished: true,
        answers: [{testQuestionId: 1, answers: [0]}, {testQuestionId: 2, answers: [1]}],
      });
    });

    it('keeps the id of an existing submission', () => {
      const s = new TestSubmissionState({
        ...inProgress(TestType.TEST, []).data, testId: 1, submission: sub([], {id: 31}),
      });
      expect(s.toSubmission(1).id).toBe(31);
    });
  });

  describe('simple setters', () => {
    it('sets query ids, loading and canManage', () => {
      const s = TestSubmissionState.create().withQueryIds(3, 4).withLoading(false).withCanManage(true);
      expect(s.data.testId).toBe(3);
      expect(s.data.submissionId).toBe(4);
      expect(s.data.loading).toBe(false);
      expect(s.data.canManage).toBe(true);
    });
  });
});
