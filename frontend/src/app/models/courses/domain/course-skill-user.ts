export interface CourseSkillUser {
  id: number;
  userId: number;
  courseSkillId: number;
  selfScore?: number;
  trainerScore?: number;
  trainerFeedback?: string;
}
