import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { PageService } from '../../services/page.service';
import { RouterTools } from '../../tools/router.tools';
import { ActivatedRoute, Router } from '@angular/router';
import { AbstractComponent } from '../abstract.component';
import { Tabs } from '../../models/tabs';
import { Tab } from '../../models/tab';
import { StateSubject } from '../../tools/state.subject';
import { forkJoin, of } from 'rxjs';
import { Message } from '../../models/message';
import { CourseService } from '../../services/course.service';
import { Course } from '../../models/courses/domain/course';
import { NotificationService } from '../../services/notification.service';
import { Scope } from '../../models/scope';
import { SessionService } from '../../services/session.service';
import { CourseSkillsState } from './course-skills.state';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { CourseSkillUser } from '../../models/courses/domain/course-skill-user';
import { Objects } from '../../tools/objects';
import { CourseParticipantService } from '../../services/course-participant.service';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { IconComponent } from '../icon/icon.component';
import { LoadingComponent } from '../loading/loading.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-course-participants',
  templateUrl: './course-skills.component.html',
  styleUrls: ['./course-skills.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent, LoadingComponent, AsyncPipe],
})
export class CourseSkillsComponent extends AbstractComponent implements OnInit {
  private pageService = inject(PageService);
  private courseService = inject(CourseService);
  private courseSkillService = inject(CourseSkillService);
  private courseParticipantService = inject(CourseParticipantService);
  private courseSkillUserService = inject(CourseSkillUserService);
  private sessionService = inject(SessionService);
  private notificationService = inject(NotificationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  state$: StateSubject<CourseSkillsState> = new StateSubject<CourseSkillsState>(
    CourseSkillsState.create(),
  );

  constructor() {
    super();
    this.sessionService
      .hasScope(Scope.COURSES_MANAGE)
      .subscribe((canWrite) =>
        this.state$.invoke((state) => state.withCanWrite(canWrite)),
      );
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(Objects.stripSortPrefix(state.data.course?.displayName))
          .withShowMenu(true)
          .withBackButton(() => RouterTools.goToCourses(this.router))
          .withSearch((query?: string) => this.search(query))
          .withTabs(
            Tabs.of(
              [
                Tab.of('Info', true, () =>
                  RouterTools.goToCourse(this.router, state.data.courseId!),
                ),
                Tab.of(
                  'Course Skills' + state.data.courseSkillsTitleSuffix,
                  true,
                ),
                Tab.of(
                  'Participants' + state.data.courseParticipantsTitleSuffix,
                  true,
                  () =>
                    RouterTools.goToCourseParticipants(
                      this.router,
                      state.data.courseId!,
                    ),
                ),
              ],
              1,
            ),
          )
          .withActions([
            {
              text: 'Add Skill',
              icon: 'add',
              visible: state.data.canWrite,
              primary: true,
              enabled: true,
              active: true,
              onClick: () => this.newCourseSkill(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, (params) => {
      const courseId = RouterTools.toNumber(params, 'courseId');
      this.state$.invoke((state) => state.withQueryId(courseId));
    });
    this.state$
      .get((state) => state.data.courseId)
      .subscribe(() => {
        this.refresh();
      });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const courseId = state.data.courseId;
    const session = this.sessionService.session!;
    const userId = session.userId;

    forkJoin([
      courseId ? this.courseService.oneById(courseId) : of(undefined),
      courseId ? this.courseSkillService.allByCourseId(courseId) : of([]),
      courseId ? this.courseParticipantService.allByCourseId(courseId) : of([]),
      this.courseSkillUserService.allByUserId(userId),
    ]).subscribe({
      next: ([course, courseSkills, participants, courseSkillUsers]) => {
        this.state$.invoke((state) =>
          state.refresh(
            course as Course,
            courseSkills as CourseSkill[],
            participants as CourseParticipant[],
            courseSkillUsers as CourseSkillUser[],
          ),
        );
      },
      error: () => {
        this.notificationService.show(
          Message.error('Failed to load participants'),
        );
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public withShowInactive(show: boolean): void {
    this.state$.invoke((state) => state.withShowInactive(show));
  }

  public search(value: string | undefined): void {
    this.state$.invoke((state) => state.withSearch(value));
  }

  public newCourseSkill(): void {
    const state = this.state$.getValue();
    RouterTools.goToCourseSkillNew(this.router, state.data.courseId!);
  }

  public goToCourseSkill(course: Course, courseSkill: CourseSkill): void {
    RouterTools.goToCourseSkill(this.router, course.id, courseSkill.id);
  }
}
