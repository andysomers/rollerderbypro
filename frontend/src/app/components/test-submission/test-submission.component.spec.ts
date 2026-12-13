import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TestSubmissionComponent } from './test-submission.component';
import { MarkdownPipe } from '../../pipes/markdown.pipe';
import { TestService } from '../../services/test.service';
import { TestQuestionService } from '../../services/test-question.service';
import { TestSubmissionService } from '../../services/test-submission.service';
import { NotificationService } from '../../services/notification.service';
import { UserStorageService } from '../../services/user-storage.service';
import { SessionService } from '../../services/session.service';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { PageState } from '../../models/page.state';
import { TestType } from '../../models/learning/domain/test-type';

const STORAGE_KEY = 'test.fill-in.7';

function question(
  id: number,
  text: string,
  answers: [string, boolean][],
  rationale?: string,
): any {
  return {
    id,
    testId: 7,
    question: text,
    rationale,
    answers: answers.map(([t, c]) => ({ text: t, isCorrect: c })),
  };
}

// Q1: one right answer (A); Q2: one right answer (C).
const Q1 = question(
  1,
  'Q1',
  [
    ['A', true],
    ['B', false],
  ],
  'Because A',
);
const Q2 = question(2, 'Q2', [
  ['C', true],
  ['D', false],
]);
// Q3: two right answers.
const Q3 = question(3, 'Q3', [
  ['E', true],
  ['F', true],
  ['G', false],
]);

function card(q: any, answers: number[] = []): any {
  return {
    question: q,
    answer: { testQuestionId: q.id, answers },
    // identity shuffle: answers appear in the order they are defined
    shuffledIndices: q.answers.map((_: any, i: number) => i),
  };
}

