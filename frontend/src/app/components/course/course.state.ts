import {Action} from "../../models/action";
import {Course} from "../../models/courses/domain/course";
import {CourseParticipant} from "../../models/courses/domain/course-participant";
import {CourseStatus} from "../../models/courses/domain/course-status";
import {UserSession} from "../../models/user-session";
import {CourseTools} from "../../tools/course.tools";
import {CourseSkill} from "../../models/courses/domain/course-skill";
import {Tenant} from "../../models/tenant";

export interface CourseData {
  courseId?: number;
  course?: Course;
  userId?: number;
  actions: Action[];
  displayName: string;
  displayNameError: string;
  description: string;
  category: string;
  categoryError: string;
  isContactSafe: boolean;
  isActive: boolean;
  canEnroll: boolean;
  isEnrolled: boolean;
  isPassed: boolean;
  dirty: boolean;
  valid: boolean;
  loading: boolean;
  courseParticipantsTitleSuffix: string;
  courseSkillsTitleSuffix: string;
  allTenants: Tenant[];
  selectedTenantIds: number[];
  defaultTenantId: number | null;
}

export class CourseState {
  readonly data: CourseData;

  constructor(data: CourseData) {
    this.data = data;
  }

  public static create(): CourseState {
    return new CourseState({
      courseId: undefined,
      course: undefined,
      actions: [],
      displayName: '',
      displayNameError: '',
      description: '',
      category: '',
      categoryError: '',
      isContactSafe: false,
      isActive: true,
      canEnroll: false,
      isEnrolled: false,
      isPassed: false,
      dirty: false,
      valid: true,
      loading: true,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix([]),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix([]),
      allTenants: [],
      selectedTenantIds: [],
      defaultTenantId: null,
    });
  }

  public toCourse(): Partial<Course> {
    return {
      id: this.data.courseId || undefined,
      displayName: this.data.displayName,
      description: this.data.description,
      category: this.data.category,
      isContactSafe: this.data.isContactSafe,
      isActive: this.data.isActive,
      tenantIds: this.data.selectedTenantIds,
    };
  }

  public toCourseParticipant(): Partial<CourseParticipant> {
    return {
      courseId: this.data.courseId,
      userId: this.data.userId,
      isActive: true,
      status: CourseStatus.ENROLLED
    };
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get tenantsDirty(): boolean {
    const original = this.data.course?.tenantIds || [];
    const selected = this.data.selectedTenantIds;
    if (original.length !== selected.length) {
      return true;
    }
    return !original.every(id => selected.includes(id));
  }

  public get canSave(): boolean {
    return (this.data.dirty || this.tenantsDirty) && this.data.valid;
  }

  public get isNotNew(): boolean {
    return !!this.data.course;
  }

  public refresh(course: Course | undefined, actions: Action[], courseSkills: CourseSkill[], participants: CourseParticipant[], session: UserSession): CourseState {
    const courseParticipant = !course ? undefined : participants.find(participant => participant.courseId === course!.id && participant.userId === session.userId);
    const hasDefaultTenant = this.data.defaultTenantId !== null && this.data.defaultTenantId !== undefined;
    const defaultTenantIds = !course && hasDefaultTenant
      ? [this.data.defaultTenantId!]
      : [];
    return new CourseState({
      ...this.data,
      course: course,
      userId: session.userId,
      actions: actions,
      displayName: !course ? '' : course.displayName,
      description: !course ? '' : course.description,
      category: !course ? '' : course.category,
      isContactSafe: !course ? false : course.isContactSafe,
      isActive: !course ? true : course.isActive,
      canEnroll: !!course && !courseParticipant && course.isContactSafe === session.contactSafe,
      isEnrolled: !!course && !!courseParticipant && courseParticipant.status === CourseStatus.ENROLLED,
      isPassed: !!course && !!courseParticipant && courseParticipant.status === CourseStatus.PASSED,
      selectedTenantIds: course?.tenantIds || defaultTenantIds,
      dirty: false,
      loading: false,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix(participants),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix(courseSkills),
    }).validate();
  }

  public withLoading(loading: boolean): CourseState {
    return new CourseState({
      ...this.data,
      loading: loading,
    });
  }

  public withQueryId(courseId?: number): CourseState {
    return new CourseState({
      ...this.data,
      courseId: courseId,
    });
  }

  public withDisplayName(displayName: string): CourseState {
    return new CourseState({
      ...this.data,
      displayName: displayName,
      dirty: true,
    }).validate();
  }

  public withDescription(description: string): CourseState {
    return new CourseState({
      ...this.data,
      description: description,
      dirty: true,
    }).validate();
  }

  public withCategory(category: string): CourseState {
    return new CourseState({
      ...this.data,
      category: category,
      dirty: true,
    }).validate();
  }

  public withContactSafe(isContactSafe: boolean): CourseState {
    return new CourseState({
      ...this.data,
      isContactSafe: isContactSafe,
      dirty: true,
    }).validate();
  }

  public withActive(isActive: boolean): CourseState {
    return new CourseState({
      ...this.data,
      isActive: isActive,
      dirty: true,
    }).validate();
  }

  public withAllTenants(tenants: Tenant[], defaultTenantId: number | null): CourseState {
    const hasDefaultTenant = defaultTenantId !== null && defaultTenantId !== undefined;
    const shouldApplyDefaultTenant = !this.data.course
      && hasDefaultTenant
      && this.data.selectedTenantIds.length === 0;
    return new CourseState({
      ...this.data,
      allTenants: tenants,
      defaultTenantId: defaultTenantId,
      selectedTenantIds: shouldApplyDefaultTenant ? [defaultTenantId!] : this.data.selectedTenantIds,
    });
  }

  public withTenantToggle(tenantId: number, checked: boolean): CourseState {
    let selectedTenantIds = [...this.data.selectedTenantIds];
    if (checked && !selectedTenantIds.includes(tenantId)) {
      selectedTenantIds.push(tenantId);
    } else if (!checked) {
      selectedTenantIds = selectedTenantIds.filter(id => id !== tenantId);
    }
    return new CourseState({
      ...this.data,
      selectedTenantIds: selectedTenantIds,
    });
  }

  public isTenantSelected(tenantId: number): boolean {
    return this.data.selectedTenantIds.includes(tenantId);
  }

  public get selectedTenantObjects(): Tenant[] {
    return this.data.allTenants.filter(t => this.data.selectedTenantIds.includes(t.id));
  }

  private validate(): CourseState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Course name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Course name must be at least 3 characters';
    }

    let categoryError = '';
    if (!this.data.category) {
      categoryError = 'Category is required';
    } else if (this.data.category.length < 3) {
      categoryError = 'Category must be at least 3 characters';
    }

    return new CourseState({
      ...this.data,
      displayNameError: displayNameError,
      categoryError: categoryError,
      valid: !displayNameError && !categoryError,
    });
  }
}
