import {TestBed} from '@angular/core/testing';
import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {firstValueFrom} from 'rxjs';
import {SessionService} from './session.service';

// The Keycloak client is created inside the service; swap it for a fake after construction.
const kc: {instance: any} = {instance: undefined};

const fakeKeycloak = () => ({
  authenticated: false,
  token: undefined as string | undefined,
  onTokenExpired: undefined as (() => void) | undefined,
  init: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  accountManagement: vi.fn(),
  updateToken: vi.fn(),
});

const sessionResponse = (extra: object = {}) => ({
  userId: '7',
  username: 'u',
  displayName: 'Rolla',
  pronouns: 'she/her',
  administrator: false,
  skater: true,
  trainer: false,
  bench: true,
  contactSafe: true,
  scopes: ['games-read'],
  tenantIds: [3],
  currentTenantId: 3,
  derbyNumbers: {3: '42'},
  ...extra,
});

describe('SessionService', () => {
  let service: SessionService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [HttpClientTestingModule]});
    service = TestBed.inject(SessionService);
    kc.instance = fakeKeycloak();
    (service as any).keycloak = kc.instance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  describe('init', () => {
    it('requires login with PKCE and loads the session when authenticated', async () => {
      kc.instance.init.mockResolvedValue(true);
      const done = service.init();
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await done;

      expect(kc.instance.init).toHaveBeenCalledWith({
        onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false,
      });
      expect(service.session?.userId).toBe(7);
      expect(service.isLoggedIn()).toBe(true);
    });

    it('does not request the session when Keycloak says not authenticated', async () => {
      kc.instance.init.mockResolvedValue(false);
      await service.init();

      httpMock.expectNone('/api/auth/session/');
      expect(service.session).toBeUndefined();
      expect(await firstValueFrom(service.signInFailed$)).toBe(false);
    });

    it('flags a sign-in failure when Keycloak cannot be reached', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      kc.instance.init.mockRejectedValue(new Error('down'));
      await service.init();

      expect(await firstValueFrom(service.signInFailed$)).toBe(true);
      expect(service.session).toBeUndefined();
    });

    it('flags a sign-in failure when the session request fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      kc.instance.init.mockResolvedValue(true);
      const done = service.init();
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/')
        .flush('err', {status: 500, statusText: 'Server Error'}));
      await done;

      expect(await firstValueFrom(service.signInFailed$)).toBe(true);
    });

    it('wires token expiry to a token refresh', async () => {
      kc.instance.init.mockResolvedValue(false);
      await service.init();
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);

      kc.instance.onTokenExpired();

      expect(kc.instance.updateToken).toHaveBeenCalledWith(60);
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
    });
  });

  describe('refreshToken', () => {
    it('emits false without touching Keycloak when not logged in', async () => {
      kc.instance.authenticated = false;

      expect(await firstValueFrom(service.refreshToken())).toBe(false);
      expect(kc.instance.updateToken).not.toHaveBeenCalled();
      httpMock.expectNone('/api/auth/session/');
    });

    it('renews the token, reloads the session and emits true', async () => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const result = firstValueFrom(service.refreshToken());

      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/')
        .flush(sessionResponse({displayName: 'Renewed'})));

      expect(await result).toBe(true);
      expect(kc.instance.updateToken).toHaveBeenCalledWith(60);
      expect(service.session?.displayName).toBe('Renewed');
    });

    it('shares one renewal between concurrent callers', async () => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const a = firstValueFrom(service.refreshToken());
      const b = firstValueFrom(service.refreshToken());

      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));

      expect(await a).toBe(true);
      expect(await b).toBe(true);
      expect(kc.instance.updateToken).toHaveBeenCalledTimes(1);
    });

    it('starts a new renewal once the previous one has finished', async () => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const first = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await first;

      const second = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await second;

      expect(kc.instance.updateToken).toHaveBeenCalledTimes(2);
    });

    it('on failure clears the session, sends the user to login and emits false', async () => {
      vi.spyOn(console, 'debug').mockImplementation(() => {});
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValueOnce(true);
      const initial = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await initial;
      expect(service.isLoggedIn()).toBe(true);

      kc.instance.updateToken.mockRejectedValue(new Error('refresh token expired'));
      const result = await firstValueFrom(service.refreshToken());

      expect(result).toBe(false);
      expect(service.session).toBeUndefined();
      expect(kc.instance.login).toHaveBeenCalledTimes(1);
      expect(kc.instance.login).toHaveBeenCalledWith({redirectUri: window.location.href});
    });

    it('also fails (clear + login + false) when the session reload fails', async () => {
      vi.spyOn(console, 'debug').mockImplementation(() => {});
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const result = firstValueFrom(service.refreshToken());

      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/')
        .flush('err', {status: 500, statusText: 'Server Error'}));

      expect(await result).toBe(false);
      expect(kc.instance.login).toHaveBeenCalledTimes(1);
    });
  });

  describe('loadSession mapping (through refreshToken)', () => {
    const load = async (response: object) => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const result = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(response));
      await result;
      return service.session!;
    };

    it('maps the response and converts userId to a number', async () => {
      const session = await load(sessionResponse());

      expect(session).toEqual({
        userId: 7, displayName: 'Rolla', pronouns: 'she/her', administrator: false,
        skater: true, trainer: false, bench: true, contactSafe: true,
        scopes: ['games-read'], tenantIds: [3], currentTenantId: 3, derbyNumbers: {3: '42'},
      });
    });

    it('defaults missing tenantIds, currentTenantId and derbyNumbers', async () => {
      const session = await load(sessionResponse({
        tenantIds: undefined, currentTenantId: undefined, derbyNumbers: undefined,
      }));

      expect(session.tenantIds).toEqual([]);
      expect(session.currentTenantId).toBeNull();
      expect(session.derbyNumbers).toEqual({});
    });

    it('keeps a currentTenantId of 0 instead of defaulting it', async () => {
      const session = await load(sessionResponse({currentTenantId: 0}));
      expect(session.currentTenantId).toBe(0);
    });
  });

  describe('simple state', () => {
    it('exposes the Keycloak token', () => {
      kc.instance.token = 'abc';
      expect(service.getAccessToken()).toBe('abc');
    });

    it('withCurrentTenant changes only the tenant and does nothing without a session', async () => {
      service.withCurrentTenant(5);
      expect(service.session).toBeUndefined();

      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const r = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await r;

      service.withCurrentTenant(5);
      expect(service.session?.currentTenantId).toBe(5);
      expect(service.session?.displayName).toBe('Rolla');
    });

    it('hasScope reflects the session scopes and clearSession removes them', async () => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const r = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await r;

      expect(await firstValueFrom(service.hasScope('games-read' as any))).toBe(true);
      expect(await firstValueFrom(service.hasScope('games-write' as any))).toBe(false);
      service.clearSession();
      expect(await firstValueFrom(service.hasScope('games-read' as any))).toBe(false);
      expect(await firstValueFrom(service.loggedIn$)).toBe(false);
    });

    it('logout clears the session and returns to the site root via Keycloak', async () => {
      kc.instance.authenticated = true;
      kc.instance.updateToken.mockResolvedValue(true);
      const r = firstValueFrom(service.refreshToken());
      await vi.waitFor(() => httpMock.expectOne('/api/auth/session/').flush(sessionResponse()));
      await r;
      expect(service.isLoggedIn()).toBe(true);

      service.logout();

      expect(service.session).toBeUndefined();
      expect(service.isLoggedIn()).toBe(false);
      expect(kc.instance.logout).toHaveBeenCalledWith({redirectUri: window.location.origin + '/'});
    });
  });
});
