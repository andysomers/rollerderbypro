import {ActivatedRoute, ParamMap, Router} from '@angular/router';
import {Objects} from './objects';
import {LiveMode} from '../components/live/live.state';

export class RouterTools {
  public static observeParamMap(route: ActivatedRoute, handler: (params: ParamMap) => void): void {
    route.paramMap.subscribe(params => {
      handler(params);
    });
    const params = route.snapshot.paramMap;
    handler(params);
  }

  public static toNumber(map: ParamMap, key: string): number | undefined {
    const value = map.get(key);
    return Objects.toNumber(value);
  }

  public static goHome(router: Router): void {
    router.navigate(['/home']);
  }

  //
  // Games
  //

  public static goToPlanning(router: Router): void {
    router.navigate(['/planning']);
  }

  public static goToPlanningEvent(router: Router, eventId: number): void {
    router.navigate(['/planning', eventId]);
  }

  public static goToPlanningEventNew(router: Router): void {
    router.navigate(['/planning/new']);
  }

  public static goToPlanningEventNewImport(router: Router): void {
    router.navigate(['/planning/new/import']);
  }

  public static goToPlanningEventImport(router: Router, eventId: number): void {
    router.navigate(['/planning', eventId, 'import']);
  }

  public static goToPlanningEventOfficials(router: Router, eventId: number): void {
    router.navigate(['/planning', eventId, 'officials']);
  }

  public static goToPlanningCrew(router: Router, eventId: number): void {
    router.navigate(['/planning', eventId, 'crew']);
  }

  /** `date` (YYYY-MM-DD) pre-fills the day of a new game. */
  public static goToPlanningGame(router: Router, eventId: number, gameId: number | 'new', date?: string): void {
    if (date) {
      router.navigate(['/planning', eventId, 'games', gameId], {queryParams: {date}});
    } else {
      router.navigate(['/planning', eventId, 'games', gameId]);
    }
  }

  public static goToPlanningCharter(router: Router, eventId: number, charterId: number | 'new'): void {
    router.navigate(['/planning', eventId, 'charters', charterId]);
  }

  public static goToLeagues(router: Router): void {
    router.navigate(['/games/leagues']);
  }

  public static goToLeague(router: Router, leagueId: number): void {
    router.navigate(['/games/leagues', leagueId]);
  }

  public static goToLeagueNew(router: Router): void {
    router.navigate(['/games/leagues/new']);
  }

  public static goToTeams(router: Router): void {
    router.navigate(['/games/teams']);
  }

  public static goToTeam(router: Router, leagueId: number, teamId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId]);
  }

  public static goToTeamNew(router: Router, leagueId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', 'new']);
  }

  public static goToTeamLine(router: Router, leagueId: number, teamId: number, lineId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'lines', lineId]);
  }

  public static goToTeamLines(router: Router, leagueId: number, teamId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'lines']);
  }

  public static goToTeamLineNew(router: Router, leagueId: number, teamId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'lines', 'new']);
  }

  public static goToSkater(router: Router, leagueId: number, teamId: number, skaterId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'skaters', skaterId]);
  }

  public static goToSkaters(router: Router, leagueId: number, teamId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'skaters']);
  }

  public static goToSkaterNew(router: Router, leagueId: number, teamId: number): void {
    router.navigate(['/games/leagues', leagueId, 'teams', teamId, 'skaters', 'new']);
  }

  public static goToGames(router: Router): void {
    router.navigate(['/games']);
  }

  public static goToGame(router: Router, gameId: number): void {
    router.navigate(['/games', gameId]);
  }

  public static goToGameNew(router: Router): void {
    router.navigate(['/games/new']);
  }

  public static goToGameStats(router: Router, gameId: number, mode?: LiveMode): void {
    router.navigate(['/games', gameId, 'stats', mode?.code || '']);
  }

  public static goToGameJams(router: Router, gameId: number): void {
    router.navigate(['/games', gameId, 'jams']);
  }

  public static goToGameJams2(router: Router, gameId: number): void {
    router.navigate(['/games', gameId, 'jams2']);
  }

  //
  // Tests
  //

  public static goToTests(router: Router): void {
    router.navigate(['/tests']);
  }

  public static goToTest(router: Router, testId: number): void {
    router.navigate(['/tests', testId]);
  }

  public static goToTestNew(router: Router): void {
    router.navigate(['/tests/new']);
  }

  public static goToTestQuestions(router: Router, testId: number): void {
    router.navigate(['/tests', testId, 'questions']);
  }

  public static goToTestQuestion(router: Router, testId: number, testQuestionId: number): void {
    router.navigate(['/tests', testId, 'questions', testQuestionId]);
  }

  public static goToTestQuestionNew(router: Router, testId: number): void {
    router.navigate(['/tests', testId, 'questions', 'new']);
  }

  public static goToTestQuestionUpload(router: Router, testId: number): void {
    router.navigate(['/tests', testId, 'questions', 'upload']);
  }

  public static goToTestSubmission(router: Router, testId: number, testSubmissionId: number): void {
    router.navigate(['/tests', testId, 'submissions', testSubmissionId]);
  }

  public static goToTestSubmissionNew(router: Router, testId: number): void {
    router.navigate(['/tests', testId, 'submissions', 'new']);
  }

  public static goToTestStudy(router: Router, testId: number): void {
    router.navigate(['/tests', testId, 'study']);
  }

  //
  // Administration
  //

  public static goToAdmin(router: Router): void {
    router.navigate(['/admin']);
  }

  public static goToUsers(router: Router): void {
    router.navigate(['/admin/users']);
  }

  public static goToUser(router: Router, userId: number): void {
    router.navigate(['/admin/users', userId]);
  }

  public static goToTenants(router: Router): void {
    router.navigate(['/admin/tenants']);
  }

  public static goToTenant(router: Router, tenantId: number): void {
    router.navigate(['/admin/tenants', tenantId]);
  }

  public static goToTenantNew(router: Router): void {
    router.navigate(['/admin/tenants/new']);
  }

  public static goToCategories(router: Router): void {
    router.navigate(['/admin/categories']);
  }

  public static goToColors(router: Router): void {
    router.navigate(['/admin/colors']);
  }

  public static goToProfile(router: Router): void {
    router.navigate(['/profile']);
  }

  //
  // Courses
  //

  public static goToCourses(router: Router): void {
    router.navigate(['/courses']);
  }

  public static goToCourse(router: Router, courseId: number): void {
    router.navigate(['/courses', courseId]);
  }

  public static goToCourseNew(router: Router): void {
    router.navigate(['/courses/new']);
  }

  public static goToCourseParticipants(router: Router, courseId: number): void {
    router.navigate(['/courses', courseId, 'participants']);
  }

  public static goToCourseParticipant(router: Router, courseId: number, participantId: number): void {
    router.navigate(['/courses', courseId, 'participants', participantId]);
  }

  public static goToCourseParticipantNew(router: Router, courseId: number): void {
    router.navigate(['/courses', courseId, 'participants', 'new']);
  }

  public static goToCourseParticipantSkill(router: Router, courseId: number, participantId: number, skillId: number): void {
    router.navigate(['/courses', courseId, 'participants', participantId, 'skills', skillId]);
  }

  public static goToCourseSkills(router: Router, courseId: number): void {
    router.navigate(['/courses', courseId, 'skills']);
  }

  public static goToCourseSkill(router: Router, courseId: number, skillId: number): void {
    router.navigate(['/courses', courseId, 'skills', skillId]);
  }

  public static goToCourseSkillNew(router: Router, courseId: number): void {
    router.navigate(['/courses', courseId, 'skills', 'new']);
  }
}
