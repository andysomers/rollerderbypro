import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {CourseSkillUserService} from './course-skill-user.service';
import {SessionService} from './session.service';
import {CourseSkillState} from '../components/course-skill/course-skill.state';
import {Action} from '../models/action';

describe('CourseSkillUserService', () => {
  let service: CourseSkillUserService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{provide: SessionService, useValue: {}}],
    });
    service = TestBed.inject(CourseSkillUserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function stateWithScore(trainerScore: number): CourseSkillState {
    return CourseSkillState.create().withQueryIds(1, 3).refresh(
      {id: 1} as any,
      {id: 3, courseId: 1, displayName: 'Hockey stop', isActive: true} as any,
      [{id: 700, userId: 7, courseSkillId: 3, trainerScore}] as any,
      [], [], [Action.EDIT],
    );
  }

  it('sends the pass when the star is toggled on', () => {
    const toggled = stateWithScore(40).toCourseSkillUser(7);
    service.update(toggled.id!, toggled).subscribe();

    const req = httpMock.expectOne('/api/courses/skill-users/?id=700');
    expect(req.request.body.trainerScore).toBe(100);
    req.flush({id: 700, userId: 7, courseSkillId: 3, trainerScore: 100});
  });

  it('sends a null score when the star is toggled off, so the server clears the pass', () => {
    const toggled = stateWithScore(100).toCourseSkillUser(7);
    service.update(toggled.id!, toggled).subscribe();

    const req = httpMock.expectOne('/api/courses/skill-users/?id=700');
    expect(req.request.body.trainerScore).toBeNull();
    req.flush({id: 700, userId: 7, courseSkillId: 3, trainerScore: null});
  });
});
