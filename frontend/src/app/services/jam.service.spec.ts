import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {JamService} from './jam.service';
import {JamDelta} from '../tools/jam-merge';

describe('JamService.getJamDelta', () => {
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

  it('requests gameId and a URL-encoded updatedAfter cursor', () => {
    const updatedAfter = '2024-01-01T10:05:00.123456Z';
    service.getJamDelta(71, updatedAfter).subscribe();

    const req = httpMock.expectOne(
      `/api/stats/jams/?gameId=71&updatedAfter=${encodeURIComponent(updatedAfter)}`
    );
    expect(req.request.method).toBe('GET');
    // The '+' / ':' in timestamps must be percent-encoded, never sent raw.
    expect(req.request.urlWithParams).toContain('updatedAfter=2024-01-01T10%3A05%3A00.123456Z');
    req.flush({jams: [], allIds: []});
  });

  it('returns the {jams, allIds} envelope from the server', () => {
    const envelope: JamDelta = {
      jams: [{id: 9, gameId: 71, period: 1, jamNumber: 3, team1Score: 4}],
      allIds: [7, 8, 9],
    };
    let received: JamDelta | undefined;
    service.getJamDelta(71, '2024-01-01T10:00:00Z').subscribe(r => (received = r));

    httpMock.expectOne(req => req.url.startsWith('/api/stats/jams/')).flush(envelope);

    expect(received).toEqual(envelope);
    expect(received!.allIds).toEqual([7, 8, 9]);
  });
});
