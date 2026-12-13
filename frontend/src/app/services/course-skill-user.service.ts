import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SessionService } from './session.service';
import { AbstractService } from './abstract-service';
import { CourseSkillUser } from '../models/courses/domain/course-skill-user';
import { CourseSkillUserDto } from '../models/courses/dto/course-skill-user-dto';
import { SkillMapper } from '../models/courses/domain/skill-mapper';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class CourseSkillUserService extends AbstractService<
  CourseSkillUser,
  CourseSkillUserDto
> {
  constructor() {
    const http = inject(HttpClient);
    const sessionService = inject(SessionService);

    super(
      http,
      sessionService,
      '/courses/skill-users',
      SkillMapper.toCourseSkillUserDto,
      SkillMapper.fromCourseSkillUserDto,
    );
  }

  allByUserId(userId: number): Observable<CourseSkillUser[]> {
    return this.http
      .get<CourseSkillUserDto[]>(`${this.url.path}?userId=${userId}`)
      .pipe(this.mapDtos());
  }

  allByCourseSkillId(courseSkillId: number): Observable<CourseSkillUser[]> {
    return this.http
      .get<
        CourseSkillUserDto[]
      >(`${this.url.path}?courseSkillId=${courseSkillId}`)
      .pipe(this.mapDtos());
  }
}
