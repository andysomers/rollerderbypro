import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { CourseParticipantState } from './course-participant.state';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationService } from '../../services/notification.service';
import { RouterTools } from '../../tools/router.tools';
import { Message } from '../../models/message';
import { StateSubject } from '../../tools/state.subject';
import { forkJoin, Observable, of } from 'rxjs';
import { DialogOptions } from '../../models/dialog-options';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { User } from '../../models/user';
import { CourseParticipantService } from '../../services/course-participant.service';
import { CourseService } from '../../services/course.service';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { Course } from '../../models/courses/domain/course';
import { UserService } from '../../services/user.service';
import { Action } from '../../models/action';
import { RendererTools } from '../../tools/renderer.tools';
import { CourseStatus } from '../../models/courses/domain/course-status';
import { CourseSkillUser } from '../../models/courses/domain/course-skill-user';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { LoadingComponent } from '../loading/loading.component';
import { IconComponent } from '../icon/icon.component';
import { SelectComponent } from '../select/select.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-course-participant',
  templateUrl: './course-participant.component.html',
  styleUrls: ['./course-participant.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    IconComponent,
    SelectComponent,
    CheckboxComponent,
    AsyncPipe,
  ],
})
export class CourseParticipantComponent implements OnInit {
  private courseService = inject(CourseService);
  private courseParticipantService = inject(CourseParticipantService);
  private userService = inject(UserService);
  private courseSkillService = inject(CourseSkillService);
  private courseSkillUserService = inject(CourseSkillUserService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private dialogService = inject(DialogService);

  protected readonly RendererTools = RendererTools;

  state$: StateSubject<CourseParticipantState> =
    new StateSubject<CourseParticipantState>(CourseParticipantState.create());

  constructor() {
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(state.data.user?.displayName || 'New Participant')
          .withBackButton(() =>
            RouterTools.goToCourseParticipants(
              this.router,
              state.data.courseId!,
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
              text: 'Save & Add Another',
              icon: 'save_multi',
              visible: state.canAddAnother,
              enabled: state.canSave,
              active: false,
              primary: false,
              onClick: () => this.save(true),
            },
            {
              text: 'Delete',
              icon: 'delete',
              visible: state.canDelete,
              enabled: !!state.data.courseParticipant?.id,
              active: false,
              primary: false,
              onClick: () => this.delete(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, (params) => {
      const courseId = RouterTools.toNumber(params, 'courseId');
      const participantId = RouterTools.toNumber(params, 'participantId');
      this.state$.invoke((state) =>
        state.withQueryIds(courseId, participantId),
      );
    });
    this.state$
      .get((state) => state.data.courseId + '' + state.data.courseParticipantId)
      .subscribe(() => {
        this.refresh();
      });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const courseId = state.data.courseId;
    const courseParticipantId = state.data.courseParticipantId;

    if (!courseId) {
      this.state$.invoke((state) =>
        state.refresh(undefined, undefined, [], [], [], []),
      );
      return;
    }

    forkJoin([
      this.courseService.oneById(courseId),
      courseParticipantId
        ? this.courseParticipantService.oneById(courseParticipantId)
        : of(undefined),
      this.userService.getUsers(),
      this.courseSkillService.allByCourseId(courseId),
      this.courseParticipantService.getActions(courseParticipantId),
    ]).subscribe({
      next: ([course, courseParticipant, users, courseSkills, actions]) => {
        const userId: number | undefined = courseParticipant?.userId;
        const courseSkillUsers$: Observable<CourseSkillUser[]> = userId
          ? this.courseSkillUserService.allByUserId(userId)
          : of([]);
        courseSkillUsers$.subscribe((courseSkillUsers) => {
          this.state$.invoke((state) =>
            state.refresh(
              course as Course,
              courseParticipant as CourseParticipant,
              users as User[],
              courseSkills as CourseSkill[],
              courseSkillUsers as CourseSkillUser[],
              actions as Action[],
            ),
          );
        });
      },
      error: () => {
        this.notificationService.show(
          Message.error(`Failed to load Participant`),
        );
      },
    });
  }

  public save(addAnother: boolean = false): void {
    const state = this.state$.getValue();
    if (!state.data.courseParticipant) {
      const newCourseParticipant = state.toCourseParticipant();
      this.courseParticipantService.create(newCourseParticipant).subscribe({
        next: (courseParticipant) => {
          if (addAnother) {
            this.notificationService.show(
              Message.success(
                'Participant added: ' + state.data.user!.displayName,
              ),
            );
            this.refresh();
          } else {
            RouterTools.goToCourseParticipant(
              this.router,
              state.data.courseId!,
              courseParticipant.id,
            );
          }
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to create Participant'),
          );
        },
      });
      return;
    }

    const updatedCourseParticipant = state.toCourseParticipant();
    this.courseParticipantService
      .update(state.data.courseParticipant.id, updatedCourseParticipant)
      .subscribe({
        next: () => this.refresh(),
        error: () => {
          this.notificationService.show(
            Message.error('Failed to update Participant'),
          );
        },
      });
  }

  public toggleSkillPassed(courseSkillId: number): void {
    const state = this.state$.getValue();
    const courseSkillUser = state.toCourseSkillUser(courseSkillId);

    // Create
    if (courseSkillUser.id === undefined) {
      this.courseSkillUserService.create(courseSkillUser).subscribe({
        next: () => {
          this.notificationService.show(Message.success('New score added'));
          this.refresh();
        },
        error: () => {
          this.notificationService.show(Message.error('Failed to add score'));
        },
      });
      return;
    }

    // Update
    this.courseSkillUserService
      .update(courseSkillUser.id!, courseSkillUser)
      .subscribe({
        next: (saved) => {
          this.notificationService.show(Message.success('Score updated'));
          this.state$.invoke((state) =>
            state.withSkillScore(courseSkillId, saved.trainerScore!),
          );
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to update score'),
          );
        },
      });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create(
        'Delete Participant',
        'Are you sure you want to delete this Participant?',
      ).withConfirm(() => this.doDelete()),
    );
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.courseParticipant) {
      return;
    }
    this.courseParticipantService
      .delete(state.data.courseParticipant.id)
      .subscribe({
        next: () => {
          RouterTools.goToCourseParticipants(this.router, state.data.courseId!);
          this.notificationService.show(Message.success('Participant deleted'));
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to delete Participant'),
          );
        },
      });
  }

  public withUser(user: User): void {
    this.state$.invoke((state) => state.withUser(user));
  }

  public withStatus(status: CourseStatus): void {
    this.state$.invoke((state) => state.withStatus(status));
  }

  public withIsActive(checked: boolean): void {
    this.state$.invoke((state) => state.withIsActive(checked));
  }
}
