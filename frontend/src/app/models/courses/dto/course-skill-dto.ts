export interface CourseSkillDto {
  id: number;
  courseId: number;
  displayName: string;
  description: string;
  category: string | null;
  categoryName: string;
  subCategory: string;
  isActive: boolean;
}
