import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SessionService } from './session.service';
import { AbstractService } from './abstract-service';
import { CourseParticipant } from '../models/courses/domain/course-participant';
import { CourseParticipantDto } from '../models/courses/dto/course-participant-dto';
import { CourseMapper } from '../models/courses/domain/course-mapper';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class CourseParticipantService extends AbstractService<
  CourseParticipant,
  CourseParticipantDto
> {
  constructor() {
    const http = inject(HttpClient);
    const sessionService = inject(SessionService);

    super(
      http,
      sessionService,
      '/courses/course-participants',
      CourseMapper.toParticipantDto,
      CourseMapper.fromParticipantDto,
    );
  }

  allByCourseId(courseId: number): Observable<CourseParticipant[]> {
    return this.http
      .get<CourseParticipantDto[]>(`${this.url.path}?courseId=${courseId}`)
      .pipe(this.mapDtos());
  }

  allByUserId(userId: number): Observable<CourseParticipant[]> {
    return this.http
      .get<CourseParticipantDto[]>(`${this.url.path}?userId=${userId}`)
      .pipe(this.mapDtos());
  }
}
