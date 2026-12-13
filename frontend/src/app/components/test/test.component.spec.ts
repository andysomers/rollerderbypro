import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TestComponent } from './test.component';
import { TestService } from '../../services/test.service';
import { TestQuestionService } from '../../services/test-question.service';
import { TestSubmissionService } from '../../services/test-submission.service';
import { TenantService } from '../../services/tenant.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
import { SessionService } from '../../services/session.service';
import { PageService } from '../../services/page.service';
import { PageState } from '../../models/page.state';
import { Action } from '../../models/action';
import { TestType } from '../../models/learning/domain/test-type';
import { TestCategory } from '../../models/learning/domain/test-category';
import { TestDifficulty } from '../../models/learning/domain/test-difficulty';

const questions = [
  {
    id: 1,
    testId: 7,
    question: 'Q1',
    answers: [
      { text: 'A', isCorrect: true },
      { text: 'B', isCorrect: false },
    ],
  },
  {
    id: 2,
    testId: 7,
    question: 'Q2',
    answers: [
      { text: 'C', isCorrect: true },
      { text: 'D', isCorrect: false },
    ],
  },
];

function storedTest(over: any = {}): any {
  return {
    id: 7,
    displayName: 'Rules test',
    description: 'All the rules',
    category: TestCategory.RULES,
    difficulty: TestDifficulty.MEDIUM,
    type: TestType.TEST,
    isStudySession: false,
    deadline: '2026-05-01T10:00:00Z',
    isPublic: true,
    tenantIds: [3],
    ...over,
  };
}

