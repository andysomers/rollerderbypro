import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SessionService } from './session.service';
import { AbstractService } from './abstract-service';
import { CourseSkill } from '../models/courses/domain/course-skill';
import { CourseSkillDto } from '../models/courses/dto/course-skill-dto';
import { SkillMapper } from '../models/courses/domain/skill-mapper';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class CourseSkillService extends AbstractService<
  CourseSkill,
  CourseSkillDto
> {
  constructor() {
    const http = inject(HttpClient);
    const sessionService = inject(SessionService);

    super(
      http,
      sessionService,
      '/courses/course-skills',
      SkillMapper.toCourseSkillDto,
      SkillMapper.fromCourseSkillDto,
    );
  }

  allByCourseId(courseId: number): Observable<CourseSkill[]> {
    return this.http
      .get<CourseSkillDto[]>(`${this.url.path}?courseId=${courseId}`)
      .pipe(this.mapDtos());
  }
}
