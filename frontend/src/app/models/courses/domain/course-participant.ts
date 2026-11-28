import {CourseStatus} from "./course-status";

export interface CourseParticipant {
  id: number;
  courseId: number;
  userId: number;
  status: CourseStatus;
  isActive: boolean;
}
