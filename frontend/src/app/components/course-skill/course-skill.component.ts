import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { CourseSkillState } from './course-skill.state';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationService } from '../../services/notification.service';
import { RouterTools } from '../../tools/router.tools';
import { Message } from '../../models/message';
import { StateSubject } from '../../tools/state.subject';
import { forkJoin, of } from 'rxjs';
import { DialogOptions } from '../../models/dialog-options';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { CourseService } from '../../services/course.service';
import { Course } from '../../models/courses/domain/course';
import { Action } from '../../models/action';
import { RendererTools } from '../../tools/renderer.tools';
import { CourseSkillService } from '../../services/course-skill.service';
import { CourseSkill } from '../../models/courses/domain/course-skill';
import { CourseSkillUserService } from '../../services/course-skill-user.service';
import { CourseParticipant } from '../../models/courses/domain/course-participant';
import { CourseParticipantService } from '../../services/course-participant.service';
import { UserService } from '../../services/user.service';
import { User } from '../../models/user';
import { SkillCategory } from '../../models/courses/domain/skill-category';
import { CourseSkillUser } from '../../models/courses/domain/course-skill-user';
import { LoadingComponent } from '../loading/loading.component';
import { IconComponent } from '../icon/icon.component';
import { AutoResizeDirective } from '../../directives/auto-resize.directive';
import { SelectComponent } from '../select/select.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-course-skill',
  templateUrl: './course-skill.component.html',
  styleUrls: ['./course-skill.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    IconComponent,
    AutoResizeDirective,
    SelectComponent,
    CheckboxComponent,
    AsyncPipe,
  ],
})
export class CourseSkillComponent implements OnInit {
  private courseService = inject(CourseService);
  private courseSkillService = inject(CourseSkillService);
  private courseSkillUserService = inject(CourseSkillUserService);
  private courseParticipantService = inject(CourseParticipantService);
  private userService = inject(UserService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private dialogService = inject(DialogService);

  protected readonly RendererTools = RendererTools;

  state$: StateSubject<CourseSkillState> = new StateSubject<CourseSkillState>(
    CourseSkillState.create(),
  );

  constructor() {
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(state.data.courseSkill?.displayName || 'New Skill')
          .withBackButton(() =>
            RouterTools.goToCourseSkills(this.router, state.data.courseId!),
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
              enabled: !!state.data.courseSkill?.id,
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
      .get((state) => state.data.courseId + '' + state.data.courseSkillId)
      .subscribe(() => {
        this.refresh();
      });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const courseId = state.data.courseId;
    const courseSkillId = state.data.courseSkillId;

    if (!courseId) {
      this.state$.invoke((state) =>
        state.refresh(undefined, undefined, [], [], [], []),
      );
      return;
    }

    forkJoin([
      this.courseService.oneById(courseId),
      courseSkillId
        ? this.courseSkillService.oneById(courseSkillId)
        : of(undefined),
      courseId ? this.courseParticipantService.allByCourseId(courseId) : of([]),
      this.userService.getUsers(),
      this.courseSkillService.getActions(courseSkillId),
    ]).subscribe({
      next: ([course, courseSkill, courseParticipants, users, actions]) => {
        if (!courseSkill) {
          this.state$.invoke((state) =>
            state.refresh(
              course as Course,
              undefined,
              [],
              courseParticipants as CourseParticipant[],
              users as User[],
              actions as Action[],
            ),
          );
          return;
        }

        this.courseSkillUserService
          .allByCourseSkillId(courseSkill.id)
          .subscribe({
            next: (courseSkillUsers) => {
              this.state$.invoke((state) =>
                state.refresh(
                  course as Course,
                  courseSkill as CourseSkill,
                  courseSkillUsers as CourseSkillUser[],
                  courseParticipants as CourseParticipant[],
                  users as User[],
                  actions as Action[],
                ),
              );
            },
            error: () => {
              this.notificationService.show(
                Message.error(`Failed to load Skill`),
              );
            },
          });
      },
      error: () => {
        this.notificationService.show(Message.error(`Failed to load Skill`));
      },
    });
  }

  public save(addAnother: boolean = false): void {
    const state = this.state$.getValue();
    if (!state.data.courseSkill) {
      const newCourseSkill = state.toCourseSkill();
      this.courseSkillService.create(newCourseSkill).subscribe({
        next: (courseSkill) => {
          if (addAnother) {
            this.notificationService.show(
              Message.success('Skill added: ' + state.data.displayName),
            );
            this.refresh();
          } else {
            RouterTools.goToCourseSkill(
              this.router,
              state.data.courseId!,
              courseSkill.id,
            );
          }
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to create Skill'),
          );
        },
      });
      return;
    }

    const updatedCourseSkill = state.toCourseSkill();
    this.courseSkillService
      .update(state.data.courseSkill.id, updatedCourseSkill)
      .subscribe({
        next: () => this.refresh(),
        error: () => {
          this.notificationService.show(
            Message.error('Failed to update Skill'),
          );
        },
      });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create(
        'Delete Skill',
        'Are you sure you want to delete this Skill?',
      ).withConfirm(() => this.doDelete()),
    );
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.courseSkill) {
      return;
    }
    this.courseSkillService.delete(state.data.courseSkill.id).subscribe({
      next: () => {
        RouterTools.goToCourseSkills(this.router, state.data.courseId!);
        this.notificationService.show(Message.success('Skill deleted'));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to delete Skill'));
      },
    });
  }

  public withDisplayName(event: Event): void {
    this.state$.invoke((state) => state.withDisplayName((event.target as HTMLInputElement).value));
  }

  public withDescription(event: Event): void {
    this.state$.invoke((state) => state.withDescription((event.target as HTMLInputElement).value));
  }

  public withCategory(category: SkillCategory): void {
    this.state$.invoke((state) => state.withCategory(category));
  }

  public withSubCategory(event: Event): void {
    this.state$.invoke((state) => state.withSubCategory((event.target as HTMLInputElement).value));
  }

  public withIsActive(checked: boolean): void {
    this.state$.invoke((state) => state.withIsActive(checked));
  }

  public toggleSkillPassed(userId: number): void {
    const state = this.state$.getValue();
    const courseSkillUser = state.toCourseSkillUser(userId);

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
            state.withSkillScore(userId, saved.trainerScore!),
          );
        },
        error: () => {
          this.notificationService.show(
            Message.error('Failed to update score'),
          );
        },
      });
  }
}
