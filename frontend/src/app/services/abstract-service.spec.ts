import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {AbstractService} from './abstract-service';
import {SessionService} from './session.service';

interface Thing {id: number; label: string; upper: boolean}
interface ThingDto {id: number; label: string}

class ThingService extends AbstractService<Thing, ThingDto> {
  constructor(http: HttpClient, sessionService: SessionService) {
    super(http, sessionService, '/things',
      e => ({...e, label: e.label?.toLowerCase()}),
      dto => ({id: dto.id, label: dto.label, upper: dto.label === dto.label.toUpperCase()}));
  }
}

describe('AbstractService', () => {
  let service: ThingService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [HttpClientTestingModule]});
    service = new ThingService(TestBed.inject(HttpClient), {} as SessionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('all() GETs the collection URL with a trailing slash and maps every DTO', () => {
    let result: Thing[] | undefined;
    service.all().subscribe(r => (result = r));

    const req = httpMock.expectOne('/api/things/');
    expect(req.request.method).toBe('GET');
    req.flush([{id: 1, label: 'A'}, {id: 2, label: 'b'}]);

    expect(result).toEqual([
      {id: 1, label: 'A', upper: true},
      {id: 2, label: 'b', upper: false},
    ]);
  });

  it('all() returns an empty list for an empty response', () => {
    let result: Thing[] | undefined;
    service.all().subscribe(r => (result = r));
    httpMock.expectOne('/api/things/').flush([]);
    expect(result).toEqual([]);
  });

  it('oneById() GETs ?id= and maps the DTO', () => {
    let result: Thing | undefined;
    service.oneById(5).subscribe(r => (result = r));

    const req = httpMock.expectOne('/api/things/?id=5');
    expect(req.request.method).toBe('GET');
    req.flush({id: 5, label: 'X'});

    expect(result).toEqual({id: 5, label: 'X', upper: true});
  });

  it('create() POSTs the serialized object and maps the response', () => {
    let result: Thing | undefined;
    service.create({label: 'NEW'}).subscribe(r => (result = r));

    const req = httpMock.expectOne('/api/things/');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({label: 'new'});
    req.flush({id: 9, label: 'new'});

    expect(result).toEqual({id: 9, label: 'new', upper: false});
  });

  it('update() PUTs to ?id= with the serialized object', () => {
    let result: Thing | undefined;
    service.update(4, {id: 4, label: 'ABC'}).subscribe(r => (result = r));

    const req = httpMock.expectOne('/api/things/?id=4');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({id: 4, label: 'abc'});
    req.flush({id: 4, label: 'abc'});

    expect(result?.id).toBe(4);
  });

  it('delete() sends DELETE to ?id=', () => {
    let done = false;
    service.delete(3).subscribe(() => (done = true));

    const req = httpMock.expectOne('/api/things/?id=3');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);

    expect(done).toBe(true);
  });

  it('getActions() asks the actions URL with the id when given', () => {
    service.getActions(8).subscribe();
    const req = httpMock.expectOne('/api/things/actions/?id=8');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('getActions() has no query without an id, but id 0 is still sent', () => {
    service.getActions().subscribe();
    httpMock.expectOne('/api/things/actions/').flush([]);

    service.getActions(0).subscribe();
    httpMock.expectOne('/api/things/actions/?id=0').flush([]);
  });

  it('passes HTTP errors on to the subscriber', () => {
    let error: HttpErrorResponse | undefined;
    service.oneById(1).subscribe({error: e => (error = e)});
    httpMock.expectOne('/api/things/?id=1').flush('no', {status: 403, statusText: 'Forbidden'});
    expect(error?.status).toBe(403);
  });
});
