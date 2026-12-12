import {inject, NgModule, provideAppInitializer} from '@angular/core';
import {BrowserModule} from '@angular/platform-browser';

import {AppRoutingModule} from './app-routing.module';
import {AppComponent} from './app.component';
import {HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr} from "@angular/common/http";
import {SessionService} from "./services/session.service";
import {HomeComponent} from "./components/home/home.component";
import {NotificationsComponent} from "./components/notifications/notifications.component";
import {ProfileComponent} from "./components/profile/profile.component";
import {AuthInterceptor} from "./interceptors/auth.interceptor";
import {CoursesComponent} from "./components/courses/courses.component";
import {TestsComponent} from "./components/tests/tests.component";
import {UsersComponent} from "./components/users/users.component";
import {LeaguesComponent} from "./components/leagues/leagues.component";
import {LeagueComponent} from "./components/league/league.component";
import {TeamComponent} from "./components/team/team.component";
import {TeamsComponent} from "./components/teams/teams.component";
import {GamesComponent} from "./components/games/games.component";
import {GameComponent} from "./components/game/game.component";
import {SkaterComponent} from "./components/skater/skater.component";
import {LiveComponent} from "./components/live/live.component";
import {StatsBookComponent} from "./components/statsbook/statsbook.component";
import {CheckboxComponent} from "./components/checkbox/checkbox.component";
import {DateComponent} from "./components/date/date.component";
import {JamsComponent} from "./components/jams/jams.component";
import {Jams2Component} from "./components/jams2/jams2.component";
import {Jams2SkaterTileComponent} from "./components/jams2/jams2-skater-tile.component";
import {TrackComponent} from "./components/track/track.component";
import {AccessDeniedComponent} from "./components/access-denied/access-denied.component";
import {TeamLineComponent} from "./components/team-line/team-line.component";
import {UserComponent} from "./components/user/user.component";
import {ColorDialogComponent} from "./components/color-dialog/color-dialog.component";
import {ColorsComponent} from "./components/colors/colors.component";
import {ColorSelectComponent} from "./components/color-select/color-select.component";
import {SelectComponent} from "./components/select/select.component";
import {DialogComponent} from "./components/dialog/dialog.component";
import {SearchComponent} from "./components/search/search.component";
import {TestComponent} from "./components/test/test.component";
import {TestQuestionComponent} from "./components/test-question/test-question.component";
import {AutoResizeDirective} from "./directives/auto-resize.directive";
import {TestStudyComponent} from "./components/test-study/test-study.component";
import {TestSubmissionComponent} from "./components/test-submission/test-submission.component";
import {TestQuestionUploadComponent} from "./components/test-question-upload/test-question-upload.component";
import {IconComponent} from "./components/icon/icon.component";
import {TabsComponent} from "./components/tabs/tabs.component";
import {PageComponent} from "./components/page/page.component";
import {TeamLinesComponent} from "./components/team-lines/team-lines.component";
import {SkatersComponent} from "./components/skaters/skaters.component";
import {TestQuestionsComponent} from "./components/test-questions/test-questions.component";
import {LoadingComponent} from "./components/loading/loading.component";
import {ChartComponent} from "./components/chart/chart.component";
import {CourseComponent} from "./components/course/course.component";
import {CourseParticipantsComponent} from "./components/course-participants/course-participants.component";
import {CourseSkillsComponent} from "./components/course-skills/course-skills.component";
import {CourseParticipantComponent} from "./components/course-participant/course-participant.component";
import {CourseSkillComponent} from "./components/course-skill/course-skill.component";
import {CourseProgressComponent} from "./components/course-progress/course-progress.component";
import {TenantsComponent} from "./components/tenants/tenants.component";
import {TenantComponent} from "./components/tenant/tenant.component";
import {AdminRedirectComponent} from "./components/admin-redirect/admin-redirect.component";
import {MarkdownPipe} from "./pipes/markdown.pipe";

@NgModule({
  declarations: [
    AccessDeniedComponent,
    AdminRedirectComponent,
    AppComponent,
    AutoResizeDirective,
    ChartComponent,
    CheckboxComponent,
    ColorDialogComponent,
    ColorSelectComponent,
    ColorsComponent,
    CourseComponent,
    CourseParticipantComponent,
    CourseParticipantsComponent,
    CourseProgressComponent,
    CourseSkillComponent,
    CourseSkillsComponent,
    CoursesComponent,
    DateComponent,
    DialogComponent,
    GameComponent,
    GamesComponent,
    HomeComponent,
    IconComponent,
    JamsComponent,
    Jams2Component,
    Jams2SkaterTileComponent,
    LeagueComponent,
    LeaguesComponent,
    LiveComponent,
    StatsBookComponent,
    LoadingComponent,
    MarkdownPipe,
    NotificationsComponent,
    PageComponent,
    ProfileComponent,
    SearchComponent,
    SelectComponent,
    SkaterComponent,
    SkatersComponent,
    TabsComponent,
    TenantComponent,
    TenantsComponent,
    TeamComponent,
    TeamLineComponent,
    TeamLinesComponent,
    TeamsComponent,
    TestComponent,
    TestQuestionComponent,
    TestQuestionUploadComponent,
    TestQuestionsComponent,
    TestStudyComponent,
    TestSubmissionComponent,
    TestsComponent,
    TrackComponent,
    UserComponent,
    UsersComponent
  ],
  bootstrap: [AppComponent], imports: [BrowserModule,
    AppRoutingModule], providers: [
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true,
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideAppInitializer(() => inject(SessionService).init()),
  ]
})
export class AppModule {
}
