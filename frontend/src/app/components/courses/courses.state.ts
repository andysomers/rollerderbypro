import {Course} from "../../models/courses/domain/course";
import {SearchTools} from "../../tools/search.tools";
import {CourseParticipant} from "../../models/courses/domain/course-participant";
import {CourseStatus} from "../../models/courses/domain/course-status";
import {CourseTools} from "../../tools/course.tools";
import {CourseSkill} from "../../models/courses/domain/course-skill";
import {CourseSkillUser} from "../../models/courses/domain/course-skill-user";
import {CourseProgress} from "../../models/courses/domain/course-progress";

export interface CourseInfo {
  course: Course;
  group?: string;
  progress: CourseProgress;
}

export interface CoursesData {
  courses: Course[];
  courseParticipants: CourseParticipant[];
  courseSkills: CourseSkill[];
  courseSkillUsers: CourseSkillUser[];
  isUserContactSafe: boolean;
  courseInfos: CourseInfo[];
  filteredCourseInfos: CourseInfo[];
  search?: string;
  canWrite: boolean;
  showInactiveCourses: boolean;
  loading: boolean;
  coursesTitleSuffix: string;
}

export class CoursesState {
  readonly data: CoursesData;

  constructor(data: CoursesData) {
    this.data = data;
  }

  public static create(): CoursesState {
    return new CoursesState({
      courses: [],
      courseParticipants: [],
      courseSkills: [],
      courseSkillUsers: [],
      isUserContactSafe: false,
      courseInfos: [],
      filteredCourseInfos: [],
      canWrite: false,
      showInactiveCourses: false,
      loading: true,
      coursesTitleSuffix: CourseTools.coursesTitleSuffix([]),
    });
  }

  public get inactiveCourses(): Course[] {
    return this.data.courses.filter(s => !s.isActive);
  }

  public refresh(courses: Course[], courseParticipants: CourseParticipant[], courseSkills: CourseSkill[], courseSkillUsers: CourseSkillUser[], isUserContactSafe: boolean): CoursesState {
    return new CoursesState({
      ...this.data,
      courses: courses,
      courseParticipants: courseParticipants,
      courseSkills: courseSkills,
      courseSkillUsers: courseSkillUsers,
      isUserContactSafe: isUserContactSafe,
      loading: false,
      coursesTitleSuffix: CourseTools.coursesTitleSuffix(courses),
    }).updateCourseInfos().filterCourses();
  }

  public withLoading(loading: boolean): CoursesState {
    return new CoursesState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined): CoursesState {
    return new CoursesState({
      ...this.data,
      search: value,
    }).filterCourses();
  }

  public withCanWrite(canWrite: boolean): CoursesState {
    return new CoursesState({
      ...this.data,
      canWrite: canWrite,
    });
  }

  public withShowInactiveCourses(show: boolean): CoursesState {
    return new CoursesState({
      ...this.data,
      showInactiveCourses: show,
    }).filterCourses();
  }

  private updateCourseInfos(): CoursesState {
    const courseInfos: CourseInfo[] = [];
    let prevGroup = undefined;
    const sortedCourses = [...this.data.courses].sort((a, b) => (a.categoryName + a.displayName).localeCompare(b.categoryName + b.displayName));
    const allActiveCourseSkills = this.data.courseSkills.filter(cs => cs.isActive);
    for (const course of sortedCourses) {
      // Course status
      const courseParticipant = this.data.courseParticipants.find(cp => cp.courseId === course.id);
      const isEnrolled = !!courseParticipant && courseParticipant.status === CourseStatus.ENROLLED;
      const isPassed = !!courseParticipant && courseParticipant.status === CourseStatus.PASSED;

      // Group
      const candidateGroup = course.categoryName;
      const curGroup = prevGroup !== candidateGroup ? candidateGroup : '';
      prevGroup = candidateGroup;

      // Create info
      const activeCourseSkills = allActiveCourseSkills.filter(cs => cs.courseId === course.id);
      const passedCourseSkills = this.data.courseSkillUsers.filter(csu => activeCourseSkills.find(cs => cs.id === csu.courseSkillId) && CourseTools.isPassed(csu));
      courseInfos.push({
        course: course,
        group: curGroup,
        progress: {
          canEnroll: (this.data.isUserContactSafe === course.isContactSafe) && !isEnrolled && !isPassed,
          isEnrolled: isEnrolled,
          isPassed: isPassed,
          isCourseActive: course.isActive,
          skillsTotal: activeCourseSkills.length,
          skillsPassed: passedCourseSkills.length,
        }
      });
    }

    return new CoursesState({
      ...this.data,
      courseInfos: courseInfos
    });
  }

  private filterCourses(): CoursesState {
    const textF = (gameInfo: CourseInfo) => '' + gameInfo.course?.displayName;
    const courseInfos = this.data.courseInfos.filter(courseInfo => this.data.showInactiveCourses || courseInfo.course.isActive);
    return new CoursesState({
      ...this.data,
      filteredCourseInfos: SearchTools.filter(courseInfos, textF, this.data.search),
    });
  }
}
