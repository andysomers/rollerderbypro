import {Action} from '../../models/action';
import {Course} from '../../models/courses/domain/course';
import {CourseSkill} from '../../models/courses/domain/course-skill';
import {CourseParticipant} from '../../models/courses/domain/course-participant';
import {CourseSkillUser} from '../../models/courses/domain/course-skill-user';
import {User} from '../../models/user';
import {SkillCategory} from '../../models/courses/domain/skill-category';
import {CourseTools} from '../../tools/course.tools';

export interface CourseParticipantInfo {
  user: User;
  isPassed: boolean;
}

export interface CourseSkillData {
  courseId?: number;
  course?: Course;
  courseSkillId?: number;
  courseSkill?: CourseSkill;
  actions: Action[];
  courseSkillUsers: CourseSkillUser[];
  courseParticipants: CourseParticipant[];
  courseParticipantInfos: CourseParticipantInfo[];
  users: User[];
  displayName: string;
  displayNameError?: string;
  description: string;
  category?: SkillCategory;
  categories: SkillCategory[];
  subCategory: string;
  isActive: boolean;
  dirty: boolean;
  valid: boolean;
  loading: boolean;
}

export class CourseSkillState {
  readonly data: CourseSkillData;

  constructor(data: CourseSkillData) {
    this.data = data;
  }

  public static create(): CourseSkillState {
    return new CourseSkillState({
      courseId: undefined,
      course: undefined,
      courseSkillId: undefined,
      courseSkill: undefined,
      courseSkillUsers: [],
      courseParticipants: [],
      courseParticipantInfos: [],
      users: [],
      actions: [],
      displayName: '',
      description: '',
      category: undefined,
      categories: SkillCategory.VALUES,
      subCategory: '',
      isActive: true,
      dirty: false,
      valid: true,
      loading: true
    });
  }

  public toCourseSkill(): Partial<CourseSkill> {
    return {
      id: this.data.courseSkillId,
      courseId: this.data.courseId,
      displayName: this.data.displayName,
      description: this.data.description,
      category: this.data.category,
      subCategory: this.data.subCategory,
      isActive: this.data.isActive
    };
  }

  public toCourseSkillUser(userId: number): Partial<CourseSkillUser> {
    const courseSkillId = this.data.courseSkillId!;
    const existingCourseSkillUser = this.data.courseSkillUsers.find(csu => csu.courseSkillId === courseSkillId && csu.userId === userId);
    if (existingCourseSkillUser) {
      return {
        ...existingCourseSkillUser,
        trainerScore: CourseTools.isPassed(existingCourseSkillUser) ? undefined : 100
      };
    }

    return {
      userId: userId,
      courseSkillId: courseSkillId,
      trainerScore: 100
    };
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canSave(): boolean {
    return this.data.dirty && this.data.valid;
  }

  public get canAddAnother(): boolean {
    return !this.data.courseSkill && this.data.actions.includes(Action.EDIT);
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public refresh(
    course: Course | undefined,
    courseSkill: CourseSkill | undefined,
    courseSkillUsers: CourseSkillUser[],
    courseParticipants: CourseParticipant[],
    users: User[],
    actions: Action[]
  ): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      course: course,
      courseSkill: courseSkill,
      actions: actions,
      isActive: courseSkill ? courseSkill.isActive : true,
      displayName: courseSkill ? courseSkill.displayName : '',
      description: courseSkill ? courseSkill.description : '',
      category: courseSkill ? courseSkill.category : undefined,
      subCategory: courseSkill ? courseSkill.subCategory : '',
      courseSkillUsers: courseSkillUsers,
      courseParticipants: courseParticipants,
      users: users,
      dirty: false,
      loading: false
    })
      .updateCourseParticipantInfos()
      .validate();
  }

  private updateCourseParticipantInfos(): CourseSkillState {
    if (!this.canEdit) {
      return this;
    }

    const courseParticipantInfos = this.data.courseParticipants
      .filter(courseParticipant => courseParticipant.isActive)
      .map(courseParticipant => {
        const user = this.data.users.find(user => user.id === courseParticipant.userId);
        const courseSkillUser = this.data.courseSkillUsers.find(
          csu => csu.courseSkillId === this.data.courseSkillId && csu.userId === courseParticipant.userId
        );
        return {
          user: user!,
          isPassed: CourseTools.isPassed(courseSkillUser)
        } as CourseParticipantInfo;
      })
      .sort((a, b) => a.user.displayName.localeCompare(b.user.displayName));

    return new CourseSkillState({
      ...this.data,
      courseParticipantInfos: courseParticipantInfos
    });
  }

  public withLoading(loading: boolean): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      loading: loading
    });
  }

  public withQueryIds(courseId: number | undefined, courseSkillId: number | undefined): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      courseId: courseId,
      courseSkillId: courseSkillId
    });
  }

  public withDisplayName(displayName: string): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      displayName: displayName,
      dirty: true
    }).validate();
  }

  public withDescription(description: string): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      description: description,
      dirty: true
    }).validate();
  }

  public withCategory(category: SkillCategory): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      category: category,
      dirty: true
    }).validate();
  }

  public withSubCategory(subCategory: string): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      subCategory: subCategory,
      dirty: true
    }).validate();
  }

  public withIsActive(isActive: boolean): CourseSkillState {
    return new CourseSkillState({
      ...this.data,
      isActive: isActive,
      dirty: true
    });
  }

  public withSkillScore(userId: number, score: number): CourseSkillState {
    const courseSkillId = this.data.courseSkillId!;
    return new CourseSkillState({
      ...this.data,
      courseSkillUsers: this.data.courseSkillUsers.map(csu => {
        if (csu.courseSkillId === courseSkillId && csu.userId === userId) {
          return {
            ...csu,
            trainerScore: score
          };
        }
        return csu;
      })
    })
      .updateCourseParticipantInfos()
      .validate();
  }

  private validate(): CourseSkillState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Skill name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Skill name must be at least 3 characters';
    }

    return new CourseSkillState({
      ...this.data,
      displayNameError: displayNameError,
      valid: !displayNameError && !!this.data.category
    });
  }
}
