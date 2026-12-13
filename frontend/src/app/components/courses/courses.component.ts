import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { PageService } from '../../services/page.service';
import { RouterTools } from '../../tools/router.tools';
import { Router } from '@angular/router';
import { AbstractComponent } from '../abstract.component';
import { StateSubject } from '../../tools/state.subject';
import { CoursesState } from './courses.state';
import { forkJoin } from 'rxjs';
import { Message } from '../../models/message';
import { CourseService } from '../../services/course.service';
import { Course } from '../../models/courses/domain/course';
import { NotificationService } from '../../services/notification.service';
import { Scope } from '../../models/scope';
import { SessionService } from '../../services/session.service';
import { CourseParticipantService } from '../../services/course-participant.service';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { Objects } from '../../tools/objects';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { CourseSkillUser } from '../../models/courses/domain/course-skill-user';
import { CourseProgressComponent } from '../course-progress/course-progress.component';
import { LoadingComponent } from '../loading/loading.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-courses',
  templateUrl: './courses.component.html',
  styleUrls: ['./courses.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CourseProgressComponent, LoadingComponent, AsyncPipe],
})
export class CoursesComponent extends AbstractComponent implements OnInit {
  private pageService = inject(PageService);
  private courseService = inject(CourseService);
  private courseParticipantService = inject(CourseParticipantService);
  private courseSkillService = inject(CourseSkillService);
  private courseSkillUserService = inject(CourseSkillUserService);
  private sessionService = inject(SessionService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  state$: StateSubject<CoursesState> = new StateSubject<CoursesState>(
    CoursesState.create(),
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
          .reset('Courses')
          .withShowMenu(true)
          .withBackButton(() => RouterTools.goHome(this.router))
          .withSearch((query?: string) => this.search(query))
          .withActions([
            {
              text: 'New Course',
              icon: 'add',
              visible: state.data.canWrite,
              primary: true,
              enabled: true,
              active: true,
              onClick: () => this.newCourse(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    this.refresh();
  }

  public refresh(): void {
    const session = this.sessionService.session!;
    const userId = session.userId;
    const isUserContactSafe = session.contactSafe || false;

    forkJoin([
      this.courseService.all(),
      this.courseParticipantService.allByUserId(userId),
      this.courseSkillService.all(),
      this.courseSkillUserService.allByUserId(userId),
    ]).subscribe({
      next: ([courses, courseParticipants, courseSkills, courseSkillUsers]) => {
        this.state$.invoke((state) =>
          state.refresh(
            courses as Course[],
            courseParticipants as CourseParticipant[],
            courseSkills as CourseSkill[],
            courseSkillUsers as CourseSkillUser[],
            isUserContactSafe,
          ),
        );
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load courses'));
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke((state) => state.withSearch(value));
  }

  public newCourse(): void {
    RouterTools.goToCourseNew(this.router);
  }

  public goToCourse(course: Course): void {
    RouterTools.goToCourse(this.router, course.id);
  }

  public withShowInactiveCourses(show: boolean): void {
    this.state$.invoke((state) => state.withShowInactiveCourses(show));
  }

  protected readonly Objects = Objects;
}
