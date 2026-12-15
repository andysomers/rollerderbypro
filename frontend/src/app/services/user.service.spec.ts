import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {UserService} from './user.service';
import {SessionService} from './session.service';

describe('UserService', () => {
  let service: UserService;
  let httpMock: HttpTestingController;
  let sessionService: {refresh: ReturnType<typeof vi.fn>};

  beforeEach(() => {
    sessionService = {refresh: vi.fn()};
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{provide: SessionService, useValue: sessionService}],
    });
    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('getCurrentUser GETs /user/current/', () => {
    service.getCurrentUser().subscribe();
    const req = httpMock.expectOne('/api/user/current/');
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  describe('postCurrentUser', () => {
    const payload: any = {displayName: 'New name'};

    it('POSTs the payload and refreshes the session afterwards', () => {
      service.postCurrentUser(payload).subscribe();
      expect(sessionService.refresh).not.toHaveBeenCalled();

      const req = httpMock.expectOne('/api/user/current/');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(payload);
      req.flush({id: 1});

      expect(sessionService.refresh).toHaveBeenCalledTimes(1);
    });

    it('does not refresh the session when saving fails', () => {
      let failed = false;
      service.postCurrentUser(payload).subscribe({error: () => (failed = true)});

      httpMock.expectOne('/api/user/current/')
        .flush('bad', {status: 400, statusText: 'Bad Request'});

      expect(failed).toBe(true);
      expect(sessionService.refresh).not.toHaveBeenCalled();
    });
  });

  it('setCurrentTenant POSTs only the tenant id (null clears it) and does not refresh', () => {
    service.setCurrentTenant(null).subscribe();
    const req = httpMock.expectOne('/api/user/current/');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({currentTenantId: null});
    req.flush({});

    service.setCurrentTenant(4).subscribe();
    const req2 = httpMock.expectOne('/api/user/current/');
    expect(req2.request.body).toEqual({currentTenantId: 4});
    req2.flush({});

    expect(sessionService.refresh).not.toHaveBeenCalled();
  });

  it('getUsers GETs /user/users/', () => {
    service.getUsers().subscribe();
    const req = httpMock.expectOne('/api/user/users/');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('getUser and getUserByUsername use the id / username query', () => {
    service.getUser(12).subscribe();
    httpMock.expectOne('/api/user/users/?id=12').flush({});

    service.getUserByUsername('jane').subscribe();
    httpMock.expectOne('/api/user/users/?username=jane').flush({});
  });

  it('updateUser PUTs the payload to ?id=', () => {
    const payload: any = {displayName: 'X'};
    service.updateUser(5, payload).subscribe();
    const put = httpMock.expectOne('/api/user/users/?id=5');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(payload);
    put.flush({});
  });

  it('setUserActive PUTs only the active flag', () => {
    service.setUserActive(5, false).subscribe();
    const put = httpMock.expectOne('/api/user/users/?id=5');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({active: false});
    put.flush({});
  });

  it('deleteUser DELETEs ?id= and repeats the username as confirmation', () => {
    service.deleteUser(5, 'jane').subscribe();
    const del = httpMock.expectOne(req => req.url === '/api/user/users/');
    expect(del.request.method).toBe('DELETE');
    expect(del.request.params.get('id')).toBe('5');
    expect(del.request.params.get('confirm')).toBe('jane');
    del.flush({});
  });

  it('getUserEvents and syncUsers use the audit log and sync endpoints', () => {
    service.getUserEvents(5).subscribe();
    httpMock.expectOne('/api/user/users/events/?userId=5').flush([]);

    service.syncUsers().subscribe();
    const post = httpMock.expectOne('/api/user/users/sync/');
    expect(post.request.method).toBe('POST');
    post.flush({disabled: [], deleted: []});
  });
});
