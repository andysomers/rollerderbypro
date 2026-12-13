import {
  Component,
  OnInit,
  ViewChild,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { forkJoin, Observable, of, switchMap } from 'rxjs';
import { UserSession } from '../../models/user-session';
import { SessionService } from '../../services/session.service';
import { Scope } from '../../models/scope';
import { Message } from '../../models/message';
import { TestService } from '../../services/test.service';
import { GameService } from '../../services/game.service';
import { StateSubject } from '../../tools/state.subject';
import { CourseInfos, GameInfo, HomeState } from './home.state';
import { NotificationService } from '../../services/notification.service';
import { RouterTools } from '../../tools/router.tools';
import { TeamService } from '../../services/team.service';
import { PageService } from '../../services/page.service';
import { AbstractComponent } from '../abstract.component';
import { CourseService } from '../../services/course.service';
import { CourseParticipantService } from '../../services/course-participant.service';
import { Test } from '../../models/learning/domain/test';
import { Game } from '../../models/game';
import { Team } from '../../models/team';
import { Course } from '../../models/courses/domain/course';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { CourseSkillUser } from '../../models/courses/domain/course-skill-user';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { SessionTools } from '../../tools/session.tools';
import { TenantService } from '../../services/tenant.service';
import { ThemeService } from '../../services/theme.service';
import { Tenant } from '../../models/tenant';
import { UserService } from '../../services/user.service';
import { SelectInfo } from '../../models/select-info';
import { SelectComponent } from '../select/select.component';
import { LoadingComponent } from '../loading/loading.component';
import { IconComponent } from '../icon/icon.component';
import { NgTemplateOutlet, AsyncPipe, DatePipe } from '@angular/common';
import { CourseProgressComponent } from '../course-progress/course-progress.component';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    IconComponent,
    SelectComponent,
    NgTemplateOutlet,
    CourseProgressComponent,
    AsyncPipe,
    DatePipe,
  ],
})
export class HomeComponent extends AbstractComponent implements OnInit {
  private router = inject(Router);
  private sessionService = inject(SessionService);
  private testService = inject(TestService);
  private gameService = inject(GameService);
  private teamService = inject(TeamService);
  private courseService = inject(CourseService);
  private courseParticipantService = inject(CourseParticipantService);
  private courseSkills = inject(CourseSkillService);
  private skillUsers = inject(CourseSkillUserService);
  private tenantService = inject(TenantService);
  private userService = inject(UserService);
  private themeService = inject(ThemeService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);

  @ViewChild('tenantSelect') tenantSelect?: SelectComponent;

  state$: StateSubject<HomeState> = new StateSubject<HomeState>(
    HomeState.create(),
  );

  session$: Observable<UserSession | undefined>;
  homeRead$: Observable<boolean>;
  gamesRead$: Observable<boolean>;
  teamsRead$: Observable<boolean>;
  testsRead$: Observable<boolean>;
  liveRead$: Observable<boolean>;
  coursesRead$: Observable<boolean>;
  skillsRead$: Observable<boolean>;
  availableTenants: Tenant[] = [];
  tenantIdValues: number[] = [];
  switchingTenant: boolean = false;
  private loadedTenantId: number | null | undefined = undefined;
  tenantRenderer = (value: unknown) => {
    const tenant = this.availableTenants.find((item) => item.id === value);
    return SelectInfo.of([tenant?.name || 'Unknown']);
  };

