import {Course} from "../../models/courses/domain/course";
import {SearchTools} from "../../tools/search.tools";
import {CourseParticipant} from "../../models/courses/domain/course-participant";
import {User} from "../../models/user";
import {CourseStatus} from "../../models/courses/domain/course-status";
import {CourseTools} from "../../tools/course.tools";
import {CourseSkill} from "../../models/courses/domain/course-skill";

export interface CourseParticipantInfo {
  course: Course;
  participant: CourseParticipant;
  user: User;
  displayName: string;
  isEnrolled: boolean;
  isPassed: boolean;
  showBadges: boolean;
}

export interface CourseParticipantsData {
  courseId?: number;
  course?: Course;
  participants: CourseParticipant[];
  users: User[];
  infos: CourseParticipantInfo[];
  filteredInfos: CourseParticipantInfo[];
  noInfosFound: boolean;
  inactiveInfos: CourseParticipantInfo[];
  search?: string;
  showInactive: boolean;
  canWrite: boolean;
  loading: boolean;
  courseParticipantsTitleSuffix: string;
  courseSkillsTitleSuffix: string;
}

export class CourseParticipantsState {
  readonly data: CourseParticipantsData;

  constructor(data: CourseParticipantsData) {
    this.data = data;
  }

  public static create(): CourseParticipantsState {
    return new CourseParticipantsState({
      participants: [],
      users: [],
      infos: [],
      filteredInfos: [],
      showInactive: false,
      noInfosFound: false,
      inactiveInfos: [],
      canWrite: false,
      loading: true,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix([]),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix([]),
    });
  }

  public refresh(course: Course, courseSkills: CourseSkill[], participants: CourseParticipant[], users: User[]): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      course: course,
      participants: participants,
      users: users,
      loading: false,
      courseParticipantsTitleSuffix: CourseTools.courseParticipantsTitleSuffix(participants),
      courseSkillsTitleSuffix: CourseTools.courseSkillsTitleSuffix(courseSkills),
    }).updateInfos().filterInfos();
  }

  public withQueryId(courseId?: number): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      courseId: courseId,
    });
  }

  public withLoading(loading: boolean): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      search: value,
    }).filterInfos();
  }

  public withCanWrite(canWrite: boolean): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      canWrite: canWrite,
    });
  }

  public withShowInactive(show: boolean): CourseParticipantsState {
    return new CourseParticipantsState({
      ...this.data,
      showInactive: show,
    }).filterInfos();
  }

  private updateInfos(): CourseParticipantsState {
    const participantInfos: CourseParticipantInfo[] = [];
    const sortedUsers = [...this.data.users].sort((a, b) => (a.displayName + a.username).localeCompare(b.displayName + b.username));
    for (const user of sortedUsers) {
      const participant = this.data.participants.find(participant => participant.userId === user.id);
      if (!participant) {
        continue;
      }

      participantInfos.push({
        course: this.data.course!,
        participant: participant,
        user: user,
        displayName: user.displayName,
        isEnrolled: participant.status === CourseStatus.ENROLLED,
        isPassed: participant.status === CourseStatus.PASSED,
        showBadges: this.data.canWrite,
      });
    }

    return new CourseParticipantsState({
      ...this.data,
      infos: participantInfos
    });
  }

  private filterInfos(): CourseParticipantsState {
    const textF = (info: CourseParticipantInfo) => '' + info.displayName;
    const allInfos = this.data.infos;
    const visibleInfos = allInfos.filter(courseSkillInfo => this.data.search || this.data.showInactive || courseSkillInfo.participant.isActive);
    const filteredInfos = SearchTools.filter(visibleInfos, textF, this.data.search);
    const inactiveInfos = allInfos.filter(info => !info.participant.isActive);
    return new CourseParticipantsState({
      ...this.data,
      filteredInfos: filteredInfos,
      noInfosFound: this.data.search ? filteredInfos.length === 0 : visibleInfos.length === 0 && inactiveInfos.length === 0,
      inactiveInfos: this.data.search || this.data.showInactive ? [] : inactiveInfos,
    });
  }
}