describe('TestSubmissionComponent', () => {
  let testService: any,
    questionService: any,
    submissionService: any,
    notificationService: any,
    userStorage: any,
    dialogService: any,
    router: any,
    pageState: PageState;

  interface Options {
    submissionId?: number;
    type?: TestType;
    questions?: any[];
    persisted?: any;
    canManage?: boolean;
    submission?: any;
  }

  function create(o: Options = {}): ComponentFixture<TestSubmissionComponent> {
    const questions = o.questions ?? [Q1, Q2];
    testService.oneById.mockReturnValue(
      of({ id: 7, displayName: 'Rules test', type: o.type ?? TestType.TEST }),
    );
    questionService.allByTestId.mockReturnValue(of(questions));
    userStorage.get.mockReturnValue(
      o.persisted ?? (o.submission ? undefined : questions.map((q) => card(q))),
    );
    if (o.submission) {
      submissionService.oneById.mockReturnValue(of(o.submission));
    }
    const params = convertToParamMap({
      testId: '7',
      ...(o.submissionId === undefined
        ? {}
        : { submissionId: String(o.submissionId) }),
    });
    TestBed.configureTestingModule({
      imports: [CommonModule, TestSubmissionComponent, MarkdownPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: TestService, useValue: testService },
        { provide: TestQuestionService, useValue: questionService },
        { provide: TestSubmissionService, useValue: submissionService },
        { provide: NotificationService, useValue: notificationService },
        { provide: UserStorageService, useValue: userStorage },
        {
          provide: SessionService,
          useValue: {
            session: { userId: 5, displayName: 'Jane' },
            hasScope: () => of(o.canManage ?? false),
          },
        },
        { provide: DialogService, useValue: dialogService },
        {
          provide: PageService,
          useValue: {
            invoke: (fn: (p: PageState) => PageState) => {
              pageState = fn(pageState);
            },
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(params), snapshot: { paramMap: params } },
        },
        { provide: Router, useValue: router },
      ],
    })
      // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
      .overrideComponent(TestSubmissionComponent, { set: { imports: [CommonModule, MarkdownPipe], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(TestSubmissionComponent);
    fixture.detectChanges();
    return fixture;
  }

  const q = (f: ComponentFixture<any>, sel: string) =>
    f.nativeElement.querySelector(sel) as HTMLElement | null;
  const qa = (f: ComponentFixture<any>, sel: string) =>
    Array.from(f.nativeElement.querySelectorAll(sel)) as HTMLElement[];
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const answerRows = (f: ComponentFixture<any>) =>
    qa(f, '.field .list > div').filter((e) =>
      e.querySelector('.list-text-secondary, .list-text-primary'),
    );
  const answerTexts = (f: ComponentFixture<any>) =>
    answerRows(f).map((e) =>
      text(e.querySelector('.list-text-secondary, .list-text-primary')),
    );
  const selected = (f: ComponentFixture<any>) =>
    answerRows(f)
      .filter((e) => e.classList.contains('list-item-primary'))
      .map((e) => text(e.querySelector('.list-text-primary')));
  const choose = (f: ComponentFixture<any>, answer: string) => {
    const row = answerRows(f).find(
      (e) =>
        text(e.querySelector('.list-text-secondary, .list-text-primary')) ===
        answer,
    )!;
    row.click();
    f.detectChanges();
  };
  const buttons = (f: ComponentFixture<any>) =>
    qa(f, '.field-actions button') as HTMLButtonElement[];
  const previous = (f: ComponentFixture<any>) => buttons(f)[0];
  const forward = (f: ComponentFixture<any>) => buttons(f)[1];
  const click = (f: ComponentFixture<any>, b: HTMLButtonElement) => {
    b.click();
    f.detectChanges();
  };
  const progress = (f: ComponentFixture<any>) => text(q(f, '.progress'));
  const icons = (f: ComponentFixture<any>) =>
    answerRows(f).map((e) =>
      Array.from(e.querySelectorAll('app-icon')).map((i) =>
        i.getAttribute('name'),
      ),
    );

  beforeEach(() => {
    testService = { oneById: vi.fn() };
    questionService = { allByTestId: vi.fn() };
    submissionService = {
      oneById: vi.fn(),
      create: vi.fn().mockImplementation((s: any) => of({ ...s, id: 55 })),
    };
    notificationService = { show: vi.fn() };
    userStorage = { get: vi.fn(), set: vi.fn() };
    dialogService = { show: vi.fn() };
    router = { navigate: vi.fn() };
    pageState = PageState.create({} as Router);
  });

  describe('starting', () => {
    it('loads the test and its questions and shows the first question with its answers', () => {
      const f = create();
      expect(testService.oneById).toHaveBeenCalledWith(7);
      expect(questionService.allByTestId).toHaveBeenCalledWith(7);
      expect(submissionService.oneById).not.toHaveBeenCalled();
      expect(userStorage.get).toHaveBeenCalledWith(STORAGE_KEY);
      expect(pageState.data.title).toBe('Rules test');
      expect(text(q(f, '.card-header'))).toBe('Fill in');
      expect(text(q(f, '.md-field'))).toBe('Q1');
      expect(answerTexts(f)).toEqual(['A', 'B']);
      expect(progress(f)).toBe('1 of 2');
    });

    it('a practice test is titled "Practice"', () => {
      const f = create({ type: TestType.PRACTICE });
      expect(text(q(f, '.card-header'))).toBe('Practice');
    });

    it('asks for all answers when a question has several right ones', () => {
      let f = create();
      expect(q(f, '.field-info')).toBeNull();
      expect(text(qa(f, '.field-label')[1])).toBe('Choose the correct answer');
      TestBed.resetTestingModule();

      f = create({ questions: [Q3] });
      expect(text(q(f, '.field-info'))).toBe('Choose all that apply!');
      expect(text(qa(f, '.field-label')[1])).toBe('Choose the correct answers');
    });

    it('a test without questions says "No cards found"', () => {
      const f = create({ questions: [] });
      expect(text(q(f, '.list-text-message'))).toBe('No cards found');
      expect(q(f, '.field-actions')).toBeNull();
    });

    it('a failed load shows an error and no longer shows the loading indicator', () => {
      testService.oneById.mockReturnValue(throwError(() => new Error('x')));
      const params = convertToParamMap({ testId: '7' });
      TestBed.configureTestingModule({
        imports: [CommonModule, TestSubmissionComponent, MarkdownPipe],
        schemas: [NO_ERRORS_SCHEMA],
        providers: [
          { provide: TestService, useValue: testService },
          { provide: TestQuestionService, useValue: questionService },
          { provide: TestSubmissionService, useValue: submissionService },
          { provide: NotificationService, useValue: notificationService },
          { provide: UserStorageService, useValue: userStorage },
          {
            provide: SessionService,
            useValue: {
              session: { userId: 5, displayName: 'Jane' },
              hasScope: () => of(false),
            },
          },
          { provide: DialogService, useValue: dialogService },
          {
            provide: PageService,
            useValue: { invoke: (fn: any) => (pageState = fn(pageState)) },
          },
          {
            provide: ActivatedRoute,
            useValue: { paramMap: of(params), snapshot: { paramMap: params } },
          },
          { provide: Router, useValue: router },
        ],
      })
        // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
        .overrideComponent(TestSubmissionComponent, { set: { imports: [CommonModule, MarkdownPipe], schemas: [NO_ERRORS_SCHEMA] } });
      questionService.allByTestId.mockReturnValue(of([Q1]));
      const f = TestBed.createComponent(TestSubmissionComponent);
      f.detectChanges();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to load test',
      });
      expect(q(f, 'app-loading')).toBeNull();
    });
  });

  describe('resuming', () => {
    it('continues at the first unanswered question with the saved answers kept', () => {
      const f = create({ persisted: [card(Q1, [0]), card(Q2)] });
      expect(progress(f)).toBe('2 of 2');
      expect(text(q(f, '.md-field'))).toBe('Q2');
      click(f, previous(f));
      expect(text(q(f, '.md-field'))).toBe('Q1');
      expect(selected(f)).toEqual(['A']);
    });

    it('ignores saved progress that is malformed and starts over with all questions', () => {
      const f = create({ persisted: [{ foo: 'bar' }] });
      expect(progress(f)).toBe('1 of 2');
      expect(['Q1', 'Q2']).toContain(text(q(f, '.md-field')));
    });
  });

  describe('answering', () => {
    it('clicking an answer selects it, saves the progress and allows moving on', () => {
      const f = create();
      expect(forward(f).disabled).toBe(true);

      choose(f, 'A');

      expect(selected(f)).toEqual(['A']);
      expect(forward(f).disabled).toBe(false);
      expect(userStorage.set).toHaveBeenCalledTimes(1);
      const [key, saved] = userStorage.set.mock.calls[0];
      expect(key).toBe(STORAGE_KEY);
      expect(saved.map((c: any) => c.answer)).toEqual([
        { testQuestionId: 1, answers: [0] },
        { testQuestionId: 2, answers: [] },
      ]);
    });

    it('with one right answer, picking another answer replaces the choice, picking it again clears it', () => {
      const f = create();
      choose(f, 'A');
      choose(f, 'B');
      expect(selected(f)).toEqual(['B']);
      choose(f, 'B');
      expect(selected(f)).toEqual([]);
      expect(forward(f).disabled).toBe(true);
    });

    it('with several right answers, answers are added and removed one by one', () => {
      const f = create({ questions: [Q3] });
      choose(f, 'E');
      choose(f, 'F');
      expect(selected(f)).toEqual(['E', 'F']);
      choose(f, 'E');
      expect(selected(f)).toEqual(['F']);
    });

    it('navigates between questions with previous and next', () => {
      const f = create();
      expect(previous(f).disabled).toBe(true);
      choose(f, 'A');
      click(f, forward(f));
      expect(progress(f)).toBe('2 of 2');
      expect(text(q(f, '.md-field'))).toBe('Q2');
      expect(answerTexts(f)).toEqual(['C', 'D']);
      click(f, previous(f));
      expect(progress(f)).toBe('1 of 2');
      expect(selected(f)).toEqual(['A']);
    });

    it('does not reveal right or wrong answers while filling in a real test', () => {
      const f = create();
      choose(f, 'B');
      expect(icons(f)).toEqual([[], []]);
      expect(qa(f, '.field-label').map(text)).not.toContain('Rationale');
    });
  });

  describe('practice test', () => {
    it('shows which answers are right or wrong and the rationale, and holds back until corrected', () => {
      const f = create({ type: TestType.PRACTICE });
      expect(forward(f).disabled).toBe(true);
      expect(qa(f, '.field-label').map(text)).not.toContain('Rationale');

      choose(f, 'B'); // wrong
      expect(icons(f)).toEqual([['check_circle'], ['error']]);
      expect(qa(f, '.field-label').map(text)).toContain('Rationale');
      expect(forward(f).disabled).toBe(false);
    });

    it('a right answer shows the check mark and the rationale', () => {
      const f = create({ type: TestType.PRACTICE });
      choose(f, 'A');
      expect(icons(f)).toEqual([['check_circle'], []]);
      expect(qa(f, '.field-label').map(text)).toContain('Rationale');
      expect(text(qa(f, '.md-field')[1])).toBe('Because A');
    });

    it('does not show a rationale for a question without one', () => {
      const f = create({
        type: TestType.PRACTICE,
        persisted: [card(Q2), card(Q1)],
      });
      choose(f, 'C');
      expect(qa(f, '.field-label').map(text)).not.toContain('Rationale');
    });

    it('finishing a practice test saves nothing and shows the score', () => {
      const f = create({ type: TestType.PRACTICE });
      choose(f, 'A');
      click(f, forward(f));
      choose(f, 'C');
      expect(text(forward(f))).toBe('Finish');

      click(f, forward(f));

      expect(submissionService.create).not.toHaveBeenCalled();
      expect(notificationService.show).not.toHaveBeenCalled();
      expect(text(q(f, '.summary-score'))).toBe('100%');
      expect(text(qa(f, '.summary-title')[1])).toBe('Perfect!');
    });
  });

  describe('submitting', () => {
    function fillIn(f: ComponentFixture<any>, a1: string, a2: string) {
      choose(f, a1);
      click(f, forward(f));
      choose(f, a2);
    }

    it('the last question offers Submit instead of next', () => {
      const f = create();
      choose(f, 'A');
      expect(text(forward(f))).not.toBe('Submit');
      click(f, forward(f));
      expect(text(forward(f))).toBe('Submit');
    });

    it('sends the answers per question and shows the score and slogan', () => {
      const f = create();
      fillIn(f, 'A', 'D'); // 1 of 2 right

      click(f, forward(f));

      expect(submissionService.create).toHaveBeenCalledTimes(1);
      expect(submissionService.create).toHaveBeenCalledWith({
        id: undefined,
        testId: 7,
        userId: 5,
        isFinished: true,
        answers: [
          { testQuestionId: 1, answers: [0] },
          { testQuestionId: 2, answers: [1] },
        ],
      });
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'success',
        text: 'Submitted 2 answers',
      });
      expect(text(qa(f, '.summary-title')[0])).toBe("Jane's score:");
      expect(text(q(f, '.summary-score'))).toBe('50%');
      expect(text(qa(f, '.summary-title')[1])).toBe(
        'Keep practicing! (70% to pass)',
      );
    });

    it('a full score is "Perfect!" and the saved progress is cleared', () => {
      const f = create();
      fillIn(f, 'A', 'C');
      userStorage.set.mockClear();
      click(f, forward(f));
      expect(text(q(f, '.summary-score'))).toBe('100%');
      expect(text(qa(f, '.summary-title')[1])).toBe('Perfect!');
      expect(userStorage.set).toHaveBeenLastCalledWith(STORAGE_KEY, undefined);
    });

    it('a failed submit shows an error and keeps the questions open', () => {
      const f = create();
      fillIn(f, 'A', 'C');
      submissionService.create.mockReturnValue(
        throwError(() => new Error('x')),
      );
      click(f, forward(f));
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to save test result',
      });
      expect(q(f, '.summary')).toBeNull();
      expect(progress(f)).toBe('2 of 2');
    });

    it('answers cannot be changed after submitting', () => {
      const f = create();
      fillIn(f, 'A', 'C');
      click(f, forward(f));
      userStorage.set.mockClear();
      f.componentInstance.withAnswer(Q2.answers[1]);
      expect(userStorage.set).not.toHaveBeenCalled();
      expect(
        f.componentInstance.state$.getValue().data.cards[1].answer.answers,
      ).toEqual([0]);
    });
  });

  describe('viewing a submitted result', () => {
    const submission = {
      id: 11,
      testId: 7,
      userId: 6,
      userDisplayName: 'Bob',
      isFinished: true,
      answers: [
        { testQuestionId: 1, answers: [0] },
        { testQuestionId: 2, answers: [0] },
      ],
    };

    it("fetches that submission and shows its score straight away, under its owner's name", () => {
      const f = create({ submissionId: 11, submission });
      expect(submissionService.oneById).toHaveBeenCalledWith(11);
      expect(text(qa(f, '.summary-title')[0])).toBe("Bob's score:");
      expect(text(q(f, '.summary-score'))).toBe('100%');
      expect(text(qa(f, '.summary-title')[1])).toBe('Perfect!');
      expect(q(f, '.progress')!.textContent!.trim()).toBe('');
    });

    it('a weak result gets the encouraging slogan, a passing one "Well done!"', () => {
      let f = create({
        submissionId: 11,
        submission: {
          ...submission,
          answers: [
            { testQuestionId: 1, answers: [1] },
            { testQuestionId: 2, answers: [1] },
          ],
        },
      });
      expect(text(q(f, '.summary-score'))).toBe('0%');
      expect(text(qa(f, '.summary-title')[1])).toBe(
        'Better luck next time! (70% to pass)',
      );
      TestBed.resetTestingModule();

      const Q4 = question(4, 'Q4', [
        ['H', true],
        ['I', false],
      ]);
      f = create({
        submissionId: 11,
        questions: [Q1, Q2, Q3, Q4],
        submission: {
          ...submission,
          answers: [
            { testQuestionId: 1, answers: [0] },
            { testQuestionId: 2, answers: [0] },
            { testQuestionId: 3, answers: [0, 1] },
            { testQuestionId: 4, answers: [1] },
          ],
        },
      });
      expect(text(q(f, '.summary-score'))).toBe('75%');
      expect(text(qa(f, '.summary-title')[1])).toBe('Well done!');
    });

    it('score is the share of right answers among the answers given', () => {
      const f = create({
        submissionId: 11,
        questions: [Q1, Q2, Q3],
        submission: {
          ...submission,
          answers: [
            { testQuestionId: 1, answers: [0] },
            { testQuestionId: 2, answers: [0] },
            { testQuestionId: 3, answers: [0] }, // only one of two right answers: wrong
            { testQuestionId: 99, answers: [0] }, // unknown question: wrong
          ],
        },
      });
      expect(text(q(f, '.summary-score'))).toBe('50%');
      expect(text(qa(f, '.summary-title')[1])).toBe(
        'Keep practicing! (70% to pass)',
      );
    });

    it('cannot be answered again', () => {
      const f = create({ submissionId: 11, submission });
      f.componentInstance.withAnswer(Q1.answers[1]);
      expect(userStorage.set).not.toHaveBeenCalled();
    });
  });

  describe('stopping', () => {
    it('asks for confirmation before leaving an unfinished test, and goes back to the test once confirmed', () => {
      const f = create();
      choose(f, 'A');
      pageState.data.backButton!.onClick();

      expect(dialogService.show).toHaveBeenCalledTimes(1);
      expect(dialogService.show.mock.calls[0][0].title).toBe('Stop Test');
      expect(router.navigate).not.toHaveBeenCalled();

      dialogService.show.mock.calls[0][0].onConfirm();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 7]);
      expect(
        f.componentInstance.state$
          .getValue()
          .data.cards.every((c) => c.answer.answers.length === 0),
      ).toBe(true);
    });

    it('cancelling keeps the answers and stays', () => {
      const f = create();
      choose(f, 'A');
      f.componentInstance.close();
      dialogService.show.mock.calls[0][0].onCancel();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(selected(f)).toEqual(['A']);
    });

    it('a finished result closes without asking', () => {
      const f = create({
        submissionId: 11,
        submission: {
          id: 11,
          testId: 7,
          userId: 6,
          isFinished: true,
          answers: [],
        },
      });
      f.componentInstance.close();
      expect(dialogService.show).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 7]);
    });
  });
});
