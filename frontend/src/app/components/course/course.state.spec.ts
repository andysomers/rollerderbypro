import {CourseState} from './course.state';
import {Action} from '../../models/action';
import {CourseStatus} from '../../models/courses/domain/course-status';

describe('CourseState', () => {
  function course(over: any = {}): any {
    return {
      id: 5,
      displayName: 'Basic skills',
      description: 'desc',
      category: 'Skating',
      isContactSafe: true,
      isActive: true,
      tenantIds: [1, 2],
      ...over,
    };
  }

  const session = (over: any = {}): any => ({userId: 10, contactSafe: true, ...over});

  function loaded(c: any = course(), participants: any[] = [], actions: Action[] = [], skills: any[] = [], sess = session()): CourseState {
    return CourseState.create().refresh(c === null ? undefined : c, actions, skills, participants, sess);
  }

  describe('refresh', () => {
    it('copies the course into the editable fields', () => {
      const s = loaded();
      expect(s.data.displayName).toBe('Basic skills');
      expect(s.data.description).toBe('desc');
      expect(s.data.category).toBe('Skating');
      expect(s.data.isContactSafe).toBe(true);
      expect(s.data.isActive).toBe(true);
      expect(s.data.selectedTenantIds).toEqual([1, 2]);
      expect(s.data.userId).toBe(10);
      expect(s.data.dirty).toBe(false);
      expect(s.data.loading).toBe(false);
      expect(s.isNotNew).toBe(true);
    });

    it('uses defaults for a new course and marks it invalid', () => {
      const s = loaded(null);
      expect(s.isNotNew).toBe(false);
      expect(s.data.displayName).toBe('');
      expect(s.data.isActive).toBe(true);
      expect(s.data.isContactSafe).toBe(false);
      expect(s.data.canEnroll).toBe(false);
      expect(s.data.displayNameError).toBe('Course name is required');
      expect(s.data.categoryError).toBe('Category is required');
      expect(s.data.valid).toBe(false);
    });

    it('preselects the default tenant for a new course only', () => {
      const base = CourseState.create().withAllTenants([], 7);
      expect(base.refresh(undefined, [], [], [], session()).data.selectedTenantIds).toEqual([7]);
      expect(base.refresh(course({tenantIds: []}), [], [], [], session()).data.selectedTenantIds).toEqual([]);
    });

    it('titles show the count of active participants and active skills', () => {
      const s = loaded(course(), [{courseId: 5, userId: 1, isActive: true}, {courseId: 5, userId: 2, isActive: false}], [], [{isActive: true}, {isActive: true}, {isActive: false}]);
      expect(s.data.courseParticipantsTitleSuffix).toBe(' (1)');
      expect(s.data.courseSkillsTitleSuffix).toBe(' (2)');
    });
  });

  describe('enrollment', () => {
    const participant = (status: CourseStatus, over: any = {}) => ({courseId: 5, userId: 10, status, isActive: true, ...over});

    it('can enroll when not yet a participant and contact safety matches', () => {
      expect(loaded().data.canEnroll).toBe(true);
      expect(loaded(course({isContactSafe: false}), [], [], [], session({contactSafe: false})).data.canEnroll).toBe(true);
    });

    it('cannot enroll when the contact-safe status of course and user differ', () => {
      expect(loaded(course({isContactSafe: true}), [], [], [], session({contactSafe: false})).data.canEnroll).toBe(false);
      expect(loaded(course({isContactSafe: false}), [], [], [], session({contactSafe: true})).data.canEnroll).toBe(false);
    });

    it('is enrolled and cannot enroll again when the user is an enrolled participant', () => {
      const s = loaded(course(), [participant(CourseStatus.ENROLLED)]);
      expect(s.data.isEnrolled).toBe(true);
      expect(s.data.isPassed).toBe(false);
      expect(s.data.canEnroll).toBe(false);
    });

    it('is passed when the participant status is passed', () => {
      const s = loaded(course(), [participant(CourseStatus.PASSED)]);
      expect(s.data.isPassed).toBe(true);
      expect(s.data.isEnrolled).toBe(false);
      expect(s.data.canEnroll).toBe(false);
    });

    it('ignores participants of other users or other courses', () => {
      const s = loaded(course(), [participant(CourseStatus.PASSED, {userId: 99}), participant(CourseStatus.PASSED, {courseId: 6})]);
      expect(s.data.isEnrolled).toBe(false);
      expect(s.data.isPassed).toBe(false);
      expect(s.data.canEnroll).toBe(true);
    });
  });

  describe('permissions', () => {
    it('reads edit and delete from the actions', () => {
      expect(loaded(course(), [], [Action.READ]).canEdit).toBe(false);
      expect(loaded(course(), [], [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(course(), [], [Action.EDIT]).canDelete).toBe(false);
      expect(loaded(course(), [], [Action.DELETE]).canDelete).toBe(true);
    });
  });

  describe('validation', () => {
    it('requires a name of at least 3 characters', () => {
      expect(loaded().withDisplayName('').data.displayNameError).toBe('Course name is required');
      expect(loaded().withDisplayName('ab').data.displayNameError).toBe('Course name must be at least 3 characters');
      expect(loaded().withDisplayName('abc').data.displayNameError).toBe('');
    });

    it('requires a category of at least 3 characters', () => {
      expect(loaded().withCategory('').data.categoryError).toBe('Category is required');
      expect(loaded().withCategory('ab').data.categoryError).toBe('Category must be at least 3 characters');
      expect(loaded().withCategory('abc').data.categoryError).toBe('');
    });

    it('is invalid when either field is wrong and valid when both are right', () => {
      expect(loaded().withDisplayName('x').data.valid).toBe(false);
      expect(loaded().withCategory('x').data.valid).toBe(false);
      expect(loaded().withDisplayName('Name').withCategory('Cat').data.valid).toBe(true);
    });
  });

  describe('canSave', () => {
    it('is false right after loading', () => {
      expect(loaded().canSave).toBe(false);
    });

    it('is true after a field change while valid', () => {
      const changes: ((s: CourseState) => CourseState)[] = [
        s => s.withDisplayName('Other'),
        s => s.withDescription('x'),
        s => s.withCategory('Other'),
        s => s.withContactSafe(false),
        s => s.withActive(false),
      ];
      for (const change of changes) {
        const s = change(loaded());
        expect(s.data.dirty).toBe(true);
        expect(s.canSave).toBe(true);
      }
    });

    it('is false when dirty but invalid', () => {
      expect(loaded().withDisplayName('x').canSave).toBe(false);
    });

    it('is true after a tenant change alone', () => {
      expect(loaded().withTenantToggle(3, true).canSave).toBe(true);
    });

    it('is false when a tenant change makes no difference to the original', () => {
      expect(loaded().withTenantToggle(1, false).withTenantToggle(1, true).canSave).toBe(false);
    });
  });

  describe('tenants', () => {
    it('is dirty when a tenant is replaced by another of the same count', () => {
      expect(loaded().withTenantToggle(2, false).withTenantToggle(3, true).tenantsDirty).toBe(true);
    });

    it('does not add a tenant twice and ignores removing an unselected one', () => {
      expect(loaded().withTenantToggle(1, true).data.selectedTenantIds).toEqual([1, 2]);
      expect(loaded().withTenantToggle(9, false).data.selectedTenantIds).toEqual([1, 2]);
    });

    it('compares against an empty list for a new course', () => {
      const s = loaded(null);
      expect(s.tenantsDirty).toBe(false);
      expect(s.withTenantToggle(1, true).tenantsDirty).toBe(true);
    });

    it('reports selection and selected tenant objects', () => {
      const tenants: any[] = [{id: 1}, {id: 2}, {id: 3}];
      const s = loaded(course({tenantIds: [1, 3]})).withAllTenants(tenants, null);
      expect(s.isTenantSelected(3)).toBe(true);
      expect(s.isTenantSelected(2)).toBe(false);
      expect(s.selectedTenantObjects).toEqual([tenants[0], tenants[2]]);
    });

    it('applies the default tenant to a new course without a selection only', () => {
      expect(CourseState.create().withAllTenants([], 4).data.selectedTenantIds).toEqual([4]);
      expect(CourseState.create().withTenantToggle(1, true).withAllTenants([], 4).data.selectedTenantIds).toEqual([1]);
      expect(loaded(course({tenantIds: []})).withAllTenants([], 4).data.selectedTenantIds).toEqual([]);
      expect(CourseState.create().withAllTenants([], null).data.selectedTenantIds).toEqual([]);
    });
  });

  describe('request bodies', () => {
    it('toCourse maps the editable fields and tenants', () => {
      const s = loaded().withDisplayName('New name').withTenantToggle(3, true).withQueryId(5);
      expect(s.toCourse()).toEqual({
        id: 5,
        displayName: 'New name',
        description: 'desc',
        category: 'Skating',
        isContactSafe: true,
        isActive: true,
        tenantIds: [1, 2, 3],
      });
    });

    it('toCourse has no id for a new course', () => {
      expect(loaded(null).toCourse().id).toBeUndefined();
    });

    it('toCourseParticipant enrolls the session user as active', () => {
      const s = loaded().withQueryId(5);
      expect(s.toCourseParticipant()).toEqual({courseId: 5, userId: 10, isActive: true, status: CourseStatus.ENROLLED});
    });
  });

  it('sets loading', () => {
    expect(loaded().withLoading(true).data.loading).toBe(true);
  });
});
