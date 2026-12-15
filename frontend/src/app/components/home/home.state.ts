import {Test} from "../../models/learning/domain/test";
import {Game} from "../../models/game";
import {Team} from "../../models/team";
import {Objects} from "../../tools/objects";
import {UserSession} from "../../models/user-session";
import {Course} from "../../models/courses/domain/course";
import {CourseParticipant} from "../../models/courses/domain/course-participant";
import {CourseStatus} from "../../models/courses/domain/course-status";
import {CourseProgress} from "../../models/courses/domain/course-progress";
import {CourseTools} from "../../tools/course.tools";
import {CourseSkill} from "../../models/courses/domain/course-skill";
import {CourseSkillUser} from "../../models/courses/domain/course-skill-user";
import {TestType} from "../../models/learning/domain/test-type";
import {Tenant} from "../../models/tenant";

export interface GameInfo {
  game: Game;
  matchup: string;
  hasScore: boolean;
}

export interface CourseInfos {
  courseId: number;
  course: Course,
  displayName: string;
  description: string;
  progress: CourseProgress;
  progressLabel: string;
}

export interface HomeData {
  tests: Test[];
  mandatoryTests: Test[];
  otherTests: Test[];
  games: Game[];
  liveGameInfo?: GameInfo;
  upcomingGameInfos: GameInfo[];
  recentGameInfos: GameInfo[];
  hasGames: boolean;
  teams: Team[];
  courses: Course[];
  courseParticipants: CourseParticipant[];
  courseInfos: CourseInfos[];
  courseSkills: CourseSkill[];
  skillUsers: CourseSkillUser[];
  currentTenant?: Tenant;
  session?: UserSession;
  loading: boolean;
}

export class HomeState {
  readonly data: HomeData;

  constructor(data: HomeData) {
    this.data = data;
  }

  public static create(): HomeState {
    return new HomeState({
      tests: [],
      mandatoryTests: [],
      otherTests: [],
      games: [],
      liveGameInfo: undefined,
      upcomingGameInfos: [],
      recentGameInfos: [],
      hasGames: false,
      teams: [],
      courses: [],
      courseParticipants: [],
      courseInfos: [],
      courseSkills: [],
      skillUsers: [],
      currentTenant: undefined,
      session: undefined,
      loading: true,
    });
  }

  public refresh(tests: Test[], games: Game[], teams: Team[], courses: Course[], courseParticipants: CourseParticipant[], courseSkills: CourseSkill[], skillUsers: CourseSkillUser[]): HomeState {
    const mandatoryTests = tests.filter(test => test.type === TestType.MANDATORY && test.isPublic);
    const liveGame = games.find(game => game.isLive);
    const upcomingGames = this.findUpcomingGames(games);
    const recentGames = this.findRecentGames(games);
    return new HomeState({
      ...this.data,
      tests: tests,
      games: games,
      mandatoryTests: mandatoryTests,
      otherTests: tests.filter(test => test.type !== TestType.MANDATORY),
      courses: courses,
      courseParticipants: courseParticipants,
      courseSkills: courseSkills,
      skillUsers: skillUsers,
      liveGameInfo: liveGame ? this.buildGameInfo(liveGame, teams) : undefined,
      upcomingGameInfos: upcomingGames.map(g => this.buildGameInfo(g, teams)),
      recentGameInfos: recentGames.map(g => this.buildGameInfo(g, teams)),
      hasGames: !!liveGame || upcomingGames.length > 0 || recentGames.length > 0 || games.length > 0,
      teams: teams,
      loading: false
    }).updateCourseInfos();
  }

  private buildGameInfo(game: Game, teams: Team[]): GameInfo {
    const team1 = teams.find(team => team.id === game.teamId1);
    const team2 = teams.find(team => team.id === game.teamId2);
    const team1Name = Objects.ifNull(team1?.displayName, 'Team 1');
    const team2Name = Objects.ifNull(team2?.displayName, 'Team 2');
    return {
      game: game,
      matchup: `${team1Name} vs ${team2Name}`,
      hasScore: (game.score1 !== undefined && game.score1 !== null)
        || (game.score2 !== undefined && game.score2 !== null),
    };
  }

