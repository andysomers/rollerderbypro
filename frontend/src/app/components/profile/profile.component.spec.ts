import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { ProfileComponent } from './profile.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { UserService } from '../../services/user.service';
import { NotificationService } from '../../services/notification.service';
import { PageService } from '../../services/page.service';
import { SessionService } from '../../services/session.service';
import { TenantService } from '../../services/tenant.service';

describe('ProfileComponent derby number', () => {
  let userService: any;

  function create(
    derbyNumbers: Record<number, string>,
    currentTenantId: number | null = 1,
  ) {
    const user = {
      id: 1,
      username: 'jane',
      displayName: 'Jane',
      pronouns: '',
      currentTenantId,
      derbyNumbers,
    };
    userService.getCurrentUser.mockReturnValue(of(user));
    userService.postCurrentUser.mockImplementation((payload: any) =>
      of({
        ...user,
        currentTenantId: payload.currentTenantId ?? currentTenantId,
        derbyNumbers: { ...derbyNumbers, ...payload.derbyNumbers },
      }),
    );
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    return {
      comp: fixture.componentInstance,
      input: () => element.querySelector<HTMLInputElement>('#derbyNumber'),
      checkbox: () =>
        element.querySelector<HTMLElement>('app-checkbox .checkbox'),
      text: () => element.textContent,
      type: (value: string) => {
        const input = element.querySelector<HTMLInputElement>('#derbyNumber')!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      },
      toggle: () => {
        element.querySelector<HTMLElement>('app-checkbox .checkbox')!.click();
        fixture.detectChanges();
      },
      switchTo: (tenantId: number) => {
        fixture.componentInstance.withCurrentTenant(tenantId);
        fixture.detectChanges();
      },
      save: () => {
        fixture.componentInstance.save();
        fixture.detectChanges();
        return vi.mocked(userService.postCurrentUser).mock.lastCall[0];
      },
    };
  }

  beforeEach(() => {
    userService = {
      getCurrentUser: vi.fn().mockName('UserService.getCurrentUser'),
      postCurrentUser: vi.fn().mockName('UserService.postCurrentUser'),
    };
    TestBed.configureTestingModule({
      imports: [CommonModule],
      declarations: [ProfileComponent, CheckboxComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: UserService, useValue: userService },
        {
          provide: NotificationService,
          useValue: {
            show: vi.fn().mockName('NotificationService.show'),
          },
        },
        {
          provide: PageService,
          useValue: {
            invoke: vi.fn().mockName('PageService.invoke'),
          },
        },
        { provide: SessionService, useValue: {} },
        { provide: TenantService, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
  });

  it('is saved for all tenants by default', () => {
    const page = create({ 1: '7', 2: '7', 3: '' });
    expect(page.comp.state$.getValue().data.derbyNumberForAll).toBe(true);
    expect(page.text()).toContain(
      'Uncheck this if you have a different derby number per league',
    );
    page.type('99');
    expect(page.save().derbyNumbers).toEqual({ 1: '99', 2: '99', 3: '99' });
    expect(page.comp.state$.getValue().canSave).toBe(false);
  });

  it('is saved for the active tenant only when the checkbox is unchecked', () => {
    const page = create({ 1: '7', 2: '7' });
    page.toggle();
    page.type('99');
    expect(page.save().derbyNumbers).toEqual({ 1: '99' });
  });

  it('leaves the other tenants alone when the checkbox is unchecked after typing', () => {
    const page = create({ 1: '7', 2: '7' });
    page.type('55');
    page.toggle();
    expect(page.save().derbyNumbers).toEqual({ 1: '55' });
  });

  it('starts unchecked when the saved numbers differ, so they are not overwritten', () => {
    const page = create({ 1: '7', 2: '8' });
    expect(page.comp.state$.getValue().data.derbyNumberForAll).toBe(false);
    page.type('99');
    expect(page.save().derbyNumbers).toEqual({ 1: '99' });
  });

  it('can be copied to the other tenants without changing it', () => {
    const page = create({ 1: '7', 2: '8' });
    page.toggle();
    expect(page.comp.state$.getValue().canSave).toBe(true);
    expect(page.save().derbyNumbers).toEqual({ 2: '7' });
    expect(page.comp.state$.getValue().data.derbyNumberForAll).toBe(true);
  });

  it('stays the same when only other fields change', () => {
    const page = create({ 1: '7', 2: '' });
    page.comp.withPronouns({ target: { value: 'they/them' } });
    expect(page.save().derbyNumbers).toEqual({});
  });

  it('shows the number of the tenant that is being switched to', () => {
    const page = create({ 1: '7', 2: '8' });
    page.switchTo(2);
    expect(page.input()!.value).toBe('8');
    page.type('9');
    const payload = page.save();
    expect(payload.currentTenantId).toBe(2);
    expect(payload.derbyNumbers).toEqual({ 2: '9' });
  });

  it('has no checkbox with one tenant, and no number without an active tenant', () => {
    const one = create({ 1: '7' });
    expect(one.input()).not.toBeNull();
    expect(one.checkbox()).toBeNull();
    expect(one.text()).not.toContain('Uncheck this');
    expect(create({ 1: '7' }, null).input()).toBeNull();
  });
});
