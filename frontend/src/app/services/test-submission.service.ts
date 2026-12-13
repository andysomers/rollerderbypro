import { Injectable, inject } from '@angular/core';
import { AbstractService } from './abstract-service';
import { HttpClient } from '@angular/common/http';
import { SessionService } from './session.service';
import { TestSubmission } from '../models/learning/domain/test-submission';
import { Observable } from 'rxjs';
import { TestSubmissionDto } from '../models/learning/dto/test-submission-dto';
import { TestMapper } from '../models/learning/domain/test-mapper';

@Injectable({
  providedIn: 'root',
})
export class TestSubmissionService extends AbstractService<
  TestSubmission,
  TestSubmissionDto
> {
  constructor() {
    const http = inject(HttpClient);
    const sessionService = inject(SessionService);

    super(
      http,
      sessionService,
      '/learning/test-submissions',
      TestMapper.toSubmissionDto,
      TestMapper.fromSubmissionDto,
    );
  }

  allByTestId(testId: number): Observable<TestSubmission[]> {
    return this.http
      .get<TestSubmissionDto[]>(`${this.url.path}?testId=${testId}`)
      .pipe(this.mapDtos());
  }

  oneByTestIdAndUserId(
    testId: number,
    userId: number,
  ): Observable<TestSubmission> {
    return this.http
      .get<TestSubmissionDto>(
        `${this.url.path}?testId=${testId}&userId=${userId}`,
      )
      .pipe(this.mapDto());
  }
}
