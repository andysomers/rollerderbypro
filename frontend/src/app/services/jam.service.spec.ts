import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {HttpErrorResponse} from '@angular/common/http';
import {JamService} from './jam.service';

describe('JamService', () => {
  let service: JamService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [JamService],
    });
    service = TestBed.inject(JamService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('getJamByGameId', () => {
    it('GETs the jams of that game and returns them', () => {
      const jams: any[] = [{id: 1, gameId: 71, period: 1, jamNumber: 1}];
      let received: any;
      service.getJamByGameId(71).subscribe(r => (received = r));

      const req = httpMock.expectOne('/api/stats/jams/?gameId=71');
      expect(req.request.method).toBe('GET');
      req.flush(jams);

      expect(received).toEqual(jams);
    });

    it('passes an HTTP error on to the subscriber', () => {
      let error: HttpErrorResponse | undefined;
      service.getJamByGameId(71).subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/jams/?gameId=71')
        .flush('nope', {status: 403, statusText: 'Forbidden'});

      expect(error?.status).toBe(403);
    });
  });

  describe('getJamDelta', () => {
    it('requests gameId and a URL-encoded updatedAfter cursor', () => {
      const updatedAfter = '2024-01-01T10:05:00.123456Z';
      service.getJamDelta(71, updatedAfter).subscribe();

      const req = httpMock.expectOne(
        `/api/stats/jams/?gameId=71&updatedAfter=${encodeURIComponent(updatedAfter)}`
      );
      expect(req.request.method).toBe('GET');
      // The ':' in timestamps must be percent-encoded, never sent raw.
      expect(req.request.urlWithParams).toContain('updatedAfter=2024-01-01T10%3A05%3A00.123456Z');
      req.flush({jams: [], allIds: []});
    });

    it('encodes a "+" timezone offset as %2B so the server does not read it as a space', () => {
      service.getJamDelta(71, '2024-01-01T10:05:00+01:00').subscribe();

      const req = httpMock.expectOne(r => r.url.startsWith('/api/stats/jams/'));
      expect(req.request.urlWithParams)
        .toBe('/api/stats/jams/?gameId=71&updatedAfter=2024-01-01T10%3A05%3A00%2B01%3A00');
      req.flush({jams: [], allIds: []});
    });

    it('passes an HTTP error on to the subscriber', () => {
      let error: HttpErrorResponse | undefined;
      service.getJamDelta(71, '2024-01-01T10:00:00Z').subscribe({error: e => (error = e)});

      httpMock.expectOne(r => r.url.startsWith('/api/stats/jams/'))
        .flush('boom', {status: 500, statusText: 'Server Error'});

      expect(error?.status).toBe(500);
    });
  });

  describe('createOrUpdateJam', () => {
    it('POSTs the jam as the body to the jams collection and returns the saved jam', () => {
      const jam: any = {gameId: 71, period: 2, jamNumber: 5, team1Score: 4, team2Score: 0};
      let saved: any;
      service.createOrUpdateJam(jam).subscribe(r => (saved = r));

      const req = httpMock.expectOne('/api/stats/jams/');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(jam);
      req.flush({...jam, id: 42});

      expect(saved.id).toBe(42);
    });

    it('passes an HTTP error on to the subscriber', () => {
      let error: HttpErrorResponse | undefined;
      service.createOrUpdateJam({gameId: 71} as any).subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/jams/')
        .flush({detail: 'invalid'}, {status: 400, statusText: 'Bad Request'});

      expect(error?.status).toBe(400);
    });
  });

  describe('deleteJam', () => {
    it('DELETEs by gameId, period and jamNumber', () => {
      let completed = false;
      service.deleteJam(71, 2, 9).subscribe({complete: () => (completed = true)});

      const req = httpMock.expectOne('/api/stats/jams/?gameId=71&period=2&jamNumber=9');
      expect(req.request.method).toBe('DELETE');
      req.flush(null);

      expect(completed).toBe(true);
    });
  });

  describe('getActions', () => {
    it('GETs the actions of one jam when an id is given', () => {
      const actions: any[] = [{id: 1}];
      let received: any;
      service.getActions(5).subscribe(r => (received = r));

      const req = httpMock.expectOne('/api/stats/jams/actions/?id=5');
      expect(req.request.method).toBe('GET');
      req.flush(actions);

      expect(received).toEqual(actions);
    });

    it('sends no query string without an id', () => {
      service.getActions().subscribe();

      const req = httpMock.expectOne('/api/stats/jams/actions/');
      expect(req.request.method).toBe('GET');
      expect(req.request.urlWithParams).toBe('/api/stats/jams/actions/');
      req.flush([]);
    });

    it('treats id 0 as an id, not as missing', () => {
      service.getActions(0).subscribe();

      httpMock.expectOne('/api/stats/jams/actions/?id=0').flush([]);
    });
  });
});
