import {CoursesState} from './courses.state';
import {CourseStatus} from '../../models/courses/domain/course-status';

describe('CoursesState', () => {
  function course(id: number, name: string, over: any = {}): any {
    return {id, displayName: name, categoryName: 'Skating', isContactSafe: false, isActive: true, ...over};
  }

  const participant = (courseId: number, status: CourseStatus): any => ({courseId, status});
  const skill = (id: number, courseId: number, isActive = true): any => ({id, courseId, isActive});
  const skillUser = (courseSkillId: number, trainerScore?: number): any => ({courseSkillId, trainerScore});

  function loaded(courses: any[], participants: any[] = [], skills: any[] = [], skillUsers: any[] = [], contactSafe = false): CoursesState {
    return CoursesState.create().refresh(courses, participants, skills, skillUsers, contactSafe);
  }

  const names = (s: CoursesState) => s.data.filteredCourseInfos.map(i => i.course.displayName);

  describe('ordering and groups', () => {
    it('sorts by category then name', () => {
      const s = loaded([course(1, 'B', {categoryName: 'Skating'}), course(2, 'A', {categoryName: 'Theory'}), course(3, 'A', {categoryName: 'Skating'})]);
      expect(s.data.courseInfos.map(i => i.course.id)).toEqual([3, 1, 2]);
    });

    it('sets the group only on the first course of each category', () => {
      const s = loaded([course(1, 'B', {categoryName: 'Skating'}), course(2, 'A', {categoryName: 'Theory'}), course(3, 'A', {categoryName: 'Skating'})]);
      expect(s.data.courseInfos.map(i => i.group)).toEqual(['Skating', '', 'Theory']);
    });
  });

  describe('progress', () => {
    it('counts only active skills of the course and the ones the user passed', () => {
      const s = loaded(
        [course(1, 'A'), course(2, 'B')],
        [],
        [skill(10, 1), skill(11, 1), skill(12, 1, false), skill(20, 2)],
        [skillUser(10, 60), skillUser(11, 59), skillUser(12, 100), skillUser(20, 100), skillUser(10, undefined)],
      );
      const a = s.data.courseInfos.find(i => i.course.id === 1)!.progress;
      expect(a.skillsTotal).toBe(2);
      // 10 passed at 60 (boundary), 11 failed at 59, inactive 12 ignored, the undefined score does not count
      expect(a.skillsPassed).toBe(1);
      const b = s.data.courseInfos.find(i => i.course.id === 2)!.progress;
      expect(b.skillsTotal).toBe(1);
      expect(b.skillsPassed).toBe(1);
    });

    it('has zero skills for a course without skills', () => {
      const p = loaded([course(1, 'A')]).data.courseInfos[0].progress;
      expect(p.skillsTotal).toBe(0);
      expect(p.skillsPassed).toBe(0);
    });

    it('shows enrolled and passed status of the participant', () => {
      const s = loaded([course(1, 'A'), course(2, 'B'), course(3, 'C')], [participant(1, CourseStatus.ENROLLED), participant(2, CourseStatus.PASSED)]);
      const byId = (id: number) => s.data.courseInfos.find(i => i.course.id === id)!.progress;
      expect(byId(1)).toMatchObject({isEnrolled: true, isPassed: false, canEnroll: false});
      expect(byId(2)).toMatchObject({isEnrolled: false, isPassed: true, canEnroll: false});
      expect(byId(3)).toMatchObject({isEnrolled: false, isPassed: false, canEnroll: true});
    });

    it('can enroll only into courses with the same contact-safe flag as the user', () => {
      const courses = [course(1, 'A', {isContactSafe: true}), course(2, 'B', {isContactSafe: false})];
      const safe = loaded(courses, [], [], [], true).data.courseInfos;
      expect(safe.map(i => i.progress.canEnroll)).toEqual([true, false]);
      const notSafe = loaded(courses, [], [], [], false).data.courseInfos;
      expect(notSafe.map(i => i.progress.canEnroll)).toEqual([false, true]);
    });

    it('reports whether the course is active', () => {
      const s = loaded([course(1, 'A', {isActive: false})]).withShowInactiveCourses(true);
      expect(s.data.courseInfos[0].progress.isCourseActive).toBe(false);
      expect(loaded([course(2, 'B')]).data.courseInfos[0].progress.isCourseActive).toBe(true);
    });
  });

  describe('filtering', () => {
    const courses = () => [course(1, 'Alpha'), course(2, 'Beta', {isActive: false}), course(3, 'Gamma beta')];

    it('hides inactive courses by default', () => {
      expect(names(loaded(courses()))).toEqual(['Alpha', 'Gamma beta']);
    });

    it('shows inactive courses on request and hides them again', () => {
      const s = loaded(courses()).withShowInactiveCourses(true);
      expect(names(s)).toEqual(['Alpha', 'Beta', 'Gamma beta']);
      expect(names(s.withShowInactiveCourses(false))).toEqual(['Alpha', 'Gamma beta']);
    });

    it('searches the course name case-insensitively', () => {
      expect(names(loaded(courses()).withSearch('BETA'))).toEqual(['Gamma beta']);
      expect(names(loaded(courses()).withShowInactiveCourses(true).withSearch('beta'))).toEqual(['Beta', 'Gamma beta']);
    });

    it('lists everything again when the search is cleared', () => {
      expect(names(loaded(courses()).withSearch('beta').withSearch(undefined))).toEqual(['Alpha', 'Gamma beta']);
    });

    it('lists the inactive courses', () => {
      expect(loaded(courses()).inactiveCourses.map(c => c.id)).toEqual([2]);
    });

    it('keeps the search when refreshed again', () => {
      const s = loaded(courses()).withSearch('alpha').refresh(courses(), [], [], [], false);
      expect(names(s)).toEqual(['Alpha']);
    });
  });

  describe('title suffix and flags', () => {
    it('counts active courses in the title suffix', () => {
      expect(loaded([course(1, 'A'), course(2, 'B', {isActive: false})]).data.coursesTitleSuffix).toBe(' (1)');
      expect(loaded([]).data.coursesTitleSuffix).toBe(' (0)');
    });

    it('sets loading and canWrite', () => {
      expect(CoursesState.create().data.loading).toBe(true);
      expect(loaded([]).data.loading).toBe(false);
      expect(loaded([]).withLoading(true).data.loading).toBe(true);
      expect(loaded([]).withCanWrite(true).data.canWrite).toBe(true);
    });
  });
});
