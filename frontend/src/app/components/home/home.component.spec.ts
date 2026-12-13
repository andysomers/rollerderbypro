import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { BehaviorSubject, NEVER, of, throwError, map } from 'rxjs';
import { HomeComponent } from './home.component';
import { SessionService } from '../../services/session.service';
import { TestService } from '../../services/test.service';
import { GameService } from '../../services/game.service';
import { TeamService } from '../../services/team.service';
import { CourseService } from '../../services/course.service';
import { CourseParticipantService } from '../../services/course-participant.service';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { TenantService } from '../../services/tenant.service';
import { UserService } from '../../services/user.service';
import { ThemeService } from '../../services/theme.service';
import { NotificationService } from '../../services/notification.service';
import { PageService } from '../../services/page.service';
import { PageState } from '../../models/page.state';
import { TestType } from '../../models/learning/domain/test-type';
import { CourseStatus } from '../../models/courses/domain/course-status';
import { Scope } from '../../models/scope';

const ALL_SCOPES = [
  Scope.HOME_READ,
  Scope.GAMES_READ,
  Scope.TEAMS_READ,
  Scope.TESTS_READ,
  Scope.LIVE_READ,
  Scope.COURSES_READ,
  Scope.SKILLS_READ,
];

function tenant(id: number, over: any = {}): any {
  return {
    id,
    name: 'League ' + id,
    shortName: '',
    description: '',
    primaryColor: '#ff0000',
    secondaryColor: '#00ff00',
    logoData: '',
    ...over,
  };
}

function local(day: string, hh = 18, mm = 0): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

