import {Course} from "../../models/courses/domain/course";
import {SearchTools} from "../../tools/search.tools";
import {CourseSkill} from "../../models/courses/domain/course-skill";
import {CourseSkillUser} from "../../models/courses/domain/course-skill-user";
import {CourseParticipant} from "../../models/courses/domain/course-participant";
import {CourseTools} from "../../tools/course.tools";

export interface CourseSkillInfo {
  course: Course;
  courseSkill: CourseSkill;
  isPassed: boolean;
  displayName: string;
  subCategory?: string;
}

export interface CourseSkillSectionInfo {
  infos: CourseSkillInfo[];
  category?: string;
}

export interface CourseSkillsData {
  courseId?: number;
  course?: Course;
  courseSkills: CourseSkill[];
  courseSkillUsers: CourseSkillUser[];
  infos: CourseSkillInfo[];
  filteredInfos: CourseSkillInfo[];
  inactiveInfos: CourseSkillInfo[];
  sectionInfos: CourseSkillSectionInfo[];
  noInfosFound: boolean;
  search?: string;
  showInactive: boolean;
  canWrite: boolean;
  loading: boolean;
  courseParticipantsTitleSuffix: string;
  courseSkillsTitleSuffix: string;
}

export class CourseSkillsState {
  readonly data: CourseSkillsData;

  constructor(data: CourseSkillsData) {
    this.data = data;
  }

  public static create(): CourseSkillsState {
    return new CourseSkillsState({
      courseSkills: [],
      courseSkillUsers: [],
      infos: [],
      filteredInfos: [],
      inactiveInfos: [],
      sectionInfos: [],
      noInfosFound: false,
      showInactive: false,
      canWrite: false,
      loading: true,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix([]),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix([]),
    });
  }

  public refresh(course: Course, courseSkills: CourseSkill[], participants: CourseParticipant[], courseSkillUsers: CourseSkillUser[]): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      course: course,
      courseSkills: courseSkills,
      courseSkillUsers: courseSkillUsers,
      loading: false,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix(participants),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix(courseSkills),
    }).updateInfos().filterInfos().updateSectionInfos();
  }

  public withQueryId(courseId?: number): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      courseId: courseId,
    });
  }

  public withLoading(loading: boolean): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      search: value,
    }).filterInfos().updateSectionInfos();
  }

  public withCanWrite(canWrite: boolean): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      canWrite: canWrite,
    });
  }

  public withShowInactive(show: boolean): CourseSkillsState {
    return new CourseSkillsState({
      ...this.data,
      showInactive: show,
    }).filterInfos().updateSectionInfos();
  }

  private updateInfos(): CourseSkillsState {
    const sortedCourseSkills = [...this.data.courseSkills].sort((a, b) => a.displayName.localeCompare(b.displayName));
    const courseSkillInfos: CourseSkillInfo[] = sortedCourseSkills.map(courseSkill => {
      const courseSkillUser = this.data.courseSkillUsers.find(csu => csu.courseSkillId === courseSkill.id);
      return {
        course: this.data.course!,
        courseSkill: courseSkill,
        displayName: courseSkill.displayName,
        subCategory: courseSkill.subCategory,
        isPassed: CourseTools.isPassed(courseSkillUser),
      };
    });

    return new CourseSkillsState({
      ...this.data,
      infos: courseSkillInfos
    });
  }

  private updateSectionInfos(): CourseSkillsState {
    const skillSectionInfos = this.data.filteredInfos.reduce((acc: CourseSkillSectionInfo[], info: CourseSkillInfo) => {
      const section = acc.find(section => section.category === info.courseSkill.category.displayName);

      if (section) {
        section.infos.push(info);
      } else {
        acc.push({
          category: info.courseSkill.category.displayName,
          infos: [info]
        });
      }
      return acc;
    }, []);

    const cleanedSectionInfos = skillSectionInfos.map(section => {
      const sortedSkillInfos = section.infos.sort((a, b) => (a.subCategory + a.courseSkill.displayName).localeCompare(b.subCategory + b.courseSkill.displayName));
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
        infos: cleanedSkillInfos,
      }
    });

    return new CourseSkillsState({
      ...this.data,
      sectionInfos: cleanedSectionInfos,
    });
  }

  private filterInfos(): CourseSkillsState {
    const textF = (info: CourseSkillInfo) => '' + info.displayName;
    const allInfos = this.data.infos;
    const visibleInfos = allInfos.filter(courseSkillInfo => this.data.search || this.data.showInactive || courseSkillInfo.courseSkill.isActive);
    const filteredInfos = SearchTools.filter(visibleInfos, textF, this.data.search);
    const inactiveInfos = allInfos.filter(info => !info.courseSkill.isActive);
    return new CourseSkillsState({
      ...this.data,
      filteredInfos: filteredInfos,
      noInfosFound: this.data.search ? filteredInfos.length === 0 : visibleInfos.length === 0 && inactiveInfos.length === 0,
      inactiveInfos: this.data.search || this.data.showInactive ? [] : inactiveInfos,
    });
  }
}
