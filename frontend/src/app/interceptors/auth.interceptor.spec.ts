import {TestBed} from '@angular/core/testing';
import {HTTP_INTERCEPTORS, HttpClient} from '@angular/common/http';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {of} from 'rxjs';
import {AuthInterceptor} from './auth.interceptor';
import {SessionService} from '../services/session.service';
import {NotificationService} from '../services/notification.service';

describe('AuthInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let token: string | undefined;
  let sessionService: {getAccessToken: ReturnType<typeof vi.fn>; refreshToken: ReturnType<typeof vi.fn>};
  let notificationService: {hide: ReturnType<typeof vi.fn>};

  beforeEach(() => {
    token = 'tok-1';
    sessionService = {
      getAccessToken: vi.fn(() => token),
      refreshToken: vi.fn(),
    };
    notificationService = {hide: vi.fn()};
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true},
        {provide: SessionService, useValue: sessionService},
        {provide: NotificationService, useValue: notificationService},
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('token', () => {
    it('adds a Bearer header to backend calls', () => {
      http.get('/api/stats/games/').subscribe();
      const req = httpMock.expectOne('/api/stats/games/');
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok-1');
      req.flush([]);
    });

    it('does not add a header to URLs outside the backend (token must not leak)', () => {
      http.get('https://other.example.com/api/x').subscribe();
      const req = httpMock.expectOne('https://other.example.com/api/x');
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });

    it('does not add a header when there is no token', () => {
      token = undefined;
      http.get('/api/stats/games/').subscribe();
      const req = httpMock.expectOne('/api/stats/games/');
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush([]);
    });
  });

  describe('401 handling', () => {
    it('refreshes the token and retries once with the new token', () => {
      sessionService.refreshToken.mockImplementation(() => {
        token = 'tok-2';
        return of(true);
      });
      let result: any;
      http.get('/api/stats/games/').subscribe(r => (result = r));

      httpMock.expectOne('/api/stats/games/')
        .flush('expired', {status: 401, statusText: 'Unauthorized'});
      const retry = httpMock.expectOne('/api/stats/games/');
      expect(retry.request.headers.get('Authorization')).toBe('Bearer tok-2');
      retry.flush([{id: 1}]);

      expect(sessionService.refreshToken).toHaveBeenCalledTimes(1);
      expect(result).toEqual([{id: 1}]);
    });

    it('does not retry a second 401 and passes it on', () => {
      sessionService.refreshToken.mockReturnValue(of(true));
      let error: any;
      http.get('/api/stats/games/').subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/games/')
        .flush('expired', {status: 401, statusText: 'Unauthorized'});
      httpMock.expectOne('/api/stats/games/')
        .flush('still no', {status: 401, statusText: 'Unauthorized'});

      expect(sessionService.refreshToken).toHaveBeenCalledTimes(1);
      expect(error.status).toBe(401);
      httpMock.expectNone('/api/stats/games/');
    });

    it('hides the notification and rethrows the original error when the refresh fails', () => {
      sessionService.refreshToken.mockReturnValue(of(false));
      let error: any;
      http.get('/api/stats/games/').subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/games/')
        .flush('expired', {status: 401, statusText: 'Unauthorized'});

      expect(notificationService.hide).toHaveBeenCalledTimes(1);
      expect(error.status).toBe(401);
      httpMock.expectNone('/api/stats/games/');
    });

    it('does not refresh when the session request itself returns 401', () => {
      let error: any;
      http.get(SessionService.SESSION_URL).subscribe({error: e => (error = e)});

      httpMock.expectOne(SessionService.SESSION_URL)
        .flush('no', {status: 401, statusText: 'Unauthorized'});

      expect(sessionService.refreshToken).not.toHaveBeenCalled();
      expect(error.status).toBe(401);
    });

    it.each([403, 404, 500])('rethrows a %i without refreshing', status => {
      let error: any;
      http.get('/api/stats/games/').subscribe({error: e => (error = e)});

      httpMock.expectOne('/api/stats/games/').flush('x', {status, statusText: 'Err'});

      expect(sessionService.refreshToken).not.toHaveBeenCalled();
      expect(notificationService.hide).not.toHaveBeenCalled();
      expect(error.status).toBe(status);
    });
  });
});
