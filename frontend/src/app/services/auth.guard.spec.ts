import {TestBed} from '@angular/core/testing';
import {ActivatedRouteSnapshot, Router, RouterStateSnapshot} from '@angular/router';
import {BehaviorSubject, firstValueFrom, Observable} from 'rxjs';
import {AuthGuard} from './auth.guard';
import {SessionService} from './session.service';
import {Scope} from '../models/scope';
import {UserSession} from '../models/user-session';

describe('AuthGuard', () => {
  let session$: BehaviorSubject<UserSession | undefined>;
  let router: {navigate: ReturnType<typeof vi.fn>};

  const session = (scopes: string[]): UserSession => ({
    userId: 1, displayName: 'Skater', administrator: false, skater: true, contactSafe: false,
    trainer: false, bench: false, scopes, tenantIds: [1], currentTenantId: 1, derbyNumbers: {},
  });

  const run = (scope?: Scope): Promise<boolean> => {
    const route = {data: scope ? {scope} : {}} as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(
      () => AuthGuard(route, {} as RouterStateSnapshot)) as Observable<boolean>;
    return firstValueFrom(result);
  };

  beforeEach(() => {
    session$ = new BehaviorSubject<UserSession | undefined>(undefined);
    router = {navigate: vi.fn()};
    TestBed.configureTestingModule({
      providers: [
        {provide: Router, useValue: router},
        {provide: SessionService, useValue: {session$: session$.asObservable()}},
      ],
    });
  });

  it('blocks without a session and does not redirect', async () => {
    expect(await run(Scope.GAMES_READ)).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('blocks without a session even when the route has no scope', async () => {
    expect(await run()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('lets a signed-in user through a route without a scope', async () => {
    session$.next(session([]));
    expect(await run()).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('sends a user without the required scope to /access-denied', async () => {
    session$.next(session([Scope.GAMES_READ]));
    expect(await run(Scope.GAMES_WRITE)).toBe(false);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/access-denied']);
  });

  it('lets a user with the required scope through', async () => {
    session$.next(session([Scope.GAMES_READ, Scope.GAMES_WRITE]));
    expect(await run(Scope.GAMES_WRITE)).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
