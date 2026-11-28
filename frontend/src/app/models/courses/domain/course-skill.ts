import {SkillCategory} from "./skill-category";

export interface CourseSkill {
  id: number;
  courseId: number;
  displayName: string;
  description: string;
  category: SkillCategory;
  subCategory: string;
  isActive: boolean;
}
