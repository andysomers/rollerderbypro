import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { StatsBookService } from './statsbook.service';
import { StatsBook } from '../models/statsbook';

describe('StatsBookService', () => {
  let service: StatsBookService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [StatsBookService],
    });
    service = TestBed.inject(StatsBookService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('returns undefined for a game without a StatsBook', () => {
    let received: StatsBook | undefined | null = null;
    service.oneByGameId(71).subscribe((r) => (received = r));
    httpMock
      .expectOne('/api/stats/statsbooks/?gameId=71')
      .flush({}, { status: 404, statusText: 'Not Found' });
    expect(received).toBeUndefined();
  });

  it('passes on other errors', () => {
    let status = 0;
    service
      .oneByGameId(71)
      .subscribe({ error: (error) => (status = error.status) });
    httpMock
      .expectOne('/api/stats/statsbooks/?gameId=71')
      .flush({}, { status: 500, statusText: 'Error' });
    expect(status).toBe(500);
  });

  it('loads the jams in a StatsBook, or undefined without one', () => {
    const received: unknown[] = [];
    service.jamsByGameId(71).subscribe((jams) => received.push(jams));
    httpMock.expectOne('/api/stats/statsbooks/jams/?gameId=71').flush([]);
    service.jamsByGameId(71).subscribe((jams) => received.push(jams));
    httpMock
      .expectOne('/api/stats/statsbooks/jams/?gameId=71')
      .flush({}, { status: 404, statusText: 'Not Found' });
    expect(received).toEqual([[], undefined]);
  });

  it('uploads the file as form data, with the home team only when it is known', () => {
    const file = new File(['x'], 'statsbook.xlsx');
    service.upload(71, file).subscribe();
    service.upload(71, file, 2).subscribe();

    const requests = httpMock.match('/api/stats/statsbooks/?gameId=71');
    expect(requests.map((request) => request.request.method)).toEqual([
      'POST',
      'POST',
    ]);
    const bodies = requests.map((request) => request.request.body as FormData);
    expect((bodies[0].get('file') as File).name).toBe('statsbook.xlsx');
    expect(bodies[0].has('homeTeam')).toBe(false);
    expect(bodies[1].get('homeTeam')).toBe('2');
  });
});
