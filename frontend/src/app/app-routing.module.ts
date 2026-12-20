import {NgModule} from '@angular/core';
import {RouterModule, Routes} from '@angular/router';
import {ProfileComponent} from './components/profile/profile.component';
import {CoursesComponent} from './components/courses/courses.component';
import {TestsComponent} from './components/tests/tests.component';
import {UsersComponent} from './components/users/users.component';
import {LeaguesComponent} from './components/leagues/leagues.component';
import {LeagueComponent} from './components/league/league.component';
import {TeamComponent} from './components/team/team.component';
import {TeamsComponent} from './components/teams/teams.component';
import {GamesComponent} from './components/games/games.component';
import {GameComponent} from './components/game/game.component';
import {SkaterComponent} from './components/skater/skater.component';
import {LiveComponent} from './components/live/live.component';
import {JamsComponent} from './components/jams/jams.component';
import {Jams2Component} from './components/jams2/jams2.component';
import {AuthGuard} from './services/auth.guard';
import {Scope} from './models/scope';
import {AccessDeniedComponent} from './components/access-denied/access-denied.component';
import {TeamLineComponent} from './components/team-line/team-line.component';
import {UserComponent} from './components/user/user.component';
import {ColorsComponent} from './components/colors/colors.component';
import {CategoriesComponent} from './components/categories/categories.component';
import {TenantsComponent} from './components/tenants/tenants.component';
import {TenantComponent} from './components/tenant/tenant.component';
import {TestComponent} from './components/test/test.component';
import {TestQuestionComponent} from './components/test-question/test-question.component';
import {TestSubmissionComponent} from './components/test-submission/test-submission.component';
import {TestStudyComponent} from './components/test-study/test-study.component';
import {TestQuestionUploadComponent} from './components/test-question-upload/test-question-upload.component';
import {HomeComponent} from './components/home/home.component';
import {TeamLinesComponent} from './components/team-lines/team-lines.component';
import {SkatersComponent} from './components/skaters/skaters.component';
import {TestQuestionsComponent} from './components/test-questions/test-questions.component';
import {CourseComponent} from './components/course/course.component';
import {CourseParticipantsComponent} from './components/course-participants/course-participants.component';
import {CourseSkillsComponent} from './components/course-skills/course-skills.component';
import {CourseParticipantComponent} from './components/course-participant/course-participant.component';
import {CourseSkillComponent} from './components/course-skill/course-skill.component';
import {PlanningComponent} from './components/planning/planning.component';
import {PlanningEventOfficialsComponent} from './components/planning-event-officials/planning-event-officials.component';
import {PlanningEventComponent} from './components/planning-event/planning-event.component';
import {PlanningGameComponent} from './components/planning-game/planning-game.component';
import {PlanningCharterComponent} from './components/planning-charter/planning-charter.component';
import {PlanningOfficialsComponent} from './components/planning-officials/planning-officials.component';
import {PlanningOfficialComponent} from './components/planning-official/planning-official.component';
import {AdminRedirectComponent} from './components/admin-redirect/admin-redirect.component';

