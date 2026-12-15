import {SkillCategory} from "./skill-category";
import {CourseSkill} from "./course-skill";
import {CourseSkillDto} from "../dto/course-skill-dto";
import {CourseSkillUser} from "./course-skill-user";
import {CourseSkillUserDto} from "../dto/course-skill-user-dto";

export class SkillMapper {

  public static fromCourseSkillDto(dto: CourseSkillDto): CourseSkill {
    return {
      ...dto,
      category: dto.category ? new SkillCategory(dto.category, dto.categoryName) : SkillCategory.NONE,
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
    const dto: Partial<CourseSkillUserDto> = {...courseSkillUser};
    if ('trainerScore' in courseSkillUser && courseSkillUser.trainerScore === undefined) {
      // JSON drops undefined, so a cleared score would never reach the server. null clears it.
      (dto as {trainerScore?: number | null}).trainerScore = null;
    }
    return dto;
  }
}