  private updateCourseInfos(): HomeState {
    const allActiveCourseSkills = this.data.courseSkills.filter(cs => cs.isActive);
    const courseInfos = this.data.courses.map(course => {
      const courseParticipant = this.data.courseParticipants.find(cp => cp.courseId === course.id && cp.isActive);
      const activeCourseSkills = allActiveCourseSkills.filter(cs => cs.courseId === course.id);
      const activeCourseSkillIds = activeCourseSkills.map(cs => cs.id);
      const passedCourseSkills = this.data.skillUsers.filter(su => activeCourseSkillIds.includes(su.courseSkillId) && CourseTools.isPassed(su));
      const progress: CourseProgress = {
        isEnrolled: !!courseParticipant && courseParticipant.status === CourseStatus.ENROLLED,
        isPassed: !!courseParticipant && courseParticipant.status === CourseStatus.PASSED,
        canEnroll: false,
        isCourseActive: course.isActive,
        skillsTotal: activeCourseSkills.length,
        skillsPassed: passedCourseSkills.length,
      };
      return {
        courseId: course.id,
        course: course,
        displayName: Objects.stripSortPrefix(course.displayName),
        description: course.description,
        progress: progress,
        progressLabel: this.buildProgressLabel(progress),
      };
    }).filter(courseInfo => courseInfo.progress.isEnrolled || courseInfo.progress.isPassed).sort((a, b) => {
      return (a.course.categoryName + a.course.displayName).localeCompare(b.course.categoryName + b.course.displayName);
    });
    return new HomeState({
      ...this.data,
      courseInfos: courseInfos,
    });
  }

  private buildProgressLabel(progress: CourseProgress): string {
    if (progress.isPassed) {
      return 'Passed';
    }
    if (progress.skillsTotal > 0) {
      return `${progress.skillsPassed}/${progress.skillsTotal} skills`;
    }
    return 'In progress';
  }

  /** The user's derby number in the current tenant. */
  public get derbyNumber(): string {
    const tenantId = this.data.currentTenant?.id;
    return (tenantId && this.data.session?.derbyNumbers[tenantId]) || '';
  }

  public withLoading(loading: boolean): HomeState {
    return new HomeState({
      ...this.data,
      loading: loading,
    });
  }

  public withSession(session?: UserSession): HomeState {
    return new HomeState({
      ...this.data,
      session: session
    });
  }

  public withCurrentTenant(tenant?: Tenant): HomeState {
    return new HomeState({
      ...this.data,
      currentTenant: tenant,
    });
  }

  private findUpcomingGames(games: Game[]): Game[] {
    const nowTime = new Date().getTime();
    const result = [];

    const sorted = [...games].sort((a, b) => {
      const aStartDate = a.startDate?.getTime() || 0;
      const bStartDate = b.startDate?.getTime() || 0;
      return aStartDate - bStartDate;
    });

    for (const game of sorted) {
      const gameTime = game.startDate?.getTime();
      if (gameTime && gameTime > nowTime && !game.isLive) {
        result.push(game);
      }
      if (result.length === 3) {
        break;
      }
    }
    return result.reverse();
  }

  private findRecentGames(games: Game[]): Game[] {
    const nowTime = new Date().getTime();
    const result = [];

    const sorted = [...games].sort((a, b) => {
      const aStartDate = a.startDate?.getTime() || 0;
      const bStartDate = b.startDate?.getTime() || 0;
      return bStartDate - aStartDate;
    });

    for (const game of sorted) {
      const gameTime = game.startDate?.getTime();
      if (gameTime && gameTime < nowTime && !game.isLive) {
        result.push(game);
      }
      if (result.length === 3) {
        break;
      }
    }

    return result;
  }
}
