import {CourseParticipant} from "../models/courses/domain/course-participant";
import {CourseSkill} from "../models/courses/domain/course-skill";
import {Course} from "../models/courses/domain/course";
import {CourseSkillUser} from "../models/courses/domain/course-skill-user";

export class CourseTools {

  public static coursesTitleSuffix(courses: Course[]): string {
    const activeCourses = courses.filter(c => c.isActive);
    return ' (' + activeCourses.length + ')';
  }

  public static courseParticipantsTitleSuffix(participants: CourseParticipant[]): string {
    const activeParticipants = participants.filter(p => p.isActive);
    return ' (' + activeParticipants.length + ')';
  }

  public static courseSkillsTitleSuffix(courseSkills: CourseSkill[]): string {
    const activeSkills = courseSkills.filter(p => p.isActive);
    return ' (' + activeSkills.length + ')';
  }

  public static isPassed(courseSkillUser?: CourseSkillUser): boolean {
    return (courseSkillUser?.trainerScore || 0) >= 60;
  }
}
