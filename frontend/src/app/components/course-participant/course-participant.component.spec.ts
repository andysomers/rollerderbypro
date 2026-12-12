import {TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {CourseParticipantComponent} from './course-participant.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';
import {CourseService} from '../../services/course.service';
import {CourseParticipantService} from '../../services/course-participant.service';
import {UserService} from '../../services/user.service';
import {CourseSkillService} from '../../services/course-skill.service';
import {CourseSkillUserService} from '../../services/course-skill-user.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {Action} from '../../models/action';
import {User} from '../../models/user';
import {CourseSkill} from '../../models/courses/domain/course-skill';
import {CourseSkillUser} from '../../models/courses/domain/course-skill-user';
import {CourseParticipant} from '../../models/courses/domain/course-participant';
import {CourseStatus} from '../../models/courses/domain/course-status';
import {SkillCategory} from '../../models/courses/domain/skill-category';
import {DialogOptions} from '../../models/dialog-options';

const COURSE_ID = 4;

function user(id: number, displayName: string): User {
  return {id, username: displayName.toLowerCase(), displayName} as User;
}

const USERS = [user(1, 'Jane'), user(2, 'Bob'), user(3, 'Max')];

function skill(id: number, displayName: string, category: SkillCategory, subCategory: string): CourseSkill {
  return {id, courseId: COURSE_ID, displayName, description: displayName + ' description', category, subCategory, isActive: true};
}

const SKILLS = [
  skill(21, 'Plow stop', SkillCategory.SKATE, 'Stops'),
  skill(22, 'T-stop', SkillCategory.SKATE, 'Stops'),
  skill(23, 'Crossovers', SkillCategory.SKATE, 'Footwork'),
  skill(24, 'Hip check', SkillCategory.CONTACT, 'Hits'),
];

describe('Course participant', () => {
  let participants: CourseParticipant[];
  let scores: CourseSkillUser[];
  let actions: Action[];
  let courseParticipantService: any;
  let courseSkillUserService: any;
  let router: any;
  let route: any;

  function open(participantId?: number) {
    const params = convertToParamMap(participantId
      ? {courseId: '' + COURSE_ID, participantId: '' + participantId}
      : {courseId: '' + COURSE_ID});
    route.paramMap = of(params);
    route.snapshot = {paramMap: params};
    const fixture = TestBed.createComponent(CourseParticipantComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const render = () => fixture.detectChanges();
    const pageService = TestBed.inject(PageService);
    const skillRow = (name: string) => Array.from(element.querySelectorAll<HTMLElement>('.list-item-secondary'))
      .find(row => row.querySelector('.list-text-secondary div')?.textContent!.trim() === name);
    const selects = () => Array.from(element.querySelectorAll<HTMLElement>('app-select'));
    const page = {
      title: () => pageService.page.data.title,
      action: (text: string) => pageService.page.data.allActions.find(a => a.text === text)!,
      run: (text: string) => {
        page.action(text).onClick!();
        render();
      },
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
      canOpen: (select: number) => {
        selects()[select].querySelector<HTMLElement>('.select')!.click();
        render();
        return !!selects()[select].querySelector('.dialog');
      },
      toggleActive: () => {
        element.querySelector<HTMLElement>('app-checkbox .checkbox')!.click();
        render();
      },
      isActive: () => (element.querySelector('app-checkbox .checkbox-icon app-icon') as any).name === 'checkbox_checked',
      sections: () => Array.from(element.querySelectorAll('.card-header .subtitle'))
        .map(s => s.textContent!.trim()).filter(s => s !== 'Participant Info'),
      skillList: () => Array.from(element.querySelectorAll<HTMLElement>('.list-group, .list-item-secondary .list-text-secondary > div:first-child'))
        .map(e => e.classList.contains('list-group') ? '# ' + e.textContent!.trim() : e.textContent!.trim()),
      passed: (name: string) => !skillRow(name)!.querySelector('button')!.classList.contains('list-icon-faded'),
      star: (name: string) => {
        skillRow(name)!.querySelector('button')!.click();
        render();
      },
      text: () => element.textContent!.replace(/\s+/g, ' '),
      notification: () => TestBed.inject(NotificationService).notifications$.getValue()?.text,
      dialog: () => {
        let options: DialogOptions | undefined;
        TestBed.inject(DialogService).dialogOptions$.subscribe(o => options = o).unsubscribe();
        return options;
      },
      render,
    };
    return page;
  }

  beforeEach(() => {
    participants = [{id: 7, courseId: COURSE_ID, userId: 1, status: CourseStatus.ENROLLED, isActive: true}];
    scores = [{id: 31, userId: 1, courseSkillId: 22, trainerScore: 100}];
    actions = [Action.READ, Action.EDIT, Action.DELETE];
    let nextId = 100;
    courseParticipantService = {
      oneById: vi.fn().mockImplementation((id: number) => of({...participants.find(p => p.id === id)!})),
      getActions: vi.fn().mockImplementation(() => of(actions)),
      create: vi.fn().mockImplementation((p: CourseParticipant) => {
        const created = {...p, id: nextId++};
        participants.push(created);
        return of(created);
      }),
      update: vi.fn().mockImplementation((id: number, p: CourseParticipant) => {
        participants = participants.map(existing => existing.id === id ? {...existing, ...p} : existing);
        return of(p);
      }),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    courseSkillUserService = {
      allByUserId: vi.fn().mockImplementation((userId: number) => of(scores.filter(s => s.userId === userId))),
      create: vi.fn().mockImplementation((s: CourseSkillUser) => {
        const created = {...s, id: nextId++};
        scores.push(created);
        return of(created);
      }),
      update: vi.fn().mockImplementation((id: number, s: CourseSkillUser) => {
        scores = scores.map(existing => existing.id === id ? {...existing, ...s} : existing);
        return of(s);
      }),
    };
    router = {navigate: vi.fn()};
    route = {};
    TestBed.configureTestingModule({
      declarations: [CourseParticipantComponent, SelectComponent, CheckboxComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {provide: CourseService, useValue: {oneById: () => of({id: COURSE_ID, displayName: 'Fresh meat'})}},
        {provide: CourseParticipantService, useValue: courseParticipantService},
        {provide: UserService, useValue: {getUsers: () => of(USERS)}},
        {provide: CourseSkillService, useValue: {allByCourseId: () => of(SKILLS.map(s => ({...s})))}},
        {provide: CourseSkillUserService, useValue: courseSkillUserService},
        {provide: Router, useValue: router},
        {provide: ActivatedRoute, useValue: route},
      ],
    });
  });

  describe('enrolling a skater', () => {

    it('needs a user before it can be saved', () => {
      const page = open();
      expect(page.title()).toBe('New Participant');
      expect(page.action('Save').enabled).toBe(false);
      expect(page.shown(1)).toBe('Enrolled');
      expect(page.isActive()).toBe(true);

      page.choose(0, 'Bob');

      expect(page.title()).toBe('Bob');
      expect(page.action('Save').enabled).toBe(true);
    });

    it('creates the participant and opens it', () => {
      const page = open();
      page.choose(0, 'Bob');
      page.choose(1, 'Passed');
      page.toggleActive();

      page.run('Save');

      expect(courseParticipantService.create).toHaveBeenCalledWith({
        id: undefined, courseId: COURSE_ID, userId: 2, status: CourseStatus.PASSED, isActive: false,
      });
      expect(router.navigate).toHaveBeenCalledWith(['/courses', COURSE_ID, 'participants', 100]);
    });

    it('stays on an empty form to add another one', () => {
      const page = open();
      page.choose(0, 'Bob');

      page.run('Save & Add Another');

      expect(courseParticipantService.create).toHaveBeenCalledTimes(1);
      expect(page.notification()).toBe('Participant added: Bob');
      expect(router.navigate).not.toHaveBeenCalled();
      expect(page.title()).toBe('New Participant');
      expect(page.shown(0)).toBe('');
      expect(page.action('Save').enabled).toBe(false);
    });

    it('says so when the participant cannot be created', () => {
      courseParticipantService.create.mockReturnValue(throwError(() => new Error('conflict')));
      const page = open();
      page.choose(0, 'Bob');
      page.run('Save');
      expect(page.notification()).toBe('Failed to create Participant');
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('an enrolled skater', () => {

    it('shows who it is, without letting the user be changed', () => {
      const page = open(7);
      expect(page.title()).toBe('Jane');
      expect(page.shown(0)).toBe('Jane');
      expect(page.canOpen(0)).toBe(false);
      expect(page.action('Save').enabled).toBe(false);
      expect(page.action('Save & Add Another').visible).toBe(false);
    });

    it('saves a changed status', () => {
      const page = open(7);
      page.choose(1, 'Passed');
      expect(page.action('Save').enabled).toBe(true);

      page.run('Save');

      expect(courseParticipantService.update).toHaveBeenCalledWith(7, expect.objectContaining({
        id: 7, userId: 1, status: CourseStatus.PASSED, isActive: true,
      }));
      expect(page.shown(1)).toBe('Passed');
      expect(page.action('Save').enabled).toBe(false);
    });

    it('lists the course skills by category and subcategory', () => {
      const page = open(7);
      expect(page.sections()).toEqual(['Skate Skills', 'Contact Skills']);
      expect(page.skillList()).toEqual([
        '# Footwork', 'Crossovers',
        '# Stops', 'Plow stop', 'T-stop',
        '# Hits', 'Hip check',
      ]);
    });

    it('shows which skills the skater has passed', () => {
      const page = open(7);
      expect(page.passed('T-stop')).toBe(true);
      expect(page.passed('Plow stop')).toBe(false);
    });

    it('marks a skill as passed', () => {
      const page = open(7);
      page.star('Plow stop');
      expect(courseSkillUserService.create).toHaveBeenCalledWith({userId: 1, courseSkillId: 21, trainerScore: 100});
      expect(page.notification()).toBe('New score added');
      expect(page.passed('Plow stop')).toBe(true);
    });

    it('takes a passed skill back', () => {
      const page = open(7);
      page.star('T-stop');
      expect(courseSkillUserService.update).toHaveBeenCalledWith(31, expect.objectContaining({trainerScore: undefined}));
      expect(page.notification()).toBe('Score updated');
      expect(page.passed('T-stop')).toBe(false);

      page.star('T-stop');
      expect(courseSkillUserService.update).toHaveBeenLastCalledWith(31, expect.objectContaining({trainerScore: 100}));
      expect(page.passed('T-stop')).toBe(true);
    });

    it('keeps the star as it was when the score cannot be saved', () => {
      courseSkillUserService.update.mockReturnValue(throwError(() => new Error('offline')));
      const page = open(7);
      page.star('T-stop');
      expect(page.notification()).toBe('Failed to update score');
      expect(page.passed('T-stop')).toBe(true);
    });

    it('is deleted after confirming', () => {
      const page = open(7);
      page.run('Delete');
      expect(courseParticipantService.delete).not.toHaveBeenCalled();

      page.dialog()!.onConfirm();

      expect(courseParticipantService.delete).toHaveBeenCalledWith(7);
      expect(router.navigate).toHaveBeenCalledWith(['/courses', COURSE_ID, 'participants']);
      expect(page.notification()).toBe('Participant deleted');
    });
  });

  it('is read-only without edit rights', () => {
    actions = [Action.READ];
    const page = open(7);
    expect(page.action('Save').visible).toBe(false);
    expect(page.action('Delete').visible).toBe(false);
    expect(page.canOpen(0)).toBe(false);
    expect(page.sections()).toEqual([]);
    expect(page.text()).not.toContain('Status');
  });

  it('says so when the participant cannot be loaded', () => {
    courseParticipantService.oneById.mockReturnValue(throwError(() => new Error('gone')));
    open(7);
    expect(TestBed.inject(NotificationService).notifications$.getValue()?.text).toBe('Failed to load Participant');
  });
});
