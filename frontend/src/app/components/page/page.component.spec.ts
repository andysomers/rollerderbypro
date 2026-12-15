import {BehaviorSubject, NEVER, of, throwError} from 'rxjs';
import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import {PageComponent} from './page.component';
import {SessionService} from '../../services/session.service';
import {ScreenService} from '../../services/screen.service';
import {PageService} from '../../services/page.service';
import {TenantService} from '../../services/tenant.service';
import {ThemeService} from '../../services/theme.service';
import {UserService} from '../../services/user.service';
import {NotificationService} from '../../services/notification.service';

const tenant = (id: number) => ({id, name: `League ${id}`, primaryColor: '#111111'}) as any;

describe('PageComponent league notice', () => {
  function noticeFor(session: any): string {
    const session$ = new BehaviorSubject<any>(session);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {provide: Router, useValue: {url: '/home'}},
        {provide: SessionService, useValue: {session$, session}},
        {provide: ScreenService, useValue: {size$: NEVER}},
        {provide: PageService, useValue: {page$: {get: () => NEVER}, invoke: vi.fn(), page: {}}},
        {provide: TenantService, useValue: {getTenants: () => of([])}},
        {provide: ThemeService, useValue: {applyTenant: vi.fn(), reset: vi.fn()}},
        {provide: UserService, useValue: {}},
        {provide: NotificationService, useValue: {}}
      ]
    });
    return TestBed.runInInjectionContext(() => new PageComponent()).leagueNotice;
  }

  it('tells someone without any league to ask an administrator', () => {
    expect(noticeFor({tenantIds: [], currentTenantId: null})).toContain('not in a league yet');
  });

  it('tells someone with several leagues but none selected to pick one', () => {
    expect(noticeFor({tenantIds: [1, 2], currentTenantId: null})).toContain('Pick one');
  });

  it('says nothing to someone with an active league', () => {
    expect(noticeFor({tenantIds: [1], currentTenantId: 1})).toBe('');
  });
});

describe('PageComponent league switcher', () => {
  let session$: BehaviorSubject<any>;
  let sessionService: any;
  let userService: any;
  let tenantService: any;
  let themeService: any;
  let notificationService: any;
  let router: any;

  function create(tenantIds: number[] = [1, 2]): PageComponent {
    session$ = new BehaviorSubject<any>({displayName: 'Jane', tenantIds, currentTenantId: 1});
    sessionService = {
      session$,
      get session() {
        return session$.getValue();
      },
      withCurrentTenant: vi.fn((id: number) => session$.next({...session$.getValue(), currentTenantId: id})),
      refreshToken: vi.fn().mockReturnValue(of(true))
    };
    const pageService = {page$: {get: () => NEVER}, invoke: vi.fn(), page: {}};
    const screenService = {size$: NEVER};
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {provide: Router, useValue: router},
        {provide: SessionService, useValue: sessionService},
        {provide: ScreenService, useValue: screenService},
        {provide: PageService, useValue: pageService},
        {provide: TenantService, useValue: tenantService},
        {provide: ThemeService, useValue: themeService},
        {provide: UserService, useValue: userService},
        {provide: NotificationService, useValue: notificationService}
      ]
    });
    return TestBed.runInInjectionContext(() => new PageComponent());
  }

  beforeEach(() => {
    tenantService = {getTenants: vi.fn().mockReturnValue(of([tenant(1), tenant(2), tenant(3)]))};
    userService = {setCurrentTenant: vi.fn().mockReturnValue(of({currentTenantId: 2}))};
    themeService = {applyTenant: vi.fn(), reset: vi.fn()};
    notificationService = {show: vi.fn()};
    router = {url: '/courses/12', navigateByUrl: vi.fn().mockResolvedValue(true)};
  });

  it('offers only the leagues the user belongs to, when there is more than one', () => {
    const comp = create([1, 2]);
    expect(comp.canSwitchLeague).toBe(true);
    expect(comp.tenantIdValues).toEqual([1, 2]);
    expect(comp.tenantName).toBe('League 1');
  });

  it('has no switcher for a user in a single league', () => {
    expect(create([1]).canSwitchLeague).toBe(false);
  });

  it('switching saves the league, themes the app and goes to the home page', () => {
    const comp = create();
    comp.changeLeague(2);

    expect(userService.setCurrentTenant).toHaveBeenCalledWith(2);
    expect(sessionService.refreshToken).toHaveBeenCalledTimes(1);
    expect(comp.tenantName).toBe('League 2');
    expect(themeService.applyTenant).toHaveBeenLastCalledWith(expect.objectContaining({id: 2}));
    expect(router.navigateByUrl).toHaveBeenCalledWith('/home');
    expect(comp.switchingTenant).toBe(false);
  });

  it('switching while on the home page reloads it', async () => {
    router.url = '/home';
    create().changeLeague(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/home');
    expect(router.navigateByUrl).toHaveBeenCalledTimes(2);
  });

  it('a token refresh that did not happen counts as a failure', () => {
    const comp = create();
    sessionService.refreshToken.mockReturnValue(of(false));
    comp.changeLeague(2);
    expect(notificationService.show).toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('choosing the current league does nothing', () => {
    create().changeLeague(1);
    expect(userService.setCurrentTenant).not.toHaveBeenCalled();
  });

  it('a failed switch shows an error and keeps the current league', () => {
    userService.setCurrentTenant.mockReturnValue(throwError(() => new Error('x')));
    const comp = create();
    comp.changeLeague(2);
    expect(notificationService.show).toHaveBeenCalled();
    expect(comp.tenantName).toBe('League 1');
    expect(comp.switchingTenant).toBe(false);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