  constructor() {
    super();
    const sessionService = this.sessionService;

    this.session$ = sessionService.session$;
    this.homeRead$ = sessionService.hasScope(Scope.HOME_READ);
    this.gamesRead$ = sessionService.hasScope(Scope.GAMES_READ);
    this.teamsRead$ = sessionService.hasScope(Scope.TEAMS_READ);
    this.testsRead$ = sessionService.hasScope(Scope.TESTS_READ);
    this.liveRead$ = sessionService.hasScope(Scope.LIVE_READ);
    this.coursesRead$ = sessionService.hasScope(Scope.COURSES_READ);
    this.skillsRead$ = sessionService.hasScope(Scope.SKILLS_READ);
    this.subscriptions.add(
      this.session$.subscribe((session) => {
        this.state$.invoke((state) => state.withSession(session));
        this.refreshCurrentTenant(session?.currentTenantId ?? null);
      }),
    );
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(
            state.data.session
              ? 'Hi, ' + state.data.session.displayName + '!'
              : '',
          )
          .withShowMenu(true),
      );
    });
  }

  ngOnInit(): void {
    this.refresh();
  }

  public goToTests(): void {
    RouterTools.goToTests(this.router);
  }

  public goToTest(testId: number): void {
    RouterTools.goToTest(this.router, testId);
  }

  public goToLive(): void {
    const state = this.state$.getValue();
    RouterTools.goToGameStats(this.router, state.data.liveGameInfo!.game.id);
  }

  public goToGame(gameId: number): void {
    RouterTools.goToGame(this.router, gameId);
  }

  public goToGames(): void {
    RouterTools.goToGames(this.router);
  }

  public goToCourses(): void {
    RouterTools.goToCourses(this.router);
  }

  public goToCourse(courseId: number): void {
    RouterTools.goToCourse(this.router, courseId);
  }

  public trackById(index: number, item: { id: number }): number {
    return item.id;
  }

  public trackByCourseId(index: number, info: CourseInfos): number {
    return info.courseId;
  }

  public trackByGameInfo(index: number, info: GameInfo): number {
    return info.game.id;
  }

  public tenantBadge(tenant: Tenant): string {
    const shortName = tenant.shortName?.trim();
    if (shortName) {
      return shortName.slice(0, 4).toUpperCase();
    }
    const compactName = tenant.name.replace(/\s+/g, '').toUpperCase();
    return compactName.slice(0, 4) || 'TEN';
  }

  public tenantBadgeBg(tenant: Tenant): string {
    return this.themeService.badgeColors(tenant.primaryColor).background;
  }

  public tenantBadgeText(tenant: Tenant): string {
    return this.themeService.badgeColors(tenant.primaryColor).text;
  }

  public openTenantSelector(): void {
    if (this.switchingTenant || this.availableTenants.length <= 1) {
      return;
    }
    this.tenantSelect?.showDialog();
  }

  public changeCurrentTenant(value: unknown): void {
    const nextTenantId = Number(value);
    if (!Number.isFinite(nextTenantId)) {
      return;
    }

    const currentTenantId =
      this.sessionService.session?.currentTenantId ?? null;
    if (nextTenantId === currentTenantId) {
      return;
    }

    this.switchingTenant = true;
    this.userService
      .setCurrentTenant(nextTenantId)
      .pipe(
        switchMap((user) => {
          const persistedTenantId = user.currentTenantId ?? nextTenantId;
          const tenant = this.availableTenants.find(
            (item) => item.id === persistedTenantId,
          );
          this.loadedTenantId = persistedTenantId;
          this.sessionService.withCurrentTenant(persistedTenantId);
          this.state$.invoke((state) => state.withCurrentTenant(tenant));
          if (tenant) {
            this.themeService.applyTenant(tenant);
          } else {
            this.themeService.reset();
          }
          return this.sessionService.refreshToken();
        }),
      )
      .subscribe({
        next: (refreshed) => {
          if (refreshed) {
            this.refresh();
          }
          this.switchingTenant = false;
        },
        error: () => {
          this.switchingTenant = false;
          this.notificationService.show(
            Message.error('Failed to change current league'),
          );
        },
      });
  }

  public refresh(): void {
    const session = this.sessionService.session!;
    const homeRead = SessionTools.hasScope(session, Scope.HOME_READ);
    const gamesRead = SessionTools.hasScope(session, Scope.GAMES_READ);
    const teamsRead = SessionTools.hasScope(session, Scope.TEAMS_READ);
    const testsRead = SessionTools.hasScope(session, Scope.TESTS_READ);
    const coursesRead = SessionTools.hasScope(session, Scope.COURSES_READ);
    const skillsRead = SessionTools.hasScope(session, Scope.SKILLS_READ);
    this.doRefresh(
      homeRead,
      gamesRead,
      teamsRead,
      testsRead,
      coursesRead,
      skillsRead,
    );
  }

  private doRefresh(
    homeRead: boolean,
    gamesRead: boolean,
    teamsRead: boolean,
    testsRead: boolean,
    coursesRead: boolean,
    skillsRead: boolean,
  ): void {
    const userId = this.sessionService.session!.userId;

    forkJoin([
      homeRead && testsRead ? this.testService.all() : of([]),
      homeRead && gamesRead ? this.gameService.all() : of([]),
      homeRead && teamsRead ? this.teamService.getTeams() : of([]),
      homeRead && coursesRead ? this.courseService.all() : of([]),
      homeRead && coursesRead
        ? this.courseParticipantService.allByUserId(userId)
        : of([]),
      homeRead && coursesRead ? this.courseSkills.all() : of([]),
      homeRead && skillsRead ? this.skillUsers.allByUserId(userId) : of([]),
    ]).subscribe({
      next: ([
        tests,
        games,
        teams,
        courses,
        courseParticipants,
        courseSKills,
        skillUsers,
      ]) => {
        this.state$.invoke((state) =>
          state.refresh(
            tests as Test[],
            games as Game[],
            teams as Team[],
            courses as Course[],
            courseParticipants as CourseParticipant[],
            courseSKills as CourseSkill[],
            skillUsers as CourseSkillUser[],
          ),
        );
      },
      error: () => {
        this.notificationService.show(
          Message.error(`Failed to load home page`),
        );
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  private refreshCurrentTenant(currentTenantId: number | null): void {
    if (!currentTenantId) {
      this.loadedTenantId = null;
      this.availableTenants = [];
      this.tenantIdValues = [];
      this.state$.invoke((state) => state.withCurrentTenant(undefined));
      return;
    }

    if (this.loadedTenantId === currentTenantId) {
      return;
    }
    this.loadedTenantId = currentTenantId;

    this.tenantService.getTenants().subscribe({
      next: (tenants) => {
        if (this.sessionService.session?.currentTenantId !== currentTenantId) {
          return;
        }
        const sessionTenantIds = this.sessionService.session?.tenantIds || [];
        const userTenants = tenants.filter((item) =>
          sessionTenantIds.includes(item.id),
        );
        const tenant = tenants.find((item) => item.id === currentTenantId);
        this.availableTenants =
          userTenants.length > 0 ? userTenants : tenant ? [tenant] : [];
        this.tenantIdValues = this.availableTenants.map((item) => item.id);
        this.state$.invoke((state) => state.withCurrentTenant(tenant));
      },
      error: () => {
        this.availableTenants = [];
        this.tenantIdValues = [];
        this.state$.invoke((state) => state.withCurrentTenant(undefined));
      },
    });
  }
}
