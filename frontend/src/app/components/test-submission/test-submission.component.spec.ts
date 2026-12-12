import {TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {TestSubmissionComponent} from './test-submission.component';
import {MarkdownPipe} from '../../pipes/markdown.pipe';
import {TestService} from '../../services/test.service';
import {TestQuestionService} from '../../services/test-question.service';
import {TestSubmissionService} from '../../services/test-submission.service';
import {SessionService} from '../../services/session.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {Test} from '../../models/learning/domain/test';
import {TestQuestion} from '../../models/learning/domain/test-question';
import {TestSubmission} from '../../models/learning/domain/test-submission';
import {TestType} from '../../models/learning/domain/test-type';
import {Scope} from '../../models/scope';
import {DialogOptions} from '../../models/dialog-options';

const TEST_ID = 3;
const USER_ID = 5;

// Two single-answer questions and one "choose all that apply" question. Every answer text is
// unique, so a test can click an answer by its text, whatever order the cards were shuffled in.
const QUESTIONS: TestQuestion[] = [
  {
    id: 11, testId: TEST_ID,
    question: 'Who can score points?',
    rationale: 'Only the jammer scores.',
    answers: [
      {text: 'Jammer', isCorrect: true},
      {text: 'Pivot', isCorrect: false},
      {text: 'Referee', isCorrect: false},
    ],
  },
  {
    id: 12, testId: TEST_ID,
    question: 'How long is a jam at most?',
    rationale: 'A jam lasts up to two minutes.',
    answers: [
      {text: 'Two minutes', isCorrect: true},
      {text: 'One minute', isCorrect: false},
    ],
  },
  {
    id: 13, testId: TEST_ID,
    question: 'Which skaters can block?',
    rationale: 'Blockers and the pivot form the pack.',
    answers: [
      {text: 'Blocker', isCorrect: true},
      {text: 'Pivot skater', isCorrect: true},
      {text: 'Bench coach', isCorrect: false},
    ],
  },
];

const CORRECT: Record<string, string[]> = {
  'Who can score points?': ['Jammer'],
  'How long is a jam at most?': ['Two minutes'],
  'Which skaters can block?': ['Blocker', 'Pivot skater'],
};
const WRONG: Record<string, string[]> = {
  'Who can score points?': ['Referee'],
  'How long is a jam at most?': ['One minute'],
  'Which skaters can block?': ['Bench coach'],
};

function test(type: TestType): Test {
  return {
    id: TEST_ID,
    displayName: 'Rules basics',
    description: '',
    category: undefined as any,
    difficulty: undefined as any,
    type,
    isStudySession: false,
    deadline: '',
    isPublic: false,
    tenantIds: [],
  };
}

function questions(): TestQuestion[] {
  return QUESTIONS.map(q => ({...q, answers: q.answers.map(a => ({...a}))}));
}

describe('Taking a test', () => {
  let testService: any;
  let testQuestionService: any;
  let testSubmissionService: any;
  let session: any;
  let router: any;
  let route: any;
  let canManage: boolean;

  function open(type: TestType, submissionId?: number) {
    testService.oneById.mockReturnValue(of(test(type)));
    const params = convertToParamMap(
      submissionId ? {testId: '' + TEST_ID, submissionId: '' + submissionId} : {testId: '' + TEST_ID});
    route.paramMap = of(params);
    route.snapshot = {paramMap: params};
    const fixture = TestBed.createComponent(TestSubmissionComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const render = () => fixture.detectChanges();
    const answerItems = () => Array.from(element.querySelectorAll<HTMLElement>('.list > div'))
      .filter(item => item.querySelector('[class^="list-text"]'));
    const answerItem = (text: string) => answerItems()
      .find(item => item.querySelector('[class^="list-text"]')!.textContent!.trim() === text);
    const buttons = () => Array.from(element.querySelectorAll<HTMLButtonElement>('.field-actions button'));
    const page = {
      fixture,
      text: () => element.textContent!.replace(/\s+/g, ' '),
      question: () => element.querySelector('.md-field')!.textContent!.trim(),
      progress: () => element.querySelector('.progress')!.textContent!.replace(/\s+/g, ' ').trim(),
      answers: () => answerItems().map(item => item.querySelector('[class^="list-text"]')!.textContent!.trim()),
      click: (text: string) => {
        const item = answerItem(text);
        if (!item) {
          throw new Error(`No answer "${text}" on "${page.question()}"`);
        }
        item.click();
        render();
      },
      isSelected: (text: string) => answerItem(text)!.classList.contains('list-item-primary'),
      markedCorrect: () => answerItems()
        .filter(item => item.querySelector('app-icon[name="check_circle"]'))
        .map(item => item.textContent!.trim()).sort(),
      markedWrong: () => answerItems()
        .filter(item => item.querySelector('app-icon[name="error"]'))
        .map(item => item.textContent!.trim()).sort(),
      correct: () => [...CORRECT[page.question()]].sort(),
      wrong: () => [...WRONG[page.question()]].sort(),
      answerCorrectly: () => CORRECT[page.question()].forEach(text => page.click(text)),
      answerWrongly: () => WRONG[page.question()].forEach(text => page.click(text)),
      previousButton: () => buttons()[0],
      nextButton: () => buttons()[1],
      previous: () => {
        buttons()[0].click();
        render();
      },
      next: () => {
        buttons()[1].click();
        render();
      },
      score: () => element.querySelector('.summary')?.textContent!.replace(/\s+/g, ' ').trim(),
      back: () => {
        TestBed.inject(PageService).page.data.backButton!.onClick();
        render();
      },
      notification: () => TestBed.inject(NotificationService).notifications$.getValue(),
      dialog: () => {
        let options: DialogOptions | undefined;
        TestBed.inject(DialogService).dialogOptions$.subscribe(o => options = o).unsubscribe();
        return options;
      },
    };
    return page;
  }

  function savedProgress(): any {
    const item = localStorage.getItem(`rollerderbypro.${USER_ID}.test.fill-in.${TEST_ID}`);
    return item ? JSON.parse(item) : undefined;
  }

  beforeEach(() => {
    localStorage.clear();
    canManage = false;
    testService = {oneById: vi.fn()};
    testQuestionService = {allByTestId: vi.fn().mockImplementation(() => of(questions()))};
    testSubmissionService = {
      oneById: vi.fn(),
      create: vi.fn().mockImplementation((submission: TestSubmission) => of({...submission, id: 99})),
    };
    session = {
      session: {userId: USER_ID, displayName: 'Jane'},
      hasScope: vi.fn().mockImplementation((scope: Scope) => of(scope === Scope.TESTS_MANAGE && canManage)),
    };
    router = {navigate: vi.fn()};
    route = {};
    TestBed.configureTestingModule({
      declarations: [TestSubmissionComponent, MarkdownPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {provide: TestService, useValue: testService},
        {provide: TestQuestionService, useValue: testQuestionService},
        {provide: TestSubmissionService, useValue: testSubmissionService},
        {provide: SessionService, useValue: session},
        {provide: Router, useValue: router},
        {provide: ActivatedRoute, useValue: route},
      ],
    });
  });

  afterEach(() => localStorage.clear());

  describe('in practice mode', () => {

    it('shows the first question with all of its answers', () => {
      const page = open(TestType.PRACTICE);
      expect(page.text()).toContain('Practice');
      expect(page.progress()).toBe('1 of 3');
      expect(Object.keys(CORRECT)).toContain(page.question());
      const expected = QUESTIONS.find(q => q.question === page.question())!.answers.map(a => a.text);
      expect(page.answers().sort()).toEqual([...expected].sort());
      expect(page.previousButton().disabled).toBe(true);
      expect(page.nextButton().disabled).toBe(true);
    });

    it('confirms a correct answer and explains it', () => {
      const page = open(TestType.PRACTICE);
      page.answerCorrectly();
      expect(page.markedCorrect()).toEqual(page.correct());
      expect(page.markedWrong()).toEqual([]);
      expect(page.text()).toContain('Rationale');
      expect(page.nextButton().disabled).toBe(false);
    });

    it('points out a wrong answer, shows the right one and still lets you move on', () => {
      const page = open(TestType.PRACTICE);
      page.answerWrongly();
      expect(page.markedWrong()).toEqual(page.wrong());
      expect(page.markedCorrect()).toEqual(page.correct());
      expect(page.text()).toContain(QUESTIONS.find(q => q.question === page.question())!.rationale);
      expect(page.nextButton().disabled).toBe(false);
    });

    it('asks for every correct answer on a "choose all that apply" question', () => {
      const page = open(TestType.PRACTICE);
      while (page.question() !== 'Which skaters can block?') {
        page.answerCorrectly();
        page.next();
      }
      expect(page.text()).toContain('Choose all that apply!');
      expect(page.text()).toContain('Choose the correct answers');

      page.click('Blocker');
      expect(page.isSelected('Blocker')).toBe(true);
      expect(page.text()).not.toContain('Rationale');
      expect(page.markedWrong()).toEqual([]);

      page.click('Pivot skater');
      expect(page.isSelected('Blocker')).toBe(true);
      expect(page.isSelected('Pivot skater')).toBe(true);
      expect(page.text()).toContain('Blockers and the pivot form the pack.');
    });

    it('replaces the choice on a single answer question, and unselects it on a second click', () => {
      const page = open(TestType.PRACTICE);
      while (page.question() === 'Which skaters can block?') {
        page.answerCorrectly();
        page.next();
      }
      const [wrong] = WRONG[page.question()];
      const [right] = CORRECT[page.question()];
      page.click(wrong);
      page.click(right);
      expect(page.isSelected(wrong)).toBe(false);
      expect(page.isSelected(right)).toBe(true);
      page.click(right);
      expect(page.isSelected(right)).toBe(false);
      expect(page.nextButton().disabled).toBe(true);
    });

    it('scores the practice run without saving a submission', () => {
      const page = open(TestType.PRACTICE);
      page.answerWrongly();
      page.next();
      page.answerCorrectly();
      page.next();
      page.answerCorrectly();
      expect(page.nextButton().textContent!.trim()).toBe('Finish');

      page.next();

      expect(testSubmissionService.create).not.toHaveBeenCalled();
      expect(page.score()).toBe("Jane's score: 67% Keep practicing! (70% to pass)");
      expect(page.nextButton().textContent!.trim()).toBe('Summary');
    });

    it('lets you look back at the answers after finishing, without changing them', () => {
      const page = open(TestType.PRACTICE);
      for (let i = 0; i < 3; i++) {
        page.answerCorrectly();
        page.next();
      }
      expect(page.score()).toContain('100% Perfect!');

      page.previous();
      expect(page.progress()).toBe('3 of 3');
      const [wrong] = WRONG[page.question()];
      page.click(wrong);
      expect(page.isSelected(wrong)).toBe(false);
      expect(page.markedCorrect()).toEqual(page.correct());
    });
  });

  describe('as a mandatory test', () => {

    it('gives no feedback while the test is being filled in', () => {
      const page = open(TestType.MANDATORY);
      expect(page.text()).toContain('Fill in');
      page.answerWrongly();
      expect(page.markedWrong()).toEqual([]);
      expect(page.markedCorrect()).toEqual([]);
      expect(page.text()).not.toContain('Rationale');
      expect(page.nextButton().disabled).toBe(false);
    });

    it('submits the answers and shows the score', () => {
      const page = open(TestType.MANDATORY);
      page.answerCorrectly();
      page.next();
      page.answerCorrectly();
      page.next();
      page.answerWrongly();
      expect(page.nextButton().textContent!.trim()).toBe('Submit');

      page.next();

      expect(testSubmissionService.create).toHaveBeenCalledTimes(1);
      const submission: TestSubmission = testSubmissionService.create.mock.lastCall[0];
      expect(submission.testId).toBe(TEST_ID);
      expect(submission.userId).toBe(USER_ID);
      expect(submission.isFinished).toBe(true);
      expect(submission.answers.map(a => a.testQuestionId).sort()).toEqual([11, 12, 13]);
      expect(page.notification()?.text).toBe('Submitted 3 answers');
      expect(page.score()).toBe("Jane's score: 67% Keep practicing! (70% to pass)");
    });

    it('keeps the correct answers hidden after failing', () => {
      const page = open(TestType.MANDATORY);
      page.answerWrongly();
      page.next();
      page.answerWrongly();
      page.next();
      page.answerCorrectly();
      page.next();
      expect(page.score()).toContain('33%');

      page.previous();
      page.previous();
      expect(page.markedCorrect()).toEqual([]);
      expect(page.markedWrong()).toEqual([]);
    });

    it('reveals the correct answers after passing', () => {
      const page = open(TestType.MANDATORY);
      page.answerCorrectly();
      page.next();
      page.answerCorrectly();
      page.next();
      page.answerCorrectly();
      page.next();
      expect(page.score()).toContain('100% Perfect!');

      page.previous();
      expect(page.markedCorrect()).toEqual(page.correct());
    });

    it('stays on the last question when the submission cannot be saved', () => {
      testSubmissionService.create.mockReturnValue(throwError(() => new Error('offline')));
      const page = open(TestType.MANDATORY);
      for (let i = 0; i < 3; i++) {
        page.answerCorrectly();
        page.next();
      }
      expect(page.notification()?.text).toBe('Failed to save test result');
      expect(page.score()).toBeUndefined();
      expect(page.progress()).toBe('3 of 3');
    });
  });

  describe('progress', () => {

    it('is kept when the test is closed and opened again', () => {
      const first = open(TestType.MANDATORY);
      first.answerCorrectly();
      const firstQuestion = first.question();
      first.next();
      expect(savedProgress()).toHaveLength(3);
      first.fixture.destroy();

      const second = open(TestType.MANDATORY);
      expect(second.progress()).toBe('2 of 3');
      second.previous();
      expect(second.question()).toBe(firstQuestion);
      CORRECT[firstQuestion].forEach(text => expect(second.isSelected(text)).toBe(true));
    });

    it('is cleared once the test is submitted', () => {
      const page = open(TestType.MANDATORY);
      page.answerCorrectly();
      expect(savedProgress()).toBeDefined();
      page.next();
      page.answerCorrectly();
      page.next();
      page.answerCorrectly();
      page.next();
      expect(savedProgress()).toBeUndefined();
    });

    it('is not used when it no longer fits the test', () => {
      localStorage.setItem(`rollerderbypro.${USER_ID}.test.fill-in.${TEST_ID}`, JSON.stringify([{question: 'old'}]));
      const page = open(TestType.MANDATORY);
      expect(page.progress()).toBe('1 of 3');
      expect(Object.keys(CORRECT)).toContain(page.question());
    });
  });

  describe('leaving', () => {

    it('asks before stopping an unfinished test, and keeps the answers for next time', () => {
      const page = open(TestType.MANDATORY);
      page.answerCorrectly();
      const answered = page.question();

      page.back();
      const dialog = page.dialog()!;
      expect(dialog.title).toBe('Stop Test');
      expect(router.navigate).not.toHaveBeenCalled();

      dialog.onConfirm();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', TEST_ID]);
      page.fixture.destroy();

      const again = open(TestType.MANDATORY);
      expect(again.progress()).toBe('2 of 3');
      again.previous();
      expect(again.question()).toBe(answered);
      CORRECT[answered].forEach(text => expect(again.isSelected(text)).toBe(true));
    });

    it('goes straight back to the test once it is submitted', () => {
      const page = open(TestType.MANDATORY);
      for (let i = 0; i < 3; i++) {
        page.answerCorrectly();
        page.next();
      }
      page.back();
      expect(page.dialog()).toBeUndefined();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', TEST_ID]);
    });
  });

  describe('viewing a submitted test', () => {

    function submission(answers: Record<number, number[]>): TestSubmission {
      return {
        id: 42, testId: TEST_ID, userId: 8, userDisplayName: 'Bob', isFinished: true,
        answers: Object.entries(answers).map(([id, a]) => ({testQuestionId: +id, answers: a})),
      };
    }

    it("opens on the skater's score and does not allow changes", () => {
      testSubmissionService.oneById.mockReturnValue(of(submission({11: [0], 12: [0], 13: [0, 1]})));
      const page = open(TestType.MANDATORY, 42);
      expect(testSubmissionService.oneById).toHaveBeenCalledWith(42);
      expect(page.score()).toBe("Bob's score: 100% Perfect!");

      page.previous();
      const [wrong] = WRONG[page.question()];
      page.click(wrong);
      expect(page.isSelected(wrong)).toBe(false);
      expect(page.markedCorrect()).toEqual(page.correct());
    });

    it('shows a failed test to a test manager with the answers marked', () => {
      canManage = true;
      testSubmissionService.oneById.mockReturnValue(of(submission({11: [2], 12: [1], 13: [2]})));
      const page = open(TestType.MANDATORY, 42);
      expect(page.score()).toBe("Bob's score: 0% Better luck next time! (70% to pass)");

      page.previous();
      expect(page.markedWrong()).toEqual(page.wrong());
      expect(page.markedCorrect()).toEqual(page.correct());
    });

    it('hides the answers of a failed test from the skater', () => {
      testSubmissionService.oneById.mockReturnValue(of(submission({11: [2], 12: [1], 13: [2]})));
      const page = open(TestType.MANDATORY, 42);
      page.previous();
      expect(page.markedWrong()).toEqual([]);
      expect(page.markedCorrect()).toEqual([]);
    });
  });

  it('tells the user when the test cannot be loaded', () => {
    testQuestionService.allByTestId.mockReturnValue(throwError(() => new Error('offline')));
    const page = open(TestType.MANDATORY);
    expect(page.notification()?.text).toBe('Failed to load test');
    expect(page.text()).toContain('No cards found');
  });
});