describe('HomeComponent', () => {
  let sessionService: any,
    testService: any,
    gameService: any,
    teamService: any,
    courseService: any,
    participantService: any,
    skillService: any,
    skillUserService: any,
    tenantService: any,
    userService: any,
    themeService: any,
    notificationService: any,
    router: any,
    session$: BehaviorSubject<any>,
    pageState: PageState;

  function baseSession(over: any = {}): any {
    return {
      userId: 5,
      displayName: 'Jane',
      scopes: ALL_SCOPES.map((s) => s as string),
      tenantIds: [1, 2],
      currentTenantId: 1,
      derbyNumbers: { 1: '42' },
      ...over,
    };
  }

  function scopes(...list: Scope[]): string[] {
    return list.map((s) => s as string);
  }

  function create(sessionOver: any = {}): ComponentFixture<HomeComponent> {
    session$ = new BehaviorSubject<any>(baseSession(sessionOver));
    sessionService = {
      session$,
      get session() {
        return session$.value;
      },
      hasScope: (scope: Scope) =>
        session$.pipe(map((s) => !!s && s.scopes.includes(scope as string))),
      withCurrentTenant: vi
        .fn()
        .mockImplementation((id: number) =>
          session$.next({ ...session$.value, currentTenantId: id }),
        ),
      refreshToken: vi.fn().mockReturnValue(of(true)),
    };
    pageState = PageState.create({} as Router);
    TestBed.configureTestingModule({
      imports: [CommonModule, HomeComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: Router, useValue: router },
        { provide: SessionService, useValue: sessionService },
        { provide: TestService, useValue: testService },
        { provide: GameService, useValue: gameService },
        { provide: TeamService, useValue: teamService },
        { provide: CourseService, useValue: courseService },
        { provide: CourseParticipantService, useValue: participantService },
        { provide: CourseSkillService, useValue: skillService },
        { provide: CourseSkillUserService, useValue: skillUserService },
        { provide: TenantService, useValue: tenantService },
        { provide: UserService, useValue: userService },
        { provide: ThemeService, useValue: themeService },
        { provide: NotificationService, useValue: notificationService },
        {
          provide: PageService,
          useValue: {
            invoke: (fn: (p: PageState) => PageState) => {
              pageState = fn(pageState);
            },
          },
        },
      ],
    })
      // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
      .overrideComponent(HomeComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    return fixture;
  }

  const q = (f: ComponentFixture<any>, sel: string) =>
    f.nativeElement.querySelector(sel) as HTMLElement | null;
  const qa = (f: ComponentFixture<any>, sel: string) =>
    Array.from(f.nativeElement.querySelectorAll(sel)) as HTMLElement[];
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const cardIds = (f: ComponentFixture<any>) =>
    qa(f, '[data-testid$="-card"]').map((e) => e.getAttribute('data-testid'));

  beforeEach(() => {
    // "Now" is Saturday 2024-06-15 12:00 local time.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15, 12, 0));
    testService = { all: vi.fn().mockReturnValue(of([])) };
    gameService = { all: vi.fn().mockReturnValue(of([])) };
    teamService = {
      getTeams: vi.fn().mockReturnValue(
        of([
          { id: 10, leagueId: 1, displayName: 'Alpha' },
          { id: 20, leagueId: 1, displayName: 'Beta' },
        ]),
      ),
    };
    courseService = { all: vi.fn().mockReturnValue(of([])) };
    participantService = { allByUserId: vi.fn().mockReturnValue(of([])) };
    skillService = { all: vi.fn().mockReturnValue(of([])) };
    skillUserService = { allByUserId: vi.fn().mockReturnValue(of([])) };
    tenantService = {
      getTenants: vi.fn().mockReturnValue(of([tenant(1), tenant(2)])),
    };
    userService = { setCurrentTenant: vi.fn() };
    themeService = {
      badgeColors: vi
        .fn()
        .mockReturnValue({ background: '#111111', text: '#eeeeee' }),
      applyTenant: vi.fn(),
      reset: vi.fn(),
    };
    notificationService = { show: vi.fn() };
    router = { navigate: vi.fn() };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('access and loading', () => {
    it('greets the user by name in the page title', () => {
      create();
      expect(pageState.data.title).toBe('Hi, Jane!');
      expect(pageState.data.showMenu).toBe(true);
    });

    it('without home access nothing is shown or requested', () => {
      const f = create({
        scopes: scopes(Scope.GAMES_READ, Scope.TESTS_READ, Scope.COURSES_READ),
      });
      expect(q(f, '[data-testid="home-root"]')).toBeNull();
      expect(testService.all).not.toHaveBeenCalled();
      expect(gameService.all).not.toHaveBeenCalled();
      expect(courseService.all).not.toHaveBeenCalled();
    });

    it('only requests what the scopes allow', () => {
      create({ scopes: scopes(Scope.HOME_READ, Scope.TESTS_READ) });
      expect(testService.all).toHaveBeenCalledTimes(1);
      expect(gameService.all).not.toHaveBeenCalled();
      expect(teamService.getTeams).not.toHaveBeenCalled();
      expect(courseService.all).not.toHaveBeenCalled();
      expect(participantService.allByUserId).not.toHaveBeenCalled();
      expect(skillService.all).not.toHaveBeenCalled();
      expect(skillUserService.allByUserId).not.toHaveBeenCalled();
    });

    it('requests the personal course data for the signed-in user', () => {
      create();
      expect(participantService.allByUserId).toHaveBeenCalledWith(5);
      expect(skillUserService.allByUserId).toHaveBeenCalledWith(5);
    });

    it('shows the loading indicator and no cards until the data arrived', () => {
      testService.all.mockReturnValue(NEVER);
      const f = create();
      expect(q(f, 'app-loading')).not.toBeNull();
      expect(q(f, '.cards')).toBeNull();
    });

    it('a failed load shows an error and stops loading', () => {
      testService.all.mockReturnValue(throwError(() => new Error('x')));
      const f = create();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to load home page',
      });
      expect(q(f, 'app-loading')).toBeNull();
    });

    it('an empty account shows only the league card', () => {
      const f = create();
      expect(cardIds(f)).toEqual(['home-tenant-card']);
    });
  });

  describe('current league card', () => {
    it('shows the league name, description and the derby number for that league', () => {
      tenantService.getTenants.mockReturnValue(
        of([
          tenant(1, { name: 'Rollers', description: 'Best league' }),
          tenant(2),
        ]),
      );
      const f = create();
      const card = q(f, '[data-testid="home-tenant-card"]');
      expect(text(card)).toContain('Rollers');
      expect(text(card)).toContain('Best league');
      expect(text(q(f, '[data-testid="home-derby-number"]'))).toContain('42');
    });

    it('hides the derby number when the user has none in this league', () => {
      const f = create({ derbyNumbers: { 2: '7' } });
      expect(q(f, '[data-testid="home-derby-number"]')).toBeNull();
    });

    it('shows the initials badge when the league has no logo, the logo otherwise', () => {
      tenantService.getTenants.mockReturnValue(
        of([tenant(1, { shortName: ' abcde ' }), tenant(2)]),
      );
      let f = create();
      expect(text(q(f, '.home-tenant-logo span'))).toBe('ABCD');
      expect(q(f, '.home-tenant-logo img')).toBeNull();
      expect(q(f, '.home-tenant-logo')!.style.backgroundColor).toBe(
        'rgb(17, 17, 17)',
      );
      expect(q(f, '.home-tenant-logo')!.style.color).toBe('rgb(238, 238, 238)');
      TestBed.resetTestingModule();

      tenantService.getTenants.mockReturnValue(
        of([
          tenant(1, {
            name: 'Rollers',
            logoData: 'data:image/png;base64,AAAA',
          }),
          tenant(2),
        ]),
      );
      f = create();
      const img = q(f, '.home-tenant-logo img') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('data:image/png;base64,AAAA');
      expect(img.getAttribute('alt')).toBe('Rollers logo');
    });

    it('offers to change the league only when the user belongs to several', () => {
      let f = create({ tenantIds: [1, 2] });
      expect(text(q(f, '.home-tenant-change-button'))).toBe('Change');
      TestBed.resetTestingModule();

      f = create({ tenantIds: [1] });
      expect(q(f, '.home-tenant-change-button')).toBeNull();
    });

    it('has no league card without a current league', () => {
      const f = create({ currentTenantId: null });
      expect(q(f, '[data-testid="home-tenant-card"]')).toBeNull();
      expect(tenantService.getTenants).not.toHaveBeenCalled();
    });

    it('falls back to the current league alone when the session lists none of the loaded ones', () => {
      const f = create({ tenantIds: [9] });
      expect(f.componentInstance.availableTenants.map((t) => t.id)).toEqual([
        1,
      ]);
      expect(q(f, '.home-tenant-change-button')).toBeNull();
    });

    it('a failed league lookup hides the league card', () => {
      tenantService.getTenants.mockReturnValue(
        throwError(() => new Error('x')),
      );
      const f = create();
      expect(q(f, '[data-testid="home-tenant-card"]')).toBeNull();
      expect(f.componentInstance.availableTenants).toEqual([]);
    });

    it('badge text: short name upper-cased and cut to 4, else the compact name, else TEN', () => {
      const comp = create().componentInstance;
      expect(comp.tenantBadge(tenant(1, { shortName: 'rd' }))).toBe('RD');
      expect(
        comp.tenantBadge(tenant(1, { shortName: '  ', name: 'The Rollers' })),
      ).toBe('THER');
      expect(
        comp.tenantBadge(tenant(1, { shortName: undefined, name: 'ab' })),
      ).toBe('AB');
      expect(comp.tenantBadge(tenant(1, { shortName: '', name: '   ' }))).toBe(
        'TEN',
      );
    });
  });

  describe('study corner', () => {
    const mandatory = (id: number, over: any = {}) => ({
      id,
      displayName: 'Rules ' + id,
      description: 'Learn rules ' + id,
      type: TestType.MANDATORY,
      isPublic: true,
      ...over,
    });
    const practice = (id: number) => ({
      id,
      displayName: 'Practice ' + id,
      description: '',
      type: TestType.PRACTICE,
      isPublic: true,
    });

    it('lists each public mandatory test as a tile that opens the test', () => {
      testService.all.mockReturnValue(
        of([mandatory(1), mandatory(2), mandatory(3, { isPublic: false })]),
      );
      const f = create();
      const tiles = qa(f, '[data-testid^="home-test-tile-"]');
      expect(tiles.map((t) => t.getAttribute('data-testid'))).toEqual([
        'home-test-tile-1',
        'home-test-tile-2',
      ]);
      expect(text(tiles[1])).toContain('Rules 2');
      expect(text(tiles[1])).toContain('Learn rules 2');
      expect(text(tiles[1])).toContain('Fill In');
      tiles[1].click();
      expect(router.navigate).toHaveBeenCalledWith(['/tests', 2]);
    });

    it('offers the practice library only when other tests exist, and opens the test list', () => {
      testService.all.mockReturnValue(of([mandatory(1)]));
      let f = create();
      expect(q(f, '[data-testid="home-test-explore"]')).toBeNull();
      expect(q(f, '[data-testid="home-study-card"]')).not.toBeNull();
      TestBed.resetTestingModule();

      testService.all.mockReturnValue(of([mandatory(1), practice(4)]));
      f = create();
      const explore = q(f, '[data-testid="home-test-explore"]')!;
      expect(text(explore)).toContain('Practice Library');
      explore.click();
      expect(router.navigate).toHaveBeenCalledWith(['/tests']);
    });

    it('a user with only practice tests still gets the card, without mandatory tiles', () => {
      testService.all.mockReturnValue(of([practice(4)]));
      const f = create();
      expect(q(f, '[data-testid="home-study-card"]')).not.toBeNull();
      expect(qa(f, '[data-testid^="home-test-tile-"]')).toEqual([]);
    });

    it('is hidden when there are no tests', () => {
      const f = create();
      expect(q(f, '[data-testid="home-study-card"]')).toBeNull();
    });
  });

  describe('games', () => {
    const game = (id: number, over: any = {}) => ({
      id,
      teamId1: 10,
      teamId2: 20,
      isLive: false,
      isFinished: false,
      location: '',
      ...over,
    });

    it('shows the live game first with matchup, start, location and opens its stats', () => {
      gameService.all.mockReturnValue(
        of([
          game(1, {
            isLive: true,
            startDate: local('2024-06-15', 11, 30),
            location: ' Arena ',
          }),
          game(2, { startDate: local('2024-06-20', 18, 30) }),
        ]),
      );
      const f = create();
      const live = q(f, '[data-testid="home-live-tile"]')!;
      expect(text(live)).toContain('Alpha vs Beta');
      expect(text(live)).toContain('2024-06-15 11:30 @ Arena');
      expect(text(live)).toContain('Live Now');
      live.click();
      expect(router.navigate).toHaveBeenCalledWith(['/games', 1, 'stats', '']);
    });

    it('a game with no start date shows only the location, one without a location only the date', () => {
      gameService.all.mockReturnValue(
        of([
          game(1, { isLive: true, location: 'Hall' }),
          game(2, { startDate: local('2024-06-20', 18, 30) }),
        ]),
      );
      const f = create();
      expect(
        text(q(f, '[data-testid="home-live-tile"] .home-tile-subtitle')),
      ).toBe('Hall');
      expect(
        text(q(f, '[data-testid="home-game-upcoming-2"] .home-tile-subtitle')),
      ).toBe('2024-06-20 18:30');
    });

    it('a live game appears once: not also as upcoming or recent', () => {
      gameService.all.mockReturnValue(
        of([game(1, { isLive: true, startDate: local('2024-06-20') })]),
      );
      const f = create();
      expect(qa(f, '[data-testid^="home-game-"]')).toEqual([]);
      expect(q(f, '[data-testid="home-live-tile"]')).not.toBeNull();
    });

    it('lists upcoming games as "Upcoming" tiles that open the game', () => {
      gameService.all.mockReturnValue(
        of([game(2, { startDate: local('2024-06-20') })]),
      );
      const f = create();
      const tile = q(f, '[data-testid="home-game-upcoming-2"]')!;
      expect(text(tile)).toContain('Upcoming');
      expect(q(f, '[data-testid="home-live-tile"]')).toBeNull();
      tile.click();
      expect(router.navigate).toHaveBeenCalledWith(['/games', 2]);
    });

    it('recent games show the score, including 0, or "Finished" without a score', () => {
      gameService.all.mockReturnValue(
        of([
          game(3, { startDate: local('2024-06-10'), score1: 3, score2: 5 }),
          game(4, { startDate: local('2024-06-01') }),
          game(5, { startDate: local('2024-05-20'), score1: 0 }),
        ]),
      );
      const f = create();
      expect(text(q(f, '[data-testid="home-game-recent-3"] .home-score'))).toBe(
        '3-5',
      );
      expect(q(f, '[data-testid="home-game-recent-4"] .home-score')).toBeNull();
      expect(
        text(q(f, '[data-testid="home-game-recent-4"] .tile-bottom')),
      ).toBe('Finished');
      expect(text(q(f, '[data-testid="home-game-recent-5"] .home-score'))).toBe(
        '0-0',
      );
    });

    it('unknown teams are shown as Team 1 / Team 2', () => {
      teamService.getTeams.mockReturnValue(of([]));
      gameService.all.mockReturnValue(
        of([game(2, { startDate: local('2024-06-20') })]),
      );
      const f = create();
      expect(
        text(q(f, '[data-testid="home-game-upcoming-2"] .home-tile-title')),
      ).toBe('Team 1 vs Team 2');
    });

    it('offers the game archive whenever there are games, and opens the games list', () => {
      gameService.all.mockReturnValue(of([game(1)])); // no start date: neither upcoming nor recent
      const f = create();
      const tiles = qa(f, '[data-testid="home-games-card"] .home-tile');
      expect(tiles.length).toBe(1);
      expect(text(tiles[0])).toContain('Game Archive');
      tiles[0].click();
      expect(router.navigate).toHaveBeenCalledWith(['/games']);
    });

    it('the games card is hidden without games or without live access', () => {
      let f = create();
      expect(q(f, '[data-testid="home-games-card"]')).toBeNull();
      TestBed.resetTestingModule();

      gameService.all.mockReturnValue(
        of([game(1, { startDate: local('2024-06-20') })]),
      );
      f = create({
        scopes: scopes(Scope.HOME_READ, Scope.GAMES_READ, Scope.TEAMS_READ),
      });
      expect(q(f, '[data-testid="home-games-card"]')).toBeNull();
    });

    it('cards order: a live game goes above study and courses, otherwise below them', () => {
      const tests = [
        {
          id: 1,
          displayName: 'T',
          description: '',
          type: TestType.MANDATORY,
          isPublic: true,
        },
      ];
      const courses = [
        {
          id: 1,
          displayName: 'C',
          description: '',
          category: 'A',
          isActive: true,
        },
      ];
      testService.all.mockReturnValue(of(tests));
      courseService.all.mockReturnValue(of(courses));
      gameService.all.mockReturnValue(
        of([game(2, { startDate: local('2024-06-20') })]),
      );
      let f = create();
      expect(cardIds(f)).toEqual([
        'home-tenant-card',
        'home-study-card',
        'home-courses-card',
        'home-games-card',
      ]);
      TestBed.resetTestingModule();

      gameService.all.mockReturnValue(of([game(2, { isLive: true })]));
      f = create();
      expect(cardIds(f)).toEqual([
        'home-tenant-card',
        'home-games-card',
        'home-study-card',
        'home-courses-card',
      ]);
    });
  });

  describe('courses', () => {
    const course = (id: number, displayName: string, category = 'A') => ({
      id,
      displayName,
      description: 'About ' + id,
      category,
      isActive: true,
    });
    const participant = (
      courseId: number,
      status: CourseStatus,
      over: any = {},
    ) => ({
      id: courseId,
      courseId,
      userId: 5,
      status,
      isActive: true,
      ...over,
    });
    const skill = (id: number, courseId: number, isActive = true) => ({
      id,
      courseId,
      isActive,
    });
    const skillUser = (courseSkillId: number, trainerScore?: number) => ({
      id: courseSkillId,
      userId: 5,
      courseSkillId,
      trainerScore,
    });

    function setup() {
      courseService.all.mockReturnValue(
        of([
          course(1, '[02] Basics'),
          course(2, '[01] Intro'),
          course(3, 'Not joined'),
          course(4, 'Extra', 'B'),
        ]),
      );
      participantService.allByUserId.mockReturnValue(
        of([
          participant(1, CourseStatus.ENROLLED),
          participant(2, CourseStatus.PASSED),
          participant(4, CourseStatus.ENROLLED),
        ]),
      );
      skillService.all.mockReturnValue(
        of([skill(11, 1), skill(12, 1), skill(13, 1, false)]),
      );
      skillUserService.allByUserId.mockReturnValue(
        of([skillUser(11, 70), skillUser(12, 59), skillUser(13, 100)]),
      );
      return create();
    }

    it('lists only the courses the user takes or passed, sorted, without sort prefixes', () => {
      const f = setup();
      const tiles = qa(f, '[data-testid="home-courses-card"] .home-tile');
      expect(
        tiles.map((t) => text(t.querySelector('.home-tile-title'))),
      ).toEqual(['Intro', 'Basics', 'Extra', 'Course Catalog']);
      expect(text(tiles[0].querySelector('.home-tile-subtitle'))).toBe(
        'About 2',
      );
    });

    it('shows progress: passed, skills passed of active skills (pass mark 60), or in progress', () => {
      const f = setup();
      const bottoms = qa(
        f,
        '[data-testid="home-courses-card"] .home-tile .tile-bottom',
      ).map(text);
      // 70 passes, 59 does not, and the inactive skill 13 does not count
      expect(bottoms).toEqual([
        'Passed',
        '1/2 skills',
        'In progress',
        'Explore Courses',
      ]);
    });

    it('shows the progress bar only for an enrolled course with skills', () => {
      const f = setup();
      const tiles = qa(f, '[data-testid="home-courses-card"] .home-tile');
      expect(tiles[0].querySelector('app-course-progress')).toBeNull(); // passed
      expect(tiles[1].querySelector('app-course-progress')).not.toBeNull(); // enrolled, 2 skills
      expect(tiles[2].querySelector('app-course-progress')).toBeNull(); // enrolled, no skills
    });

    it('a tile opens its course, the catalog tile opens the course list', () => {
      const f = setup();
      const tiles = qa(f, '[data-testid="home-courses-card"] .home-tile');
      tiles[1].click();
      expect(router.navigate).toHaveBeenLastCalledWith(['/courses', 1]);
      tiles[3].click();
      expect(router.navigate).toHaveBeenLastCalledWith(['/courses']);
    });

    it('a user who has not joined any course still gets the catalog tile', () => {
      courseService.all.mockReturnValue(of([course(3, 'Not joined')]));
      const f = create();
      const tiles = qa(f, '[data-testid="home-courses-card"] .home-tile');
      expect(
        tiles.map((t) => text(t.querySelector('.home-tile-title'))),
      ).toEqual(['Course Catalog']);
    });

    it('an inactive enrollment does not show the course', () => {
      courseService.all.mockReturnValue(of([course(1, 'Basics')]));
      participantService.allByUserId.mockReturnValue(
        of([participant(1, CourseStatus.ENROLLED, { isActive: false })]),
      );
      const f = create();
      expect(qa(f, '[data-testid="home-courses-card"] .home-tile').length).toBe(
        1,
      );
    });

    it('the courses card is hidden when no course exists', () => {
      const f = create();
      expect(q(f, '[data-testid="home-courses-card"]')).toBeNull();
    });
  });

  describe('changing the league', () => {
    function setup(over: any = {}) {
      const f = create(over);
      return f.componentInstance;
    }

    it('lets the user choose between their leagues only', () => {
      tenantService.getTenants.mockReturnValue(
        of([tenant(1), tenant(2), tenant(3)]),
      );
      const comp = setup({ tenantIds: [1, 2] });
      expect(comp.tenantIdValues).toEqual([1, 2]);
      expect(comp.availableTenants.map((t) => t.id)).toEqual([1, 2]);
    });

    it('switching saves the league, applies its theme, refreshes the token and reloads', () => {
      userService.setCurrentTenant.mockReturnValue(of({ currentTenantId: 2 }));
      const comp = setup();
      testService.all.mockClear();

      comp.changeCurrentTenant(2);

      expect(userService.setCurrentTenant).toHaveBeenCalledWith(2);
      expect(sessionService.withCurrentTenant).toHaveBeenCalledWith(2);
      expect(themeService.applyTenant).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
      );
      expect(sessionService.refreshToken).toHaveBeenCalledTimes(1);
      expect(testService.all).toHaveBeenCalledTimes(1);
      expect(comp.state$.getValue().data.currentTenant?.id).toBe(2);
      expect(comp.switchingTenant).toBe(false);
    });

    it('uses the league the server persisted when it differs from the request', () => {
      userService.setCurrentTenant.mockReturnValue(of({ currentTenantId: 2 }));
      const comp = setup();
      comp.changeCurrentTenant(3); // asks for league 3, the server stored 2
      expect(userService.setCurrentTenant).toHaveBeenCalledWith(3);
      expect(sessionService.withCurrentTenant).toHaveBeenCalledWith(2);
      expect(themeService.applyTenant).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
      );
    });

    it('a league outside the loaded ones resets the theme instead', () => {
      userService.setCurrentTenant.mockReturnValue(of({ currentTenantId: 9 }));
      const comp = setup();
      comp.changeCurrentTenant(9);
      expect(themeService.applyTenant).not.toHaveBeenCalled();
      expect(themeService.reset).toHaveBeenCalledTimes(1);
      expect(comp.state$.getValue().data.currentTenant).toBeUndefined();
    });

    it('the same league or a non-number does nothing', () => {
      const comp = setup();
      comp.changeCurrentTenant(1);
      comp.changeCurrentTenant('abc');
      comp.changeCurrentTenant(undefined);
      expect(userService.setCurrentTenant).not.toHaveBeenCalled();
    });

    it('does not reload when the token could not be refreshed', () => {
      userService.setCurrentTenant.mockReturnValue(of({ currentTenantId: 2 }));
      const comp = setup();
      sessionService.refreshToken.mockReturnValue(of(false));
      testService.all.mockClear();
      comp.changeCurrentTenant(2);
      expect(testService.all).not.toHaveBeenCalled();
      expect(comp.switchingTenant).toBe(false);
    });

    it('a failed save shows an error and allows another try', () => {
      userService.setCurrentTenant.mockReturnValue(
        throwError(() => new Error('x')),
      );
      const comp = setup();
      comp.changeCurrentTenant(2);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to change current league',
      });
      expect(comp.switchingTenant).toBe(false);
      expect(sessionService.withCurrentTenant).not.toHaveBeenCalled();
    });
  });
});
