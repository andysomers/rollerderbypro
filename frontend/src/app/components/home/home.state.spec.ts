import {HomeState} from './home.state';
import {TestType} from '../../models/learning/domain/test-type';
import {CourseStatus} from '../../models/courses/domain/course-status';

describe('HomeState derby number', () => {
  const session: any = {derbyNumbers: {1: '7', 2: '8', 3: ''}};

  function derbyNumber(tenantId?: number): string {
    const tenant: any = tenantId ? {id: tenantId} : undefined;
    return HomeState.create().withSession(session).withCurrentTenant(tenant).derbyNumber;
  }

  it('is the number in the current tenant', () => {
    expect(derbyNumber(1)).toBe('7');
    expect(derbyNumber(2)).toBe('8');
  });

  it('is empty when the tenant has an empty number saved', () => {
    expect(derbyNumber(3)).toBe('');
  });

  it('is empty when the tenant has no number', () => {
    expect(derbyNumber(4)).toBe('');
  });

  it('is empty without a current tenant', () => {
    expect(derbyNumber(undefined)).toBe('');
  });

  it('is empty without a session', () => {
    expect(HomeState.create().withCurrentTenant({id: 1} as any).derbyNumber).toBe('');
  });
});

describe('HomeState.refresh', () => {
  // "Now" is Saturday 2024-06-15 12:00 UTC.
  const NOW = new Date('2024-06-15T12:00:00Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function game(id: number, over: any = {}): any {
    return {id, teamId1: 10, teamId2: 20, isLive: false, isFinished: false, ...over};
  }

  function at(isoDay: string): Date {
    return new Date(`${isoDay}T18:00:00Z`);
  }

  function refresh(games: any[], teams: any[] = [], tests: any[] = []): HomeState {
    return HomeState.create().refresh(tests, games, teams, [], [], [], []);
  }

  const ids = (infos: {game: {id: number}}[]) => infos.map(i => i.game.id);

  describe('tests', () => {
    const mandatoryPublic = {id: 1, type: TestType.MANDATORY, isPublic: true};
    const mandatoryPrivate = {id: 2, type: TestType.MANDATORY, isPublic: false};
    const regular = {id: 3, type: TestType.TEST, isPublic: true};
    const practice = {id: 4, type: TestType.PRACTICE, isPublic: false};

    it('lists only public mandatory tests as mandatory', () => {
      const state = refresh([], [], [mandatoryPublic, mandatoryPrivate, regular, practice]);
      expect(state.data.mandatoryTests.map(t => t.id)).toEqual([1]);
    });

    it('lists every non-mandatory test as other, public or not; a non-public mandatory test is in neither list but stays in tests', () => {
      const state = refresh([], [], [mandatoryPublic, mandatoryPrivate, regular, practice]);
      expect(state.data.otherTests.map(t => t.id)).toEqual([3, 4]);
      expect(state.data.tests.map(t => t.id)).toEqual([1, 2, 3, 4]);
    });

    it('stops loading', () => {
      expect(HomeState.create().data.loading).toBe(true);
      expect(refresh([]).data.loading).toBe(false);
    });
  });

  describe('games', () => {
    it('has no games for an empty list', () => {
      const state = refresh([]);
      expect(state.data.hasGames).toBe(false);
      expect(state.data.liveGameInfo).toBeUndefined();
      expect(state.data.upcomingGameInfos).toEqual([]);
      expect(state.data.recentGameInfos).toEqual([]);
    });

    it('has games even when none is live, upcoming or recent (no start date)', () => {
      const state = refresh([game(1)]);
      expect(state.data.hasGames).toBe(true);
      expect(state.data.liveGameInfo).toBeUndefined();
      expect(state.data.upcomingGameInfos).toEqual([]);
      expect(state.data.recentGameInfos).toEqual([]);
    });

    it('picks the live game and keeps it out of upcoming and recent, whatever its start date', () => {
      const state = refresh([
        game(1, {isLive: true, startDate: at('2024-06-20')}),
        game(2, {isLive: true, startDate: at('2024-06-10')}),
      ]);
      // The first live game is shown; neither appears in the other lists.
      expect(state.data.liveGameInfo?.game.id).toBe(1);
      expect(state.data.upcomingGameInfos).toEqual([]);
      expect(state.data.recentGameInfos).toEqual([]);
    });

    it('upcoming has the three nearest future games, recent the three latest past games', () => {
      const state = refresh([
        game(1, {startDate: at('2024-06-19')}),
        game(2, {startDate: at('2024-06-16')}),
        game(3, {startDate: at('2024-06-18')}),
        game(4, {startDate: at('2024-06-17')}),
        game(5, {startDate: at('2024-06-11')}),
        game(6, {startDate: at('2024-06-14')}),
        game(7, {startDate: at('2024-06-12')}),
        game(8, {startDate: at('2024-06-13')}),
      ]);
      // Upcoming: 16th, 17th, 18th = games 2, 4, 3 (19th, game 1, is the fourth and left out).
      expect([...ids(state.data.upcomingGameInfos)].sort()).toEqual([2, 3, 4]);
      // Recent, latest first: 14th, 13th, 12th = games 6, 8, 7 (11th, game 5, is left out).
      expect(ids(state.data.recentGameInfos)).toEqual([6, 8, 7]);
    });

    it('shows fewer than three when there are fewer, and ignores games without a start date', () => {
      const state = refresh([
        game(1, {startDate: at('2024-06-16')}),
        game(2, {startDate: at('2024-06-14')}),
        game(3),
      ]);
      expect(ids(state.data.upcomingGameInfos)).toEqual([1]);
      expect(ids(state.data.recentGameInfos)).toEqual([2]);
    });

    it('treats a game starting exactly now as neither upcoming nor recent', () => {
      const state = refresh([game(1, {startDate: NOW})]);
      expect(state.data.upcomingGameInfos).toEqual([]);
      expect(state.data.recentGameInfos).toEqual([]);
      expect(state.data.hasGames).toBe(true);
    });

    it('moves a game from upcoming to recent when the time passes', () => {
      const games = [game(1, {startDate: at('2024-06-16')})];
      expect(ids(refresh(games).data.upcomingGameInfos)).toEqual([1]);

      vi.setSystemTime(new Date('2024-06-17T00:00:00Z'));

      const later = refresh(games);
      expect(later.data.upcomingGameInfos).toEqual([]);
      expect(ids(later.data.recentGameInfos)).toEqual([1]);
    });
  });

  describe('game info', () => {
    const teams = [
      {id: 10, leagueId: 1, displayName: 'Rose City'},
      {id: 20, leagueId: 1, displayName: 'Rat City'},
    ];

    function info(over: any, teamList: any[] = teams) {
      return refresh([game(1, {isLive: true, ...over})], teamList).data.liveGameInfo!;
    }

    it('names the matchup after the two teams', () => {
      expect(info({}).matchup).toBe('Rose City vs Rat City');
    });

    it('falls back to "Team 1" / "Team 2" for an unknown team', () => {
      expect(info({teamId1: 99}).matchup).toBe('Team 1 vs Rat City');
      expect(info({teamId2: 99}).matchup).toBe('Rose City vs Team 2');
      expect(info({}, []).matchup).toBe('Team 1 vs Team 2');
    });

    it('has no score while both scores are missing', () => {
      expect(info({}).hasScore).toBe(false);
      expect(info({score1: null, score2: null}).hasScore).toBe(false);
    });

    it('has a score once either team has one, and 0 counts', () => {
      expect(info({score1: 0}).hasScore).toBe(true);
      expect(info({score2: 0}).hasScore).toBe(true);
      expect(info({score1: null, score2: 12}).hasScore).toBe(true);
      expect(info({score1: 105, score2: 98}).hasScore).toBe(true);
    });
  });

  describe('courses', () => {
    const courses: any[] = [
      {id: 1, displayName: '[2] Beta', description: 'Beta course', categoryName: 'B', isActive: true},
      {id: 2, displayName: 'Alpha', description: 'Alpha course', categoryName: 'A', isActive: true},
      {id: 3, displayName: 'Gamma', description: 'Gamma course', categoryName: 'C', isActive: true},
      {id: 4, displayName: 'Delta', description: 'Delta course', categoryName: 'D', isActive: true},
      {id: 5, displayName: 'Epsilon', description: 'Epsilon course', categoryName: 'E', isActive: true},
      // Same category, input order is the reverse of name order.
      {id: 6, displayName: 'Zulu', description: 'Zulu course', categoryName: 'Q', isActive: true},
      {id: 7, displayName: 'Bravo', description: 'Bravo course', categoryName: 'Q', isActive: true},
    ];
    const participants: any[] = [
      {id: 1, courseId: 1, status: CourseStatus.ENROLLED, isActive: true},
      {id: 2, courseId: 2, status: CourseStatus.PASSED, isActive: true},
      {id: 3, courseId: 3, status: CourseStatus.ENROLLED, isActive: true},
      // Course 4: the participation was deactivated. Course 5: never enrolled.
      {id: 4, courseId: 4, status: CourseStatus.ENROLLED, isActive: false},
      {id: 5, courseId: 6, status: CourseStatus.ENROLLED, isActive: true},
      {id: 6, courseId: 7, status: CourseStatus.ENROLLED, isActive: true},
    ];
    const skills: any[] = [
      {id: 11, courseId: 1, isActive: true},
      {id: 12, courseId: 1, isActive: true},
      {id: 13, courseId: 1, isActive: true},
      {id: 14, courseId: 1, isActive: false},
      {id: 21, courseId: 2, isActive: true},
    ];
    const skillUsers: any[] = [
      {id: 1, courseSkillId: 11, trainerScore: 60},   // passes (>= 60)
      {id: 2, courseSkillId: 12, trainerScore: 59},   // just fails
      {id: 3, courseSkillId: 13},                      // not scored
      {id: 4, courseSkillId: 14, trainerScore: 100},  // inactive skill: not counted
      {id: 5, courseSkillId: 21, trainerScore: 100},  // another course's skill
    ];

    function infos(over: {participants?: any[]; skills?: any[]; skillUsers?: any[]; courses?: any[]} = {}) {
      return HomeState.create()
        .refresh([], [], [], over.courses ?? courses, over.participants ?? participants, over.skills ?? skills,
          over.skillUsers ?? skillUsers)
        .data.courseInfos;
    }

    it('lists enrolled and passed courses only, sorted by category and then by name', () => {
      // Alpha (category A), Beta (B), Gamma (C); Delta has an inactive participant, Epsilon none.
      // Bravo (id 7) comes before Zulu (id 6): same category Q, so the name decides.
      expect(infos().map(i => i.courseId)).toEqual([2, 1, 3, 7, 6]);
    });

    it('counts active skills with a trainer score of at least 60', () => {
      const beta = infos().find(i => i.courseId === 1)!;
      expect(beta.progress.skillsTotal).toBe(3);
      expect(beta.progress.skillsPassed).toBe(1);
      expect(beta.progress.isEnrolled).toBe(true);
      expect(beta.progress.isPassed).toBe(false);
      expect(beta.progressLabel).toBe('1/3 skills');
    });

    it('labels a passed course "Passed", whatever its skills say', () => {
      const alpha = infos().find(i => i.courseId === 2)!;
      expect(alpha.progress.isPassed).toBe(true);
      expect(alpha.progress.isEnrolled).toBe(false);
      expect(alpha.progressLabel).toBe('Passed');
    });

    it('labels an enrolled course without active skills "In progress"', () => {
      const gamma = infos().find(i => i.courseId === 3)!;
      expect(gamma.progress.skillsTotal).toBe(0);
      expect(gamma.progressLabel).toBe('In progress');
    });

    it('shows the name without its sort prefix and keeps the description', () => {
      const beta = infos().find(i => i.courseId === 1)!;
      expect(beta.displayName).toBe('Beta');
      expect(beta.description).toBe('Beta course');
    });

    it('shows nothing without courses', () => {
      expect(infos({courses: []})).toEqual([]);
    });
  });
});
