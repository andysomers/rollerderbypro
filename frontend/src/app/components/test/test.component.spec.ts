import {TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {TestComponent} from './test.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';
import {TestService} from '../../services/test.service';
import {TestQuestionService} from '../../services/test-question.service';
import {TestSubmissionService} from '../../services/test-submission.service';
import {TenantService} from '../../services/tenant.service';
import {SessionService} from '../../services/session.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {Action} from '../../models/action';
import {Scope} from '../../models/scope';
import {Test} from '../../models/learning/domain/test';
import {TestQuestion} from '../../models/learning/domain/test-question';
import {TestSubmission} from '../../models/learning/domain/test-submission';
import {TestType} from '../../models/learning/domain/test-type';
import {TestCategory} from '../../models/learning/domain/test-category';
import {TestDifficulty} from '../../models/learning/domain/test-difficulty';
import {DialogOptions} from '../../models/dialog-options';

const USER_ID = 5;
const TENANTS = [
  {id: 1, name: 'Gent', shortName: 'G', description: 'Gent league', primaryColor: '', secondaryColor: '', logoData: ''},
  {id: 2, name: 'Antwerp', shortName: 'A', description: 'Antwerp league', primaryColor: '', secondaryColor: '', logoData: ''},
];

// Selects on the page, in order.
const CATEGORY = 0, DIFFICULTY = 1, TYPE = 2;

const QUESTIONS: TestQuestion[] = [1, 2, 3, 4].map(id => ({
  id, testId: 3, question: 'Question ' + id,
  answers: [{text: 'Right', isCorrect: true}, {text: 'Wrong', isCorrect: false}],
}));

function rulesTest(type: TestType, overrides: Partial<Test> = {}): Test {
  return {
    id: 3,
    displayName: 'Rules basics',
    description: 'All about the rules',
    category: TestCategory.RULES,
    difficulty: TestDifficulty.MEDIUM,
    type,
    isStudySession: false,
    deadline: null as any,
    isPublic: false,
    tenantIds: [1],
    ...overrides,
  };
}

function submission(id: number, userId: number, userDisplayName: string, correct: number): TestSubmission {
  return {
    id, testId: 3, userId, userDisplayName, isFinished: true,
    answers: QUESTIONS.map((q, index) => ({testQuestionId: q.id, answers: [index < correct ? 0 : 1]})),
  };
}

describe('A test in the Study Corner', () => {
  let testService: any;
  let testSubmissionService: any;
  let actions: Action[];
  let canManage: boolean;
  let submissions: TestSubmission[];
  let router: any;
  let route: any;

  function open(testId?: number) {
    const params = convertToParamMap(testId ? {testId: '' + testId} : {});
    route.paramMap = of(params);
    route.snapshot = {paramMap: params};
    const fixture = TestBed.createComponent(TestComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const render = () => fixture.detectChanges();
    const pageService = TestBed.inject(PageService);
    const selects = () => Array.from(element.querySelectorAll<HTMLElement>('app-select'));
    const checkbox = (text: string) => Array.from(element.querySelectorAll<HTMLElement>('app-checkbox'))
      .find(c => c.querySelector('.checkbox-text')!.childNodes[0].textContent!.trim() === text);
    const resultRows = () => Array.from(element.querySelectorAll<HTMLElement>('.list-item-disabled'));
    const page = {
      title: () => pageService.page.data.title,
      tabs: () => pageService.page.data.tabs.tabs.map(t => t.title),
      actions: () => pageService.page.data.allActions.filter(a => a.visible).map(a => a.text),
      action: (text: string) => pageService.page.data.allActions.find(a => a.text === text)!,
      run: (text: string) => {
        page.action(text).onClick!();
        render();
      },
      text: () => element.textContent!.replace(/\s+/g, ' '),
      type: (id: string, value: string) => {
        const input = element.querySelector<HTMLInputElement>('#' + id)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        render();
      },
      value: (id: string) => element.querySelector<HTMLInputElement>('#' + id)!.value,
      isDisabled: (id: string) => element.querySelector<HTMLInputElement>('#' + id)!.disabled,
      shown: (select: number) => selects()[select].querySelector('.select-text')!.textContent!.trim(),
      choose: (select: number, option: string) => {
        selects()[select].querySelector<HTMLElement>('.select')!.click();
        render();
        const item = Array.from(selects()[select].querySelectorAll<HTMLElement>('.dialog .list > div'))
          .find(i => i.textContent!.trim() === option);
        if (!item) {
          throw new Error(`No option "${option}"`);
        }
        item.click();
        render();
      },
      hasCheckbox: (text: string) => !!checkbox(text),
      toggle: (text: string) => {
        checkbox(text)!.querySelector<HTMLElement>('.checkbox')!.click();
        render();
      },
      isChecked: (text: string) => (checkbox(text)!.querySelector('.checkbox-icon app-icon') as any).name === 'checkbox_checked',
      errors: () => Array.from(element.querySelectorAll('.field-error')).map(e => e.textContent!.trim()),
      results: () => resultRows().map(row => row.querySelector('.list-text-secondary')!.textContent!.replace(/\s+/g, ' ').trim()),
      openResult: (index: number) => {
        resultRows()[index].querySelector<HTMLElement>('.list-text-secondary')!.click();
        render();
      },
      deleteResult: (index: number) => {
        resultRows()[index].querySelector<HTMLElement>('.list-actions button')!.click();
        render();
      },
      confirm: () => {
        page.dialog()!.onConfirm();
        render();
      },
      notification: () => TestBed.inject(NotificationService).notifications$.getValue()?.text,
      dialog: () => {
        let options: DialogOptions | undefined;
        TestBed.inject(DialogService).dialogOptions$.subscribe(o => options = o).unsubscribe();
        return options;
      },
    };
    return page;
  }

  beforeEach(() => {
    actions = [Action.READ];
    canManage = false;
    submissions = [];
    let stored = rulesTest(TestType.MANDATORY);
    testService = {
      oneById: vi.fn().mockImplementation(() => of({...stored})),
      getActions: vi.fn().mockImplementation(() => of(actions)),
      create: vi.fn().mockImplementation((test: Test) => of({...test, id: 30})),
      update: vi.fn().mockImplementation((id: number, test: Test) => {
        stored = {...stored, ...test};
        return of(stored);
      }),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    testSubmissionService = {
      allByTestId: vi.fn().mockImplementation(() => of(submissions)),
      delete: vi.fn().mockImplementation((id: number) => {
        submissions = submissions.filter(s => s.id !== id);
        return of(undefined);
      }),
    };
    router = {navigate: vi.fn()};
    route = {};
    TestBed.configureTestingModule({
      declarations: [TestComponent, SelectComponent, CheckboxComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {provide: TestService, useValue: testService},
        {provide: TestQuestionService, useValue: {allByTestId: () => of(QUESTIONS)}},
        {provide: TestSubmissionService, useValue: testSubmissionService},
        {provide: TenantService, useValue: {getTenants: () => of(TENANTS)}},
        {
          provide: SessionService, useValue: {
            session: {userId: USER_ID, currentTenantId: 2},
            hasScope: (scope: Scope) => of(scope === Scope.TESTS_MANAGE && canManage),
          },
        },
        {provide: Router, useValue: router},
        {provide: ActivatedRoute, useValue: route},
      ],
    });
  });

  describe('for a skater', () => {

    it('can be filled in once', () => {
      const page = open(3);
      expect(page.title()).toBe('Rules basics');
      expect(page.actions()).toEqual(['Fill In']);
      expect(page.isDisabled('displayName')).toBe(true);
      expect(page.text()).toContain('No results submitted');

      page.run('Fill In');
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 3, 'submissions', 'new']);
    });

    it('can no longer be filled in after submitting, and shows the result', () => {
      submissions = [submission(40, USER_ID, 'Jane', 3)];
      const page = open(3);
      expect(page.actions()).toEqual([]);
      expect(page.results()).toEqual(['Jane (your result) 75%']);

      page.openResult(0);
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 3, 'submissions', 40]);
    });

    it('can be practiced, studied and has its questions in a tab', () => {
      testService.oneById.mockReturnValue(of(rulesTest(TestType.PRACTICE, {isStudySession: true})));
      const page = open(3);
      expect(page.actions()).toEqual(['Practice', 'Study']);
      expect(page.tabs()).toEqual(['Info', 'Questions']);
      expect(page.text()).not.toContain('Results');

      page.run('Study');
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 3, 'study']);
      page.run('Practice');
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 3, 'submissions', 'new']);
    });

    it('hides the questions of a mandatory test', () => {
      const page = open(3);
      expect(page.tabs()).toEqual([]);
      expect(page.hasCheckbox('Public')).toBe(false);
    });
  });

  describe('for a trainer', () => {

    beforeEach(() => {
      actions = [Action.READ, Action.EDIT, Action.DELETE];
      canManage = true;
    });

    it('lists the results of everyone by name with their score', () => {
      submissions = [
        submission(41, 8, 'Max', 1),
        submission(42, 9, 'Bob', 4),
        submission(43, USER_ID, 'Jane', 2),
      ];
      const page = open(3);
      expect(page.results()).toEqual(['Bob 100%', 'Jane (your result) 50%', 'Max 25%']);
    });

    it('deletes a result after confirming', () => {
      submissions = [submission(41, 8, 'Max', 1), submission(42, 9, 'Bob', 4)];
      const page = open(3);

      page.deleteResult(0);
      expect(testSubmissionService.delete).not.toHaveBeenCalled();
      page.confirm();

      expect(testSubmissionService.delete).toHaveBeenCalledWith(42);
      expect(page.notification()).toBe('Result deleted');
      expect(page.results()).toEqual(['Max 25%']);
    });

    it('creates a test for the current tenant', () => {
      const page = open();
      expect(page.title()).toBe('New Test');
      expect(page.shown(CATEGORY)).toBe('Other');
      expect(page.shown(DIFFICULTY)).toBe('Unknown');
      expect(page.shown(TYPE)).toBe('Not available as a test');
      expect(page.isChecked('Antwerp')).toBe(true);
      expect(page.action('Delete').enabled).toBe(false);

      page.type('displayName', 'Jammer starts');
      page.type('description', 'Lining up as a jammer');
      page.choose(CATEGORY, 'Rules');
      page.choose(DIFFICULTY, 'Hard');
      page.choose(TYPE, 'Practice test');
      page.toggle('Public');
      page.toggle('Study');
      page.toggle('Gent');

      page.run('Save');

      expect(testService.create).toHaveBeenCalledWith(expect.objectContaining({
        displayName: 'Jammer starts',
        description: 'Lining up as a jammer',
        category: TestCategory.RULES,
        difficulty: TestDifficulty.HARD,
        type: TestType.PRACTICE,
        isPublic: true,
        isStudySession: true,
        tenantIds: [2, 1],
      }));
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 30]);
    });

    it.each([
      ['', 'Test name is required'],
      ['Ab', 'Test name must be at least 3 characters'],
    ])('rejects the name "%s"', (name, error) => {
      const page = open(3);
      page.type('displayName', name);
      expect(page.errors()).toEqual([error]);
      expect(page.action('Save').enabled).toBe(false);
    });

    it('saves changes, and only lets the test be taken once they are saved', () => {
      testService.oneById.mockReturnValue(of(rulesTest(TestType.PRACTICE)));
      const page = open(3);
      expect(page.action('Save').enabled).toBe(false);
      expect(page.action('Practice').enabled).toBe(true);

      page.type('displayName', 'Rules for rookies');
      expect(page.action('Save').enabled).toBe(true);
      expect(page.actions()).not.toContain('Practice');

      testService.oneById.mockImplementation(() => of(rulesTest(TestType.PRACTICE, {displayName: 'Rules for rookies'})));
      page.run('Save');

      expect(testService.update).toHaveBeenCalledWith(3, expect.objectContaining({id: 3, displayName: 'Rules for rookies'}));
      expect(page.title()).toBe('Rules for rookies');
      expect(page.action('Save').enabled).toBe(false);
      expect(page.action('Practice').enabled).toBe(true);
    });

    it('is deleted after confirming', () => {
      const page = open(3);
      page.run('Delete');
      page.dialog()!.onConfirm();
      expect(testService.delete).toHaveBeenCalledWith(3);
      expect(page.notification()).toBe('Test deleted');
      expect(router.navigate).toHaveBeenCalledWith(['/tests']);
    });
  });

  it('says so when the test cannot be loaded', () => {
    testService.oneById.mockReturnValue(throwError(() => new Error('gone')));
    const page = open(3);
    expect(page.notification()).toBe('Failed to load test');
  });
});
