import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {HttpErrorResponse} from '@angular/common/http';
import {GameService} from './game.service';
import {SessionService} from './session.service';

describe('GameService', () => {
  let service: GameService;
  let httpMock: HttpTestingController;

  const dto = {
    id: 3, startDate: '2024-05-04 18:30:00', location: 'Hall', teamId1: 1, teamColor1: 'red',
    teamId2: 2, teamColor2: 'blue', isLive: true, isFinished: false, liveStreamUrl: '', tenantIds: [1],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{provide: SessionService, useValue: {}}],
    });
    service = TestBed.inject(GameService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('oneByLiveIsTrue', () => {
    it('GETs /stats/games/live/ and maps the start date to a UTC Date', () => {
      let game: any;
      service.oneByLiveIsTrue().subscribe(g => (game = g));

      const req = httpMock.expectOne('/api/stats/games/live/');
      expect(req.request.method).toBe('GET');
      req.flush(dto);

      expect(game.id).toBe(3);
      expect(game.startDate).toEqual(new Date(Date.UTC(2024, 4, 4, 18, 30, 0)));
    });

    it('emits undefined when there is no live game (404)', () => {
      let called = false;
      let game: any = 'unset';
      service.oneByLiveIsTrue().subscribe(g => { called = true; game = g; });

      httpMock.expectOne('/api/stats/games/live/')
        .flush('none', {status: 404, statusText: 'Not Found'});

      expect(called).toBe(true);
      expect(game).toBeUndefined();
    });

    it.each([401, 403, 500])('rethrows a %i', status => {
      let error: HttpErrorResponse | undefined;
      service.oneByLiveIsTrue().subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/games/live/').flush('x', {status, statusText: 'Err'});

      expect(error?.status).toBe(status);
    });
  });

  it('create() sends the start date as an ISO string', () => {
    service.create({location: 'Hall', startDate: new Date(Date.UTC(2024, 4, 4, 18, 30, 0))}).subscribe();

    const req = httpMock.expectOne('/api/stats/games/');
    expect(req.request.method).toBe('POST');
    expect(req.request.body.startDate).toBe('2024-05-04T18:30:00.000Z');
    expect(req.request.body.location).toBe('Hall');
    req.flush(dto);
  });
});
