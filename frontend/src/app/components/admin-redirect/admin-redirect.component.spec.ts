import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AdminRedirectComponent } from './admin-redirect.component';
import { SessionService } from '../../services/session.service';
import { Scope } from '../../models/scope';

describe('AdminRedirectComponent', () => {
  let router: { navigate: ReturnType<typeof vi.fn> };

  function open(scopes: string[] | undefined) {
    const session = scopes === undefined ? undefined : { scopes };
    TestBed.configureTestingModule({
      imports: [AdminRedirectComponent],
      providers: [
        { provide: Router, useValue: router },
        { provide: SessionService, useValue: { session } },
      ],
    });
    TestBed.createComponent(AdminRedirectComponent).detectChanges();
  }

  beforeEach(() => {
    router = { navigate: vi.fn() };
  });

  it('sends a visitor without session to access denied', () => {
    open(undefined);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/access-denied']);
  });

  it('sends a user manager to the users admin page', () => {
    open([Scope.USERS_WRITE]);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/users']);
  });

  it('prefers users over tenants when both scopes are present', () => {
    open([Scope.USERS_WRITE, Scope.TENANT_WRITE]);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/users']);
  });

  it('sends a tenant manager to the tenants admin page', () => {
    open([Scope.TENANT_WRITE]);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/tenants']);
  });

  it('sends a user with only read scopes to access denied', () => {
    open([Scope.USERS_READ, Scope.TENANT_READ]);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/access-denied']);
  });
});
