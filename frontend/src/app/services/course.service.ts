import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SessionService } from './session.service';
import { AbstractService } from './abstract-service';
import { Course } from '../models/courses/domain/course';

@Injectable({
  providedIn: 'root',
})
export class CourseService extends AbstractService<Course, Course> {
  constructor() {
    const http = inject(HttpClient);
    const sessionService = inject(SessionService);

    super(
      http,
      sessionService,
      '/courses/courses',
      (c) => c,
      (c) => c,
    );
  }
}
