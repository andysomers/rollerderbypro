export interface CourseParticipantDto {
  id: number;
  courseId: number;
  userId: number;
  status: string;
  isActive: boolean;
}