const routes: Routes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full'
  },
  {
    path: 'access-denied',
    component: AccessDeniedComponent
  },
  {
    path: 'profile',
    component: ProfileComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PROFILE_READ}
  },
  {
    path: 'home',
    component: HomeComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.HOME_READ}
  },
  {
    path: 'courses',
    component: CoursesComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/new',
    component: CourseComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_WRITE}
  },
  {
    path: 'courses/:courseId',
    component: CourseComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/participants',
    component: CourseParticipantsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/participants/new',
    component: CourseParticipantComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/participants/:participantId',
    component: CourseParticipantComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/skills',
    component: CourseSkillsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/skills/new',
    component: CourseSkillComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'courses/:courseId/skills/:participantId',
    component: CourseSkillComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COURSES_READ}
  },
  {
    path: 'planning',
    component: PlanningComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/officials',
    component: PlanningOfficialsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/officials/new',
    component: PlanningOfficialComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_WRITE}
  },
  {
    path: 'planning/officials/:officialId',
    component: PlanningOfficialComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/new',
    component: PlanningEventComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_WRITE}
  },
  {
    path: 'planning/:eventId',
    component: PlanningEventComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/:eventId/officials',
    component: PlanningEventOfficialsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/:eventId/games/new',
    component: PlanningGameComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_WRITE}
  },
  {
    path: 'planning/:eventId/games/:gameId',
    component: PlanningGameComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'planning/:eventId/charters/new',
    component: PlanningCharterComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_WRITE}
  },
  {
    path: 'planning/:eventId/charters/:charterId',
    component: PlanningCharterComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.PLANNING_READ}
  },
  {
    path: 'games/leagues',
    component: LeaguesComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.LEAGUES_READ}
  },
  {
    path: 'games/teams',
    component: TeamsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TEAMS_READ}
  },
  {
    path: 'games/leagues/new',
    component: LeagueComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.LEAGUES_WRITE}
  },
  {
    path: 'games/leagues/:leagueId',
    component: LeagueComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.LEAGUES_READ}
  },
  {
    path: 'games/leagues/:leagueId/teams/new',
    component: TeamComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TEAMS_WRITE}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId',
    component: TeamComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TEAMS_READ}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/lines',
    component: TeamLinesComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.SKATERS_WRITE}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/lines/new',
    component: TeamLineComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TEAMS_WRITE}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/lines/:lineId',
    component: TeamLineComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TEAMS_READ}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/skaters',
    component: SkatersComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.SKATERS_WRITE}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/skaters/new',
    component: SkaterComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.SKATERS_WRITE}
  },
  {
    path: 'games/leagues/:leagueId/teams/:teamId/skaters/:skaterId',
    component: SkaterComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.SKATERS_READ}
  },
  {
    path: 'games',
    component: GamesComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'games/new',
    component: GameComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_WRITE}
  },
  {
    path: 'games/:gameId',
    component: GameComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'games/:gameId/jams',
    component: JamsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'games/:gameId/jams2',
    component: Jams2Component,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'games/:gameId/stats',
    component: LiveComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'games/:gameId/stats/:mode',
    component: LiveComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.GAMES_READ}
  },
  {
    path: 'tests',
    component: TestsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'tests/new',
    component: TestComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_WRITE}
  },
  {
    path: 'tests/:testId',
    component: TestComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'tests/:testId/questions',
    component: TestQuestionsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'tests/:testId/questions/upload',
    component: TestQuestionUploadComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_WRITE}
  },
  {
    path: 'tests/:testId/questions/new',
    component: TestQuestionComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_WRITE}
  },
  {
    path: 'tests/:testId/questions/:questionId',
    component: TestQuestionComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'tests/:testId/submissions/new',
    component: TestSubmissionComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_WRITE}
  },
  {
    path: 'tests/:testId/submissions/:submissionId',
    component: TestSubmissionComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'tests/:testId/study',
    component: TestStudyComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TESTS_READ}
  },
  {
    path: 'admin',
    component: AdminRedirectComponent,
    canActivate: [AuthGuard]
  },
  {
    path: 'admin/users',
    component: UsersComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.USERS_WRITE}
  },
  {
    path: 'admin/users/:userId',
    component: UserComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.USERS_WRITE}
  },
  {
    path: 'admin/tenants',
    component: TenantsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TENANT_WRITE}
  },
  {
    path: 'admin/tenants/new',
    component: TenantComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TENANT_WRITE}
  },
  {
    path: 'admin/tenants/:tenantId',
    component: TenantComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.TENANT_WRITE}
  },
  {
    path: 'admin/colors',
    component: ColorsComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.COLORS_WRITE}
  },
  {
    path: 'admin/categories',
    component: CategoriesComponent,
    canActivate: [AuthGuard],
    data: {scope: Scope.CATEGORIES_WRITE}
  }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, {useHash: true})],
  exports: [RouterModule]
})
export class AppRoutingModule {}
