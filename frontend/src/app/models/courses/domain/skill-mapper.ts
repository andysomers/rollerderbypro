import {SkillCategory} from "./skill-category";
import {CourseSkill} from "./course-skill";
import {CourseSkillDto} from "../dto/course-skill-dto";
import {CourseSkillUser} from "./course-skill-user";
import {CourseSkillUserDto} from "../dto/course-skill-user-dto";

export class SkillMapper {

  public static fromCourseSkillDto(dto: CourseSkillDto): CourseSkill {
    return {
      ...dto,
      category: SkillCategory.fromCode(dto.category),
    };
  }

  public static toCourseSkillDto(courseSkill: Partial<CourseSkill>): Partial<CourseSkillDto> {
    return {
      ...courseSkill,
      category: courseSkill.category?.code,
    };
  }

  public static fromCourseSkillUserDto(dto: CourseSkillUserDto): CourseSkillUser {
    return {
      ...dto,
    };
  }

  public static toCourseSkillUserDto(courseSkillUser: Partial<CourseSkillUser>): Partial<CourseSkillUserDto> {
    return {
      ...courseSkillUser,
    };
  }
}
