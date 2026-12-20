import {TestQuestion} from '../models/learning/domain/test-question';
import {TestSubmission} from '../models/learning/domain/test-submission';
import {TestAnswer} from '../models/learning/domain/test-answer';
import {TestQuestionAnswer} from '../models/learning/domain/test-question-answer';

export class TestTools {
  public static readonly PASSING_SCORE = 70;

  public static hasPassed(score: number): boolean {
    return score >= TestTools.PASSING_SCORE;
  }

  public static getScore(submission: TestSubmission | undefined, questions: TestQuestion[]): number {
    const correctAnswers = TestTools.getCorrectAnswerCount(submission, questions);
    const totalAnswers = submission?.answers?.length || 0;
    return totalAnswers > 0 ? Math.round((correctAnswers / totalAnswers) * 100) : 0;
  }

  public static getCorrectAnswerCount(submission: TestSubmission | undefined, questions: TestQuestion[]): number {
    if (!submission) {
      return 0;
    }
    return submission.answers.filter(answer => TestTools.isCorrect(questions, answer)).length;
  }

  public static isCorrect(questions: TestQuestion[], candidate: TestAnswer, completeAnswer: boolean = true): boolean {
    const question = questions.find(question => question.id === candidate.testQuestionId);
    if (!question) {
      return false;
    }
    for (let i = 0; i < question.answers.length; i++) {
      const hasAnswersAsCorrect = candidate.answers.includes(i);
      const isAnswerCorrect = question.answers[i].isCorrect;
      if (!completeAnswer && hasAnswersAsCorrect && !isAnswerCorrect) {
        return false;
      }
      if (completeAnswer && hasAnswersAsCorrect !== isAnswerCorrect) {
        return false;
      }
    }
    return true;
  }

  public static findAnswerIndex(answers: TestQuestionAnswer[], candidate: string): number {
    for (let i = 0; i < answers.length; i++) {
      if (answers[i].text === candidate) {
        return i;
      }
    }
    return -1;
  }

  public static toShuffledAnswers(answers: TestQuestionAnswer[], newIndices: number[]): TestQuestionAnswer[] {
    const shuffledAnswers: TestQuestionAnswer[] = [];
    for (let i = 0; i < answers.length; i++) {
      shuffledAnswers[newIndices[i]] = answers[i];
    }
    return shuffledAnswers;
  }

  public static shuffleAnswers(answers: TestQuestionAnswer[]): number[] {
    const indices = Array.from(Array(answers.length).keys());
    for (let i = indices.length - 1; i > 0; i--) {
      const randArray = new Uint32Array(1);
      crypto.getRandomValues(randArray);
      const j = randArray[0] % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }

  public static hasMultipleAnswers(question?: TestQuestion): boolean {
    return question ? question.answers.filter(answer => answer.isCorrect).length > 1 : false;
  }
}
