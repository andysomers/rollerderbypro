import {Test} from "../../models/learning/domain/test";
import {TestQuestion} from "../../models/learning/domain/test-question";
import {Objects} from "../../tools/objects";
import {TestTools} from "../../tools/test.tools";
import {TestSubmission} from "../../models/learning/domain/test-submission";
import {TestQuestionAnswer} from "../../models/learning/domain/test-question-answer";
import {TestAnswer} from "../../models/learning/domain/test-answer";
import {TestType} from "../../models/learning/domain/test-type";

export interface CardData {
  question: TestQuestion;
  answer: TestAnswer;
  shuffledIndices: number[]; // e.g. [1, 2, 0] -> original answer index 1 is now at index 0
}

export interface TestSubmissionData {
  testId?: number;
  test?: Test;
  submissionId?: number;
  submission?: TestSubmission;
  questions: TestQuestion[];
  cards: CardData[];
  userDisplayName?: string;
  cardIndex: number;
  question: string;
  answer: string;
  loading: boolean;
  finished: boolean;
  showSummary: boolean;
  canManage: boolean;
}

export class TestSubmissionState {

  readonly data: TestSubmissionData;

  constructor(data: TestSubmissionData) {
    this.data = data;
  }

  public static create(): TestSubmissionState {
    return new TestSubmissionState({
      testId: undefined,
      test: undefined,
      submissionId: undefined,
      submission: undefined,
      questions: [],
      cards: [],
      cardIndex: 0,
      question: '',
      answer: '',
      loading: true,
      finished: false,
      showSummary: false,
      canManage: false,
    });
  }

  public get finishButtonText(): string {
    if (this.data.finished) {
      return 'Summary';
    } else if (this.data.test?.type === TestType.PRACTICE) {
      return 'Finish';
    }
    return 'Submit';
  }

  public get editText(): string {
    const type = this.data.test?.type ?? 'none';
    switch (type) {
      case TestType.MANDATORY:
      case TestType.TEST:
        return 'Fill in';
      case TestType.PRACTICE:
        return 'Practice';
    }
    return '?';
  }

  public get showSummary(): boolean {
    return this.data.showSummary;
  }

  public get currentCard(): CardData | undefined {
    return this.data.cardIndex < this.data.cards.length
      ? this.data.cards[this.data.cardIndex]
      : undefined;
  }

  public get currentQuestion(): TestQuestion | undefined {
    return this.currentCard?.question;
  }

  public get currentQuestionText(): string {
    return this.currentQuestion ? this.currentQuestion.question : '';
  }

  public get currentRationaleText(): string {
    return this.currentQuestion ? this.currentQuestion.rationale! : '';
  }

  public get shuffledAnswers(): TestQuestionAnswer[] {
    const currentCard = this.currentCard;
    return currentCard ? TestTools.toShuffledAnswers(currentCard.question.answers, currentCard.shuffledIndices) : [];
  }

  public get hasMultipleAnswers(): boolean {
    const currentQuestion = this.currentQuestion;
    return TestTools.hasMultipleAnswers(currentQuestion);
  }

  public isAnswerSelected(answer: TestQuestionAnswer): boolean {
    const currentCard = this.currentCard;
    if (!currentCard || currentCard.answer.answers.length === 0) {
      return false;
    }
    const indices = currentCard.answer.answers;
    return indices.includes(currentCard.question.answers.indexOf(answer));
  }

  public showRationale(): boolean {
    const currentCard = this.currentCard;
    if (!currentCard || this.data.test?.type !== TestType.PRACTICE) {
      return false;
    }
    const rationale = currentCard.question.rationale;
    if (Objects.isNull(rationale)) {
      return false;
    }
    return TestTools.isCorrect([currentCard.question], currentCard.answer) || this.hasMistakes(false);
  }

  public showAsCorrectAnswer(answer: TestQuestionAnswer): boolean {
    if (!this.canViewCorrectAnswers()) {
      return false;
    }
    const isFinished = !!this.data.submission?.isFinished;
    const hasMistakes = this.hasMistakes(isFinished);
    const hasAnswered = this.hasAnswered;
    const isAnswerSelected = this.isAnswerSelected(answer);
    const isShowAnswersAllowed = this.data.test?.type === TestType.PRACTICE || isFinished;
    return ((isAnswerSelected && !hasMistakes) || (hasAnswered && hasMistakes)) && answer.isCorrect && isShowAnswersAllowed;
  }

  public showAsWrongAnswer(answer: TestQuestionAnswer): boolean {
    if (!this.canViewCorrectAnswers()) {
      return false;
    }
    const isFinished = !!this.data.submission?.isFinished;
    const isShowAnswersAllowed = this.data.test?.type === TestType.PRACTICE || isFinished;
    return this.isAnswerSelected(answer) && this.hasMistakes(false) && !answer.isCorrect && isShowAnswersAllowed;
  }

  private canViewCorrectAnswers(): boolean {
    const testType = this.data.test?.type ?? TestType.NONE;
    if (testType !== TestType.MANDATORY && testType !== TestType.TEST) {
      return true;
    } else if (this.data.canManage) {
      return true;
    } else if (this.data.submission?.isFinished && TestTools.hasPassed(TestTools.getScore(this.data.submission, this.data.questions))) {
      return true;
    }
    return false;
  }

  private hasMistakes(completeAnswer: boolean): boolean {
    const currentCard = this.currentCard;
    if (!currentCard) {
      return false;
    }
    return !TestTools.isCorrect([currentCard.question], currentCard.answer, completeAnswer);
  }

  public get scoreTitle(): string {
    const userDisplayName = this.data.userDisplayName;
    if (Objects.isNull(userDisplayName)) {
      return 'Score:';
    }
    return `${userDisplayName}'s score:`;
  }

