import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { NotificationService } from '../../services/notification.service';
import { Message } from '../../models/message';
import { CourseState } from './course.state';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTools } from '../../tools/router.tools';
import { StateSubject } from '../../tools/state.subject';
import { forkJoin, of } from 'rxjs';
import { DialogService } from '../../services/dialog.service';
import { DialogOptions } from '../../models/dialog-options';
import { PageService } from '../../services/page.service';
import { CourseService } from '../../services/course.service';
import { Course } from '../../models/courses/domain/course';
import { Action } from '../../models/action';
import { CourseParticipantService } from '../../services/course-participant.service';
import { Tabs } from '../../models/tabs';
import { Tab } from '../../models/tab';
import { SessionService } from '../../services/session.service';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { Objects } from '../../tools/objects';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { TenantService } from '../../services/tenant.service';
import { LoadingComponent } from '../loading/loading.component';
import { IconComponent } from '../icon/icon.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-course',
  templateUrl: './course.component.html',
  styleUrls: ['./course.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, CheckboxComponent, AsyncPipe],
})
export class CourseComponent implements OnInit {
  private courseService = inject(CourseService);
  private courseSkillService = inject(CourseSkillService);
  private courseParticipantService = inject(CourseParticipantService);
  private sessionService = inject(SessionService);
  private tenantService = inject(TenantService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private route = inject(ActivatedRoute);
  private pageService = inject(PageService);
  private router = inject(Router);

  state$: StateSubject<CourseState> = new StateSubject<CourseState>(
    CourseState.create(),
  );

  constructor() {
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(
            Objects.stripSortPrefix(state.data.course?.displayName) ||
              'New Course',
          )
          .withBackButton(() => RouterTools.goToCourses(this.router))
          .withTabs(
            Tabs.of(
              [
                Tab.of('Info', true),
                Tab.of(
                  'Course Skills' + state.data.courseSkillsTitleSuffix,
                  state.isNotNew,
                  () =>
                    RouterTools.goToCourseSkills(
                      this.router,
                      state.data.courseId!,
                    ),
                ),
                Tab.of(
                  'Participants' + state.data.courseParticipantsTitleSuffix,
                  state.isNotNew,
                  () =>
                    RouterTools.goToCourseParticipants(
                      this.router,
                      state.data.courseId!,
                    ),
                ),
              ],
              0,
            ),
          )
          .withActions([
            {
              text: 'Save',
              icon: 'save',
              visible: state.canEdit,
              enabled: state.canSave,
              active: true,
              primary: true,
              onClick: () => this.save(),
            },
            {
              text: 'Delete',
              icon: 'delete',
              visible: state.canDelete,
              enabled: !!state.data.course?.id,
              active: false,
              primary: false,
              onClick: () => this.delete(),
            },
            {
              text: 'Enroll',
              icon: 'favorite',
              visible: state.data.canEnroll,
              enabled: true,
              active: !state.canEdit,
              primary: !state.canEdit,
              onClick: () => this.enroll(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    this.loadTenants();
    RouterTools.observeParamMap(this.route, (params) => {
      const courseId = RouterTools.toNumber(params, 'courseId');
      this.state$.invoke((state) => state.withQueryId(courseId));
    });
    this.state$
      .get((state) => '' + state.data.courseId)
      .subscribe(() => {
        this.refresh();
      });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const courseId = state.data.courseId;
    const session = this.sessionService.session;

    forkJoin([
      courseId ? this.courseService.oneById(courseId) : of(undefined),
      this.courseService.getActions(courseId),
      courseId ? this.courseSkillService.allByCourseId(courseId) : of([]),
      courseId ? this.courseParticipantService.allByCourseId(courseId) : of([]),
    ]).subscribe({
      next: ([course, actions, courseSkills, participants]) => {
        this.state$.invoke((state) =>
          state.refresh(
            course as Course,
            actions as Action[],
            courseSkills as CourseSkill[],
            participants as CourseParticipant[],
            session!,
          ),
        );
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to load course`));
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public save(): void {
    const state = this.state$.getValue();
    if (!state.data.course) {
      const newCourse = state.toCourse();
      this.courseService.create(newCourse).subscribe({
        next: (course) => {
          RouterTools.goToCourse(this.router, course.id);
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to create course'),
          );
        },
      });
      return;
    }

    const updatedCourse = state.toCourse();
    this.courseService.update(state.data.course.id, updatedCourse).subscribe({
      next: () => this.refresh(),
      error: () => {
        this.notificationService.show(Message.error('Failed to update course'));
      },
    });
  }

  public delete() {
    this.dialogService.show(
      DialogOptions.create(
        'Delete Course',
        'Are you sure you want to delete this course?',
      ).withConfirm(() => this.doDelete()),
    );
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.course) {
      return;
    }
    this.courseService.delete(state.data.course.id).subscribe({
      next: () => {
        this.notificationService.show(Message.success('Course deleted'));
        RouterTools.goToCourses(this.router);
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to delete course'));
      },
    });
  }

  public enroll(): void {
    const state = this.state$.getValue();
    if (!state.data.course) {
      return;
    }
    const newCourseParticipant = state.toCourseParticipant();
    this.courseParticipantService.create(newCourseParticipant).subscribe({
      next: () => {
        this.notificationService.show(Message.success('Enrolled in course'));
        this.refresh();
      },
      error: () => {
        this.notificationService.show(
          Message.error('Failed to enroll in course'),
        );
      },
    });
  }

  public withDisplayName(event: Event): void {
    this.state$.invoke((state) => state.withDisplayName((event.target as HTMLInputElement).value));
  }

  public withDescription(event: Event): void {
    this.state$.invoke((state) => state.withDescription((event.target as HTMLInputElement).value));
  }

  public withCategory(event: Event): void {
    this.state$.invoke((state) => state.withCategory((event.target as HTMLInputElement).value));
  }

  public withContactSafe(value: boolean): void {
    this.state$.invoke((state) => state.withContactSafe(value));
  }

  public withActive(value: boolean): void {
    this.state$.invoke((state) => state.withActive(value));
  }

  public withTenantToggle(tenantId: number, checked: boolean): void {
    this.state$.invoke((state) => state.withTenantToggle(tenantId, checked));
  }

  private loadTenants(): void {
    const defaultTenantId =
      this.sessionService.session?.currentTenantId ?? null;
    this.tenantService.getTenants().subscribe({
      next: (tenants) => {
        this.state$.invoke((state) =>
          state.withAllTenants(tenants, defaultTenantId),
        );
      },
    });
  }
}
