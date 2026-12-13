import {User} from '../../models/user';
import {Action} from '../../models/action';
import {CourseParticipant} from '../../models/courses/domain/course-participant';
import {Course} from '../../models/courses/domain/course';
import {CourseStatus} from '../../models/courses/domain/course-status';
import {CourseSkill} from '../../models/courses/domain/course-skill';
import {CourseSkillUser} from '../../models/courses/domain/course-skill-user';
import {CourseTools} from '../../tools/course.tools';

export interface CourseSkillInfo {
  courseId: number;
  courseSkillId: number;
  courseSkill: CourseSkill;
  displayName: string;
  isPassed: boolean;
  subCategory?: string;
}

export interface CourseSkillSectionInfo {
  infos: CourseSkillInfo[];
  category?: string;
}

export interface CourseParticipantData {
  courseId?: number;
  course?: Course;
  courseParticipantId?: number;
  courseParticipant?: CourseParticipant;
  users: User[];
  actions: Action[];
  user?: User;
  userError?: string;
  status: CourseStatus;
  statuses: CourseStatus[];
  isActive: boolean;
  dirty: boolean;
  valid: boolean;
  loading: boolean;

  showCourseSkills: boolean;
  courseSkills: CourseSkill[];
  courseSkillUsers: CourseSkillUser[];
  courseSkillSectionInfos: CourseSkillSectionInfo[];
  scores: number[];
  scoreDirty: boolean;
}

export class CourseParticipantState {
  readonly data: CourseParticipantData;

  constructor(data: CourseParticipantData) {
    this.data = data;
  }

  public static create(): CourseParticipantState {
    return new CourseParticipantState({
      courseId: undefined,
      course: undefined,
      courseParticipantId: undefined,
      courseParticipant: undefined,
      users: [],
      actions: [],
      status: CourseStatus.ENROLLED,
      statuses: CourseStatus.VALUES,
      isActive: false,
      dirty: false,
      valid: true,
      loading: true,

      showCourseSkills: false,
      courseSkills: [],
      courseSkillUsers: [],
      courseSkillSectionInfos: [],
      scores: [0, 20, 40, 60, 80, 100],
      scoreDirty: false
    });
  }

  public toCourseParticipant(): Partial<CourseParticipant> {
    return {
      id: this.data.courseParticipantId,
      courseId: this.data.courseId,
      userId: this.data.user?.id || undefined,
      status: this.data.status,
      isActive: this.data.isActive
    };
  }

  public toCourseSkillUser(courseSkillId: number): Partial<CourseSkillUser> {
    const existingCourseSkillUser = this.data.courseSkillUsers.find(
      csu => csu.courseSkillId === courseSkillId && csu.userId === this.data.user?.id
    );
    if (existingCourseSkillUser) {
      return {
        ...existingCourseSkillUser,
        trainerScore: CourseTools.isPassed(existingCourseSkillUser) ? undefined : 100
      };
    }

    return {
      userId: Number(this.data.user!.id),
      courseSkillId: courseSkillId,
      trainerScore: 100
    };
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canEditUser(): boolean {
    return this.data.actions.includes(Action.EDIT) && !this.data.courseParticipantId;
  }

  public get canEditScore(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canSave(): boolean {
    return this.data.dirty && this.data.valid;
  }

  public get canAddAnother(): boolean {
    return !this.data.courseParticipant && this.data.actions.includes(Action.EDIT);
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public refresh(
    course: Course | undefined,
    participant: CourseParticipant | undefined,
    users: User[],
    courseSkills: CourseSkill[],
    courseSkillUsers: CourseSkillUser[],
    actions: Action[]
  ): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      course: course,
      courseParticipant: participant,
      users: users,
      courseSkills: courseSkills,
      courseSkillUsers: courseSkillUsers,
      actions: actions,
      isActive: participant ? participant.isActive : true,
      user: participant ? users.find(user => user.id === participant.userId) : undefined,
      status: participant ? participant.status : CourseStatus.ENROLLED,
      dirty: false,
      scoreDirty: false,
      loading: false
    })
      .updateCourseSkillInfos()
      .validate();
  }

  private updateCourseSkillInfos(): CourseParticipantState {
    const skillSectionInfos = this.data.courseSkills.reduce((acc: CourseSkillSectionInfo[], courseSkill: CourseSkill) => {
      const section = acc.find(section => section.category === courseSkill.category.displayName);
      const courseSkillUser = this.data.courseSkillUsers.find(
        csu => csu.courseSkillId === courseSkill.id && csu.userId === this.data.user?.id
      );

      const info = {
        courseId: this.data.courseId!,
        courseSkillId: courseSkill.id,
        courseSkill: courseSkill,
        displayName: courseSkill.displayName,
        isPassed: CourseTools.isPassed(courseSkillUser),
        subCategory: courseSkill.subCategory
      } as CourseSkillInfo;

      if (section) {
        section.infos.push(info);
      } else {
        acc.push({
          category: courseSkill.category.displayName,
          infos: [info]
        });
      }
      return acc;
    }, []);

    const cleanedSkillSectionInfos = skillSectionInfos.map(section => {
      const sortedSkillInfos = section.infos.sort((a, b) =>
        (a.subCategory + a.courseSkill.displayName).localeCompare(b.subCategory + b.courseSkill.displayName)
      );
      const foundSubcategories: string[] = [];
      const cleanedSkillInfos = sortedSkillInfos.map(info => {
        const newSubCategory = !foundSubcategories.includes(info.subCategory || '');
        if (newSubCategory) {
          foundSubcategories.push(info.subCategory || '');
          return info;
        }
        return {
          ...info,
          subCategory: undefined
        };
      });

      return {
        ...section,
        infos: cleanedSkillInfos
      };
    });

    return new CourseParticipantState({
      ...this.data,
      courseSkillSectionInfos: cleanedSkillSectionInfos
    });
  }

  public withLoading(loading: boolean): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      loading: loading
    });
  }

  public withQueryIds(courseId: number | undefined, participantId: number | undefined): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      courseId: courseId,
      courseParticipantId: participantId
    });
  }

  public withUser(user: User): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      user: user,
      dirty: true
    }).validate();
  }

  public withStatus(status: CourseStatus): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      status: status,
      dirty: true
    }).validate();
  }

  public withIsActive(isActive: boolean): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      isActive: isActive,
      dirty: true
    });
  }

  public withSkillScore(courseSkillId: number, score: number): CourseParticipantState {
    return new CourseParticipantState({
      ...this.data,
      courseSkillUsers: this.data.courseSkillUsers.map(csu => {
        if (csu.courseSkillId === courseSkillId && csu.userId === this.data.user?.id) {
          return {
            ...csu,
            trainerScore: score
          };
        }
        return csu;
      })
    })
      .updateCourseSkillInfos()
      .validate();
  }

  private validate(): CourseParticipantState {
    let userError = '';
    if (!this.data.user) {
      userError = 'User is required';
    }

    return new CourseParticipantState({
      ...this.data,
      userError: userError,
      valid: !userError
    });
  }
}