  public get score(): number {
    return TestTools.getScore(this.data.submission, this.data.questions);
  }

  public get scoreSlogan(): string {
    const score = this.score;
    if (score === 100) {
      return 'Perfect!';
    } else if (score >= 90) {
      return 'Excellent!';
    } else if (score >= 70) {
      return 'Well done!';
    } else if (score >= 30) {
      return 'Keep practicing! (70% to pass)';
    }
    return 'Better luck next time! (70% to pass)';
  }

  public get hasAnswered(): boolean {
    const currentCard = this.currentCard;
    return !!currentCard && currentCard.answer.answers.length > 0;
  }

  public get canGoNext(): boolean {
    const currentCard = this.currentCard;
    if (!currentCard) {
      return false;
    }
    if (this.data.test?.type === TestType.PRACTICE) {
      return (this.hasAnswered && this.hasMistakes(false)) || !this.hasMistakes(true);
    }
    return this.hasAnswered;
  }

  public refresh(
    userId: number,
    currentUserDisplayName: string,
    test: Test | undefined,
    questions: TestQuestion[],
    cards: CardData[] | undefined,
    submission: TestSubmission | undefined,
  ): TestSubmissionState {
    userId = Objects.isNull(submission) ? userId : submission!.userId;
    const userDisplayName = Objects.isNull(submission)
      ? currentUserDisplayName
      : submission!.userDisplayName || currentUserDisplayName;
    return new TestSubmissionState({
      ...this.data,
      test: test,
      questions: questions.sort((a, b) => a.question.localeCompare(b.question)),
      loading: false,
      userDisplayName: userDisplayName,
    }).start(cards, submission);
  }

  public withLoading(loading: boolean): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      loading: loading,
    });
  }

  public withCanManage(canManage: boolean): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      canManage: canManage,
    });
  }

  private start(cards: CardData[] | undefined, submission?: TestSubmission): TestSubmissionState {
    // Load submitted results
    if (!Objects.isNull(submission)) {
      cards = this.data.questions.map((question) => {
        const answer = submission!.answers.find(answer => answer.testQuestionId === question.id);
        return {
          question: question,
          answer: answer || {testQuestionId: question.id, answers: []},
          shuffledIndices: TestTools.shuffleAnswers(question.answers),
        };
      });
      return new TestSubmissionState({
        ...this.data,
        cards: cards,
        cardIndex: cards.length,
        finished: true,
        showSummary: true,
        submission: submission,
      });
    }

    // Load persisted progress
    return new TestSubmissionState({
      ...this.data,
      cards: this.validateCards(cards) ? cards! : this.newCards(this.data.questions),
    }).goToFirstEmptyQuestion();
  }

  public reset(): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      cards: this.newCards(this.data.questions),
    }).goToFirstEmptyQuestion(0);
  }

  public finish(submission: TestSubmission): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      submission: submission,
      finished: true,
      showSummary: true,
    }).goTo(this.data.cards.length);
  }

  public withQueryIds(testId?: number, testSubmissionId?: number): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      testId: testId,
      submissionId: testSubmissionId,
    });
  }

  public withAnswer(answer: TestQuestionAnswer): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      cards: this.data.cards.map((card, index) => {
        if (index === this.data.cardIndex) {
          const answerIndex = TestTools.findAnswerIndex(card.question.answers, answer.text);
          return {
            ...card,
            answer: {
              testQuestionId: card.answer.testQuestionId,
              answers: this.toggleAnswer(card, answerIndex),
            },
          };
        }
        return card;
      }),
    });
  }

  private goToFirstEmptyQuestion(startIndex: number = 0): TestSubmissionState {
    const index = this.data.cards.findIndex(card => card.answer.answers.length === 0);
    return this.goTo(index >= 0 ? index : startIndex);
  }

  public goTo(cardIndex: number): TestSubmissionState {
    return new TestSubmissionState({
      ...this.data,
      cardIndex: cardIndex >= 0 && cardIndex <= this.data.cards.length ? cardIndex : this.data.cardIndex,
      showSummary: this.data.finished && cardIndex === this.data.cards.length,
    });
  }

  private validateCards(candidates: CardData[] | undefined): boolean {
    return !!candidates && candidates.length > 0 && candidates.filter(card => {
      const hasProperties = card && card.hasOwnProperty('question') && card.hasOwnProperty('answer') && card.hasOwnProperty('shuffledIndices');
      if (!hasProperties) {
        return false;
      }
      const isQuestionValid = card.question.hasOwnProperty('question') && card.question.hasOwnProperty('answers');
      const isAnswerValid = card.answer.hasOwnProperty('testQuestionId') && card.answer.hasOwnProperty('answers');
      const isShuffledAnswersValid = Array.isArray(card.shuffledIndices);
      return isQuestionValid && isAnswerValid && isShuffledAnswersValid;
    }).length === candidates.length;
  }

  private newCards(questions: TestQuestion[]): CardData[] {
    return Objects.shuffle(questions.map((question) => ({
      question: question,
      answer: {testQuestionId: question.id, answers: []},
      shuffledIndices: TestTools.shuffleAnswers(question.answers),
    })));
  }

  public toSubmission(userId: number): TestSubmission {
    const answers = this.data.cards.map(card => card.answer);
    return {
      id: this.data.submission?.id,
      testId: this.data.testId!,
      userId: userId,
      isFinished: true,
      answers: answers,
    };
  }

  private toggleAnswer(card: CardData, index: number): number[] {
    const answers = card.answer.answers;
    const hasMultipleAnswers = TestTools.hasMultipleAnswers(card.question);
    if (answers.includes(index)) {
      return answers.filter(i => i !== index);
    }
    return hasMultipleAnswers ? [...answers, index].sort() : [index];
  }
}