describe('TestComponent', () => {
  let testService: any,
    questionService: any,
    submissionService: any,
    tenantService: any,
    notificationService: any,
    dialogService: any,
    router: any,
    pageState: PageState;

  function create(
    testId: number | undefined,
    actions: Action[] = [Action.READ, Action.EDIT, Action.DELETE],
    submissions: any[] = [],
  ): ComponentFixture<TestComponent> {
    testService.getActions.mockReturnValue(of(actions));
    submissionService.allByTestId.mockReturnValue(of(submissions));
    const params = convertToParamMap(
      testId === undefined ? {} : { testId: String(testId) },
    );
    TestBed.configureTestingModule({
      imports: [CommonModule, TestComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: TestService, useValue: testService },
        { provide: TestQuestionService, useValue: questionService },
        { provide: TestSubmissionService, useValue: submissionService },
        { provide: TenantService, useValue: tenantService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        {
          provide: SessionService,
          useValue: {
            session: { userId: 5, currentTenantId: 3 },
            hasScope: () => of(true),
          },
        },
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
      .overrideComponent(TestComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(TestComponent);
    fixture.detectChanges();
    return fixture;
  }

  const q = (f: ComponentFixture<any>, sel: string) =>
    f.nativeElement.querySelector(sel) as HTMLElement | null;
  const qa = (f: ComponentFixture<any>, sel: string) =>
    Array.from(f.nativeElement.querySelectorAll(sel)) as HTMLElement[];
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const action = (name: string) =>
    pageState.data.allActions.find((a) => a.text === name)!;

  function type(f: ComponentFixture<any>, selector: string, value: string) {
    const el = q(f, selector) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  beforeEach(() => {
    testService = {
      oneById: vi.fn().mockReturnValue(of(storedTest())),
      getActions: vi.fn(),
      create: vi.fn().mockReturnValue(of({ id: 99 })),
      update: vi.fn().mockReturnValue(of(storedTest())),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    questionService = { allByTestId: vi.fn().mockReturnValue(of(questions)) };
    submissionService = {
      allByTestId: vi.fn(),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    tenantService = {
      getTenants: vi
        .fn()
        .mockReturnValue(of([{ id: 3, name: 'Home', description: '' }])),
    };
    notificationService = { show: vi.fn() };
    dialogService = { show: vi.fn() };
    router = { navigate: vi.fn() };
    pageState = PageState.create({} as Router);
  });

  describe('loading', () => {
    it('loads the test with its questions, submissions and actions for the id', () => {
      const f = create(7);
      expect(testService.oneById).toHaveBeenCalledWith(7);
      expect(questionService.allByTestId).toHaveBeenCalledWith(7);
      expect(submissionService.allByTestId).toHaveBeenCalledWith(7);
      expect(testService.getActions).toHaveBeenCalledWith(7);
      expect((q(f, '#displayName') as HTMLInputElement).value).toBe(
        'Rules test',
      );
      expect((q(f, '#description') as HTMLTextAreaElement).value).toBe(
        'All the rules',
      );
      expect(pageState.data.title).toBe('Rules test');
    });

    it('a new test fetches nothing but the actions and is titled "New Test"', () => {
      const f = create(undefined);
      expect(testService.oneById).not.toHaveBeenCalled();
      expect(questionService.allByTestId).not.toHaveBeenCalled();
      expect(submissionService.allByTestId).not.toHaveBeenCalled();
      expect(testService.getActions).toHaveBeenCalledWith(undefined);
      expect(pageState.data.title).toBe('New Test');
      expect((q(f, '#displayName') as HTMLInputElement).value).toBe('');
    });

    it('a failed load shows an error and no longer shows the loading indicator', () => {
      testService.oneById.mockReturnValue(throwError(() => new Error('x')));
      const f = create(7);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to load test',
      });
      expect(q(f, 'app-loading')).toBeNull();
    });
  });

  describe('form', () => {
    it('shows validation messages while typing the name', () => {
      const f = create(undefined);
      expect(text(q(f, '.field-error'))).toBe('Test name is required');
      expect(action('Save').enabled).toBe(false);

      type(f, '#displayName', 'ab');
      expect(text(q(f, '.field-error'))).toBe(
        'Test name must be at least 3 characters',
      );

      type(f, '#displayName', '');
      expect(text(q(f, '.field-error'))).toBe('Test name is required');

      type(f, '#displayName', 'ab');
      expect(text(q(f, '.field-error'))).toBe(
        'Test name must be at least 3 characters',
      );

      type(f, '#displayName', 'abc');
      expect(q(f, '.field-error')).toBeNull();
    });

    it('a user who may edit gets enabled inputs, a read-only user disabled ones', () => {
      let f = create(7);
      expect((q(f, '#displayName') as HTMLInputElement).disabled).toBe(false);
      TestBed.resetTestingModule();

      f = create(7, [Action.READ]);
      expect((q(f, '#displayName') as HTMLInputElement).disabled).toBe(true);
    });

    it('hides an empty description from a read-only user but not from an editor', () => {
      testService.oneById.mockReturnValue(of(storedTest({ description: '' })));
      let f = create(7, [Action.READ]);
      expect(q(f, '#description')).toBeNull();
      TestBed.resetTestingModule();

      f = create(7);
      expect(q(f, '#description')).not.toBeNull();
    });
  });

  describe('page actions', () => {
    it('Save and Delete follow the permissions, Delete needs a saved test', () => {
      create(7);
      expect(action('Save').visible).toBe(true);
      expect(action('Delete').visible).toBe(true);
      expect(action('Delete').enabled).toBe(true);
      TestBed.resetTestingModule();

      create(7, [Action.READ]);
      expect(action('Save').visible).toBe(false);
      expect(action('Delete').visible).toBe(false);
      TestBed.resetTestingModule();

      create(undefined, [Action.READ, Action.EDIT, Action.DELETE]);
      expect(action('Delete').enabled).toBe(false);
    });

    it('Save is enabled only once there is a valid change', () => {
      const f = create(7);
      expect(action('Save').enabled).toBe(false);
      type(f, '#displayName', 'Better name');
      expect(action('Save').enabled).toBe(true);
      type(f, '#displayName', 'x');
      expect(action('Save').enabled).toBe(false);
    });

    it('Fill In is offered for a test the user has not answered yet, and is disabled while editing', () => {
      create(7, [Action.READ]);
      expect(action('Fill In').visible).toBe(true);
      expect(action('Fill In').enabled).toBe(true);
      expect(pageState.data.allActions.map((a) => a.text)).not.toContain(
        'Practice',
      );
      action('Fill In').onClick!();
      expect(router.navigate).toHaveBeenCalledWith([
        '/tests',
        7,
        'submissions',
        'new',
      ]);
    });

    it('Fill In is gone once the user has a submission', () => {
      create(
        7,
        [Action.READ],
        [{ id: 11, testId: 7, userId: 5, isFinished: true, answers: [] }],
      );
      expect(action('Fill In').visible).toBe(false);
    });

    it('a practice test offers Practice instead of Fill In', () => {
      testService.oneById.mockReturnValue(
        of(storedTest({ type: TestType.PRACTICE })),
      );
      create(7, [Action.READ]);
      expect(action('Practice').text).toBe('Practice');
      expect(action('Practice').visible).toBe(true);
    });

    it('Study is offered only for study-session tests', () => {
      create(7, [Action.READ]);
      expect(action('Study').visible).toBe(false);
      TestBed.resetTestingModule();

      testService.oneById.mockReturnValue(
        of(storedTest({ isStudySession: true })),
      );
      create(7, [Action.READ]);
      expect(action('Study').visible).toBe(true);
      action('Study').onClick!();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 7, 'study']);
    });

    it('Fill In and Study are disabled while there are unsaved changes', () => {
      testService.oneById.mockReturnValue(
        of(storedTest({ isStudySession: true })),
      );
      const f = create(7);
      expect(action('Study').enabled).toBe(true);
      type(f, '#displayName', 'Changed');
      expect(action('Study').enabled).toBe(false);
      expect(action('Fill In').enabled).toBe(false);
    });

    it('editors get a Questions tab that opens the questions; plain readers have no tabs', () => {
      create(7);
      expect(pageState.data.tabs.tabs.map((t) => t.title)).toEqual([
        'Info',
        'Questions',
      ]);
      pageState.data.tabs.tabs[1].onClick!();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 7, 'questions']);
      pageState.data.backButton!.onClick();
      expect(router.navigate).toHaveBeenLastCalledWith(['/tests']);
      TestBed.resetTestingModule();

      create(7, [Action.READ]);
      expect(pageState.data.tabs.tabs).toEqual([]);
    });
  });

  describe('save', () => {
    it('updating sends the full test with its id and deadline as UTC, then reloads', () => {
      const f = create(7);
      type(f, '#displayName', 'Renamed');
      testService.oneById.mockClear();

      action('Save').onClick!();

      expect(testService.create).not.toHaveBeenCalled();
      expect(testService.update).toHaveBeenCalledTimes(1);
      expect(testService.update).toHaveBeenCalledWith(7, {
        id: 7,
        displayName: 'Renamed',
        description: 'All the rules',
        category: TestCategory.RULES,
        difficulty: TestDifficulty.MEDIUM,
        type: TestType.TEST,
        isStudySession: false,
        deadline: '2026-05-01T10:00:00.000Z',
        isPublic: true,
        tenantIds: [3],
      });
      expect(testService.oneById).toHaveBeenCalledWith(7);
    });

    it('changed fields and tenants are part of the payload', () => {
      const f = create(7);
      const comp = f.componentInstance;
      comp.withCategory(TestCategory.STRATEGIES);
      comp.withDifficulty(TestDifficulty.HARD);
      comp.withType(TestType.PRACTICE);
      comp.withIsStudySession(true);
      comp.withIsPublic(false);
      comp.withTenantToggle(4, true);
      type(f, '#description', 'New text');

      comp.save();

      expect(testService.update.mock.calls[0][1]).toMatchObject({
        description: 'New text',
        category: TestCategory.STRATEGIES,
        difficulty: TestDifficulty.HARD,
        type: TestType.PRACTICE,
        isStudySession: true,
        isPublic: false,
        tenantIds: [3, 4],
      });
    });

    it('a new test is created without id, in the current league, and then opened', () => {
      const f = create(undefined);
      type(f, '#displayName', 'Fresh test');

      f.componentInstance.save();

      expect(testService.update).not.toHaveBeenCalled();
      const payload = testService.create.mock.calls[0][0];
      expect(payload).not.toHaveProperty('id');
      expect(payload).toEqual({
        displayName: 'Fresh test',
        description: '',
        category: TestCategory.OTHER,
        difficulty: TestDifficulty.UNKNOWN,
        type: TestType.NONE,
        isStudySession: false,
        deadline: undefined,
        isPublic: false,
        tenantIds: [3],
      });
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 99]);
    });

    it('failures show an error and do not navigate or reload', () => {
      let f = create(undefined);
      testService.create.mockReturnValue(throwError(() => new Error('x')));
      f.componentInstance.save();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to create test',
      });
      expect(router.navigate).not.toHaveBeenCalled();
      TestBed.resetTestingModule();
      notificationService.show.mockClear();

      f = create(7);
      testService.update.mockReturnValue(throwError(() => new Error('x')));
      testService.oneById.mockClear();
      f.componentInstance.save();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to update test',
      });
      expect(testService.oneById).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('asks first, deletes after confirming, tells the user and returns to the list', () => {
      create(7);
      action('Delete').onClick!();
      expect(dialogService.show).toHaveBeenCalledTimes(1);
      expect(dialogService.show.mock.calls[0][0].title).toBe('Delete Test');
      expect(testService.delete).not.toHaveBeenCalled();

      dialogService.show.mock.calls[0][0].onConfirm();
      expect(testService.delete).toHaveBeenCalledWith(7);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'success',
        text: 'Test deleted',
      });
      expect(router.navigate).toHaveBeenCalledWith(['/tests']);
    });

    it('cancelling deletes nothing; a failed delete shows an error and stays', () => {
      const f = create(7);
      f.componentInstance.delete();
      dialogService.show.mock.calls[0][0].onCancel();
      expect(testService.delete).not.toHaveBeenCalled();

      testService.delete.mockReturnValue(throwError(() => new Error('x')));
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to delete test',
      });
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('a test that was never saved cannot be deleted', () => {
      const f = create(undefined);
      f.componentInstance.delete();
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(testService.delete).not.toHaveBeenCalled();
    });
  });

  describe('results', () => {
    const submissions = [
      {
        id: 11,
        testId: 7,
        userId: 5,
        userDisplayName: 'Jane',
        isFinished: true,
        answers: [
          { testQuestionId: 1, answers: [0] },
          { testQuestionId: 2, answers: [1] },
        ],
      },
      {
        id: 12,
        testId: 7,
        userId: 6,
        userDisplayName: 'Bob',
        isFinished: true,
        answers: [
          { testQuestionId: 1, answers: [0] },
          { testQuestionId: 2, answers: [0] },
        ],
      },
    ];

    function rows(f: ComponentFixture<any>) {
      return qa(f, '.list-item-secondary')
        .filter((e) => e.querySelector('.list-text-secondary'))
        .map((e) => text(e.querySelector('.list-text-secondary')));
    }

    it("lists each result with its score, sorted by name, marking the user's own", () => {
      const f = create(7, [Action.READ], submissions);
      expect(rows(f)).toEqual(['Bob 100%', 'Jane (your result) 50%']);
      expect(q(f, '.list-text-message')).toBeNull();
    });

    it('says so when a test has no results yet', () => {
      const f = create(7, [Action.READ], []);
      expect(text(q(f, '.list-text-message'))).toBe('No results submitted');
    });

    it('a practice test without results has no results card', () => {
      testService.oneById.mockReturnValue(
        of(storedTest({ type: TestType.PRACTICE })),
      );
      const f = create(7, [Action.READ], []);
      expect(qa(f, '.card').length).toBe(1);
    });

    it('a new test has no results card', () => {
      const f = create(undefined);
      expect(qa(f, '.card').length).toBe(1);
    });

    it('clicking a result opens that submission', () => {
      const f = create(7, [Action.READ], submissions);
      qa(f, '.list-text-secondary')[1].click(); // Jane, id 11
      expect(router.navigate).toHaveBeenCalledWith([
        '/tests',
        7,
        'submissions',
        11,
      ]);
    });

    it('deleting a result asks first, then deletes it, says so and reloads the results', () => {
      const f = create(7, [Action.READ], submissions);
      (q(f, '.list-action-icon') as HTMLElement).click(); // Bob, id 12
      expect(dialogService.show.mock.calls[0][0].title).toBe('Delete Result');
      expect(submissionService.delete).not.toHaveBeenCalled();

      submissionService.allByTestId.mockClear();
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(submissionService.delete).toHaveBeenCalledWith(12);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'success',
        text: 'Result deleted',
      });
      expect(submissionService.allByTestId).toHaveBeenCalledWith(7);
    });

    it('a failed result delete shows an error and does not reload', () => {
      const f = create(7, [Action.READ], submissions);
      submissionService.delete.mockReturnValue(
        throwError(() => new Error('x')),
      );
      submissionService.allByTestId.mockClear();
      f.componentInstance.deleteSubmission(12);
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to delete result',
      });
      expect(submissionService.allByTestId).not.toHaveBeenCalled();
    });
  });
});
