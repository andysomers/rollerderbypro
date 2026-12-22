import {TestTools} from './test.tools';
import {TestQuestion} from '../models/learning/domain/test-question';
import {TestSubmission} from '../models/learning/domain/test-submission';

describe('TestTools', () => {
  // Question 1: answers 0 and 2 are correct. Question 2: only answer 1 is correct.
  const questions: TestQuestion[] = [
    {
      id: 1,
      testId: 1,
      question: 'Q1',
      answers: [
        {text: 'a', isCorrect: true},
        {text: 'b', isCorrect: false},
        {text: 'c', isCorrect: true}
      ]
    },
    {
      id: 2,
      testId: 1,
      question: 'Q2',
      answers: [
        {text: 'a', isCorrect: false},
        {text: 'b', isCorrect: true}
      ]
    }
  ];

  // n answers to question 2, the first `correct` of them right (answer 1), the rest wrong (answer 0).
  const submission = (n: number, correct: number): TestSubmission => ({
    userId: 1,
    isFinished: true,
    answers: Array.from({length: n}, (_, i) => ({testQuestionId: 2, answers: [i < correct ? 1 : 0]}))
  });

  describe('hasPassed', () => {
    it('fails at 69, passes at 70 and above', () => {
      expect(TestTools.hasPassed(69)).toBe(false);
      expect(TestTools.hasPassed(70)).toBe(true);
      expect(TestTools.hasPassed(100)).toBe(true);
      expect(TestTools.hasPassed(0)).toBe(false);
    });
  });

  describe('isCorrect', () => {
    it('complete mode needs exactly the correct set', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [0, 2]})).toBe(true);
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [2, 0]})).toBe(true);
    });

    it('complete mode rejects a missing correct answer', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [0]})).toBe(false);
    });

    it('complete mode rejects an extra wrong answer', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [0, 1, 2]})).toBe(false);
    });

    it('complete mode rejects an empty answer', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: []})).toBe(false);
    });

    it('partial mode accepts a subset of the correct answers', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [0]}, false)).toBe(true);
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: []}, false)).toBe(true);
    });

    it('partial mode rejects any wrong answer', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 1, answers: [0, 1]}, false)).toBe(false);
    });

    it('is false for an unknown question', () => {
      expect(TestTools.isCorrect(questions, {testQuestionId: 99, answers: [0]})).toBe(false);
      expect(TestTools.isCorrect(questions, {testQuestionId: 99, answers: [0]}, false)).toBe(false);
    });
  });

  describe('getCorrectAnswerCount', () => {
    it('is 0 without a submission', () => {
      expect(TestTools.getCorrectAnswerCount(undefined, questions)).toBe(0);
    });

    it('counts only the completely correct answers', () => {
      const s: TestSubmission = {
        userId: 1,
        isFinished: true,
        answers: [
          {testQuestionId: 1, answers: [0, 2]}, // right
          {testQuestionId: 2, answers: [0]}, // wrong
          {testQuestionId: 2, answers: [1]}, // right
          {testQuestionId: 1, answers: [0]} // incomplete
        ]
      };
      expect(TestTools.getCorrectAnswerCount(s, questions)).toBe(2);
    });
  });

  describe('getScore', () => {
    it('is 0 without a submission', () => {
      expect(TestTools.getScore(undefined, questions)).toBe(0);
    });

    it('is 0 (not NaN) for a submission without answers', () => {
      expect(TestTools.getScore(submission(0, 0), questions)).toBe(0);
    });

    it('is 100 when everything is right and 0 when everything is wrong', () => {
      expect(TestTools.getScore(submission(4, 4), questions)).toBe(100);
      expect(TestTools.getScore(submission(4, 0), questions)).toBe(0);
    });

    it('rounds to the nearest percent', () => {
      expect(TestTools.getScore(submission(3, 2), questions)).toBe(67); // 66.67
      expect(TestTools.getScore(submission(6, 1), questions)).toBe(17); // 16.67
      expect(TestTools.getScore(submission(8, 5), questions)).toBe(63); // 62.5 rounds up
    });

    it('gives exactly 70 for 7 of 10 and 69 for 69 of 100, which decides pass or fail', () => {
      const seven = TestTools.getScore(submission(10, 7), questions);
      const sixtyNine = TestTools.getScore(submission(100, 69), questions);
      expect(seven).toBe(70);
      expect(TestTools.hasPassed(seven)).toBe(true);
      expect(sixtyNine).toBe(69);
      expect(TestTools.hasPassed(sixtyNine)).toBe(false);
    });
  });

  describe('hasMultipleAnswers', () => {
    it('is true only with more than one correct answer', () => {
      expect(TestTools.hasMultipleAnswers(questions[0])).toBe(true);
      expect(TestTools.hasMultipleAnswers(questions[1])).toBe(false);
      expect(TestTools.hasMultipleAnswers(undefined)).toBe(false);
    });
  });

  describe('findAnswerIndex', () => {
    it('finds the index by text and returns -1 when missing', () => {
      const answers = [
        {text: 'x', isCorrect: false},
        {text: 'y', isCorrect: true}
      ];
      expect(TestTools.findAnswerIndex(answers, 'y')).toBe(1);
      expect(TestTools.findAnswerIndex(answers, 'z')).toBe(-1);
      expect(TestTools.findAnswerIndex([], 'x')).toBe(-1);
    });
  });

  describe('toShuffledAnswers / shuffleAnswers', () => {
    it('places answer i at newIndices[i]', () => {
      const answers = [
        {text: 'a', isCorrect: true},
        {text: 'b', isCorrect: false},
        {text: 'c', isCorrect: false}
      ];
      const result = TestTools.toShuffledAnswers(answers, [2, 0, 1]);
      expect(result.map(a => a.text)).toEqual(['b', 'c', 'a']);
    });

    it('shuffleAnswers returns a permutation of 0..n-1', () => {
      const answers = Array.from({length: 6}, (_, i) => ({text: `${i}`, isCorrect: false}));
      const indices = TestTools.shuffleAnswers(answers);
      expect([...indices].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(TestTools.shuffleAnswers([])).toEqual([]);
    });
  });
});
