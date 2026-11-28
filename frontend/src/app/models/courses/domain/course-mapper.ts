import {CourseParticipantDto} from "../dto/course-participant-dto";
import {CourseParticipant} from "./course-participant";
import {CourseStatus} from "./course-status";

export class CourseMapper {

  public static fromParticipantDto(courseParticipantDto: CourseParticipantDto): CourseParticipant {
    return {
      ...courseParticipantDto,
      status: CourseStatus.fromCode(courseParticipantDto.status),
    };
  }

  public static toParticipantDto(courseParticipant: Partial<CourseParticipant>): Partial<CourseParticipantDto> {
    return {
      ...courseParticipant,
      status: courseParticipant.status?.code,
    };
  }
}
