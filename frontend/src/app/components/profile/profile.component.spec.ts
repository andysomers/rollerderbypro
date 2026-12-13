import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ProfileComponent } from './profile.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { UserService } from '../../services/user.service';
import { NotificationService } from '../../services/notification.service';
import { PageService } from '../../services/page.service';
import { SessionService } from '../../services/session.service';
import { TenantService } from '../../services/tenant.service';

describe('ProfileComponent derby number', () => {
  let userService: any;
  let notificationService: any;

  function create(
    derbyNumbers: Record<number, string>,
    currentTenantId: number | null = 1,
    loadFails = false,
  ) {
    const user = {
      id: 1,
      username: 'jane',
      displayName: 'Jane',
      pronouns: '',
      currentTenantId,
      derbyNumbers,
    };
    userService.getCurrentUser.mockReturnValue(
      loadFails ? throwError(() => new Error('down')) : of(user),
    );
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
      field: (id: string) => element.querySelector<HTMLInputElement>('#' + id),
      error: () =>
        element.querySelector('.field-error')?.textContent?.trim() ?? null,
      fill: (id: string, value: string) => {
        const input = element.querySelector<HTMLInputElement>('#' + id)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      },
      loading: () => element.querySelector('app-loading') !== null,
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
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    TestBed.configureTestingModule({
      imports: [CommonModule, ProfileComponent, CheckboxComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: UserService, useValue: userService },
        {
          provide: NotificationService,
          useValue: notificationService,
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
    })
      .overrideComponent(ProfileComponent, { set: { imports: [CommonModule, CheckboxComponent], schemas: [NO_ERRORS_SCHEMA] } })
      .overrideComponent(CheckboxComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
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
    page.comp.withPronouns({ target: { value: 'they/them' } } as unknown as Event);
    const payload = page.save();
    expect(payload.derbyNumbers).toEqual({});
    expect(payload.pronouns).toBe('they/them');
    expect(payload.displayName).toBe('Jane');
    // The active tenant did not change, so it is not sent.
    expect(payload.currentTenantId).toBeUndefined();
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

  it('sends the typed display name and pronouns', () => {
    const page = create({ 1: '7' });
    page.fill('displayName', 'Jane Slaughter');
    page.fill('pronouns', 'she/her');
    const payload = page.save();
    expect(payload.displayName).toBe('Jane Slaughter');
    expect(payload.pronouns).toBe('she/her');
  });

  describe('display name validation', () => {
    it('shows no error and cannot save before anything is changed', () => {
      const page = create({ 1: '7' });
      expect(page.error()).toBeNull();
      expect(page.comp.state$.getValue().canSave).toBe(false);
    });

    it('requires a display name', () => {
      const page = create({ 1: '7' });
      page.fill('displayName', '');
      expect(page.error()).toBe('Display name is required');
      expect(page.comp.state$.getValue().canSave).toBe(false);
    });

    it('requires at least 3 characters', () => {
      const page = create({ 1: '7' });
      page.fill('displayName', 'Jo');
      expect(page.error()).toBe('Display name must be at least 3 characters');
      expect(page.comp.state$.getValue().canSave).toBe(false);
    });

    it('accepts exactly 3 characters and allows saving', () => {
      const page = create({ 1: '7' });
      page.fill('displayName', 'Jo');
      page.fill('displayName', 'Joy');
      expect(page.error()).toBeNull();
      expect(page.comp.state$.getValue().canSave).toBe(true);
    });
  });

  describe('loading and saving', () => {
    it('shows the loaded profile and no message', () => {
      const page = create({ 1: '7' });
      expect(page.loading()).toBe(false);
      expect(page.field('username')!.value).toBe('jane');
      expect(page.field('displayName')!.value).toBe('Jane');
      expect(notificationService.show).not.toHaveBeenCalled();
    });

    it('tells the user when the profile cannot be loaded and stops loading', () => {
      const page = create({ 1: '7' }, 1, true);
      expect(notificationService.show).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          text: 'Failed to load user profile',
        }),
      );
      expect(page.comp.state$.getValue().data.loading).toBe(false);
      expect(page.loading()).toBe(false);
    });

    it('confirms a successful save with a success message', () => {
      const page = create({ 1: '7' });
      page.fill('displayName', 'Janet');
      page.save();
      expect(notificationService.show).toHaveBeenCalledTimes(1);
      expect(notificationService.show).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
          text: 'User profile saved',
        }),
      );
      // Saved: nothing left to save.
      expect(page.comp.state$.getValue().canSave).toBe(false);
    });

    it('tells the user when saving fails and keeps the form editable with the typed values', () => {
      const page = create({ 1: '7' });
      page.fill('displayName', 'Janet');
      userService.postCurrentUser.mockReturnValue(
        throwError(() => new Error('down')),
      );

      page.save();

      expect(notificationService.show).toHaveBeenCalledTimes(1);
      expect(notificationService.show).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          text: 'Failed to save user profile',
        }),
      );
      expect(page.field('displayName')!.value).toBe('Janet');
      expect(page.comp.state$.getValue().canSave).toBe(true);

      // The user can try again once the problem is gone.
      userService.postCurrentUser.mockImplementation((payload: any) =>
        of({
          id: 1,
          username: 'jane',
          displayName: payload.displayName,
          pronouns: '',
          currentTenantId: 1,
          derbyNumbers: { 1: '7' },
        }),
      );
      page.save();
      expect(userService.postCurrentUser).toHaveBeenCalledTimes(2);
      expect(notificationService.show).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'success' }),
      );
    });
  });
});
