import {TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {UserComponent} from './user.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';
import {UserService} from '../../services/user.service';
import {SessionService} from '../../services/session.service';
import {TenantService} from '../../services/tenant.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {User} from '../../models/user';
import {DialogOptions} from '../../models/dialog-options';

const TENANTS = [
  {id: 1, name: 'Gent', shortName: 'G', description: 'Gent league', primaryColor: '', secondaryColor: '', logoData: ''},
  {id: 2, name: 'Antwerp', shortName: 'A', description: 'Antwerp league', primaryColor: '', secondaryColor: '', logoData: ''},
  {id: 3, name: 'Brussels', shortName: 'B', description: 'Brussels league', primaryColor: '', secondaryColor: '', logoData: ''},
];

function jane(): User {
  return {
    id: 9,
    username: 'jane@example.com',
    displayName: 'Jane Doe',
    pronouns: 'she/her',
    administrator: false,
    skater: true,
    contactSafe: true,
    trainer: false,
    bench: false,
    tenantIds: [1, 2],
    currentTenantId: 2,
  };
}

describe('Managing a user', () => {
  let userService: any;
  let router: any;
  let route: any;

  function open(userId = 9) {
    const params = convertToParamMap({userId: '' + userId});
    route.paramMap = of(params);
    route.snapshot = {paramMap: params};
    const fixture = TestBed.createComponent(UserComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const render = () => fixture.detectChanges();
    const pageService = TestBed.inject(PageService);
    const checkbox = (text: string) => Array.from(element.querySelectorAll<HTMLElement>('app-checkbox'))
      .find(c => c.querySelector('.checkbox-text')!.childNodes[0].textContent!.trim() === text)!;
    const select = () => element.querySelector<HTMLElement>('app-select');
    const page = {
      title: () => pageService.page.data.title,
      action: (text: string) => pageService.page.data.allActions.find(a => a.text === text)!,
      run: (text: string) => {
        page.action(text).onClick!();
        render();
      },
      value: (id: string) => element.querySelector<HTMLInputElement>('#' + id)!.value,
      type: (id: string, value: string) => {
        const input = element.querySelector<HTMLInputElement>('#' + id)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        render();
      },
      toggle: (text: string) => {
        checkbox(text).querySelector<HTMLElement>('.checkbox')!.click();
        render();
      },
      isChecked: (text: string) => (checkbox(text).querySelector('.checkbox-icon app-icon') as any).name === 'checkbox_checked',
      isDisabled: (text: string) => checkbox(text).querySelector('.checkbox')!.classList.contains('checkbox-disabled'),
      errors: () => Array.from(element.querySelectorAll('.field-error')).map(e => e.textContent!.trim()),
      currentTenant: () => select()?.querySelector('.select-text')!.textContent!.trim(),
      currentTenantOptions: () => {
        select()!.querySelector<HTMLElement>('.select')!.click();
        render();
        const options = Array.from(select()!.querySelectorAll<HTMLElement>('.dialog .list > div'))
          .map(i => i.textContent!.trim()).filter(t => t);
        select()!.querySelector<HTMLElement>('.dialog-close button')!.click();
        render();
        return options;
      },
      chooseCurrentTenant: (option: string) => {
        select()!.querySelector<HTMLElement>('.select')!.click();
        render();
        const item = Array.from(select()!.querySelectorAll<HTMLElement>('.dialog .list > div'))
          .find(i => i.textContent!.trim() === option)!;
        (item.firstElementChild as HTMLElement).click();
        render();
      },
      saved: () => userService.updateUser.mock.lastCall[1],
      notification: () => TestBed.inject(NotificationService).notifications$.getValue()?.text,
      dialog: () => {
        let options: DialogOptions | undefined;
        TestBed.inject(DialogService).dialogOptions$.subscribe(o => options = o).unsubscribe();
        return options;
      },
    };
    return page;
  }

  beforeEach(() => {
    let stored = jane();
    userService = {
      getUser: vi.fn().mockImplementation(() => of({...stored})),
      updateUser: vi.fn().mockImplementation((id: number, user: Partial<User>) => {
        stored = {...stored, ...user} as User;
        return of({...stored});
      }),
      deleteUser: vi.fn().mockReturnValue(of(undefined)),
    };
    router = {navigate: vi.fn()};
    route = {};
    TestBed.configureTestingModule({
      declarations: [UserComponent, SelectComponent, CheckboxComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {provide: UserService, useValue: userService},
        {provide: SessionService, useValue: {session: {currentTenantId: 1}}},
        {provide: TenantService, useValue: {getTenants: () => of(TENANTS)}},
        {provide: Router, useValue: router},
        {provide: ActivatedRoute, useValue: route},
      ],
    });
  });

  it('shows the user with their roles and tenants', () => {
    const page = open();
    expect(page.title()).toBe('Jane Doe');
    expect(page.value('username')).toBe('jane@example.com');
    expect(page.value('displayName')).toBe('Jane Doe');
    expect(page.value('pronouns')).toBe('she/her');
    expect(page.isChecked('Skater')).toBe(true);
    expect(page.isChecked('Contact Safe')).toBe(true);
    expect(page.isChecked('Trainer')).toBe(false);
    expect(page.isChecked('Gent')).toBe(true);
    expect(page.isChecked('Antwerp')).toBe(true);
    expect(page.isChecked('Brussels')).toBe(false);
    expect(page.currentTenant()).toBe('Antwerp');
    expect(page.action('Save').enabled).toBe(false);
  });

  it('leaves the administrator role to the sign-in server', () => {
    const page = open();
    expect(page.isDisabled('Administrator')).toBe(true);
    page.toggle('Administrator');
    expect(page.isChecked('Administrator')).toBe(false);
    expect(page.action('Save').enabled).toBe(false);
  });

  it('saves changed roles and reloads the user', () => {
    const page = open();
    page.toggle('Trainer');
    page.type('pronouns', 'they/them');
    expect(page.action('Save').enabled).toBe(true);

    page.run('Save');

    expect(userService.updateUser).toHaveBeenCalledWith(9, {
      id: 9,
      displayName: 'Jane Doe',
      pronouns: 'they/them',
      skater: true,
      contactSafe: true,
      trainer: true,
      bench: false,
      tenantIds: [1, 2],
      currentTenantId: 2,
    });
    expect(page.isChecked('Trainer')).toBe(true);
    expect(page.value('pronouns')).toBe('they/them');
    expect(page.action('Save').enabled).toBe(false);
  });

  it('can be saved again after undoing a change', () => {
    const page = open();
    page.toggle('Bench Crew');
    expect(page.action('Save').enabled).toBe(true);
    page.toggle('Bench Crew');
    expect(page.action('Save').enabled).toBe(false);
  });

  it('drops contact safe when the user is no longer a skater', () => {
    const page = open();
    page.toggle('Trainer');
    page.toggle('Skater');
    expect(page.isChecked('Contact Safe')).toBe(false);
    expect(page.isDisabled('Contact Safe')).toBe(true);

    page.run('Save');

    expect(page.saved()).toEqual(expect.objectContaining({skater: false, contactSafe: false, trainer: true}));
  });

  it('needs at least one role', () => {
    const page = open();
    page.toggle('Skater');
    expect(page.errors()).toEqual(['At least one role is required']);
    expect(page.action('Save').enabled).toBe(false);

    page.toggle('Bench Crew');
    expect(page.errors()).toEqual([]);
    expect(page.action('Save').enabled).toBe(true);
  });

  it.each([
    ['', 'Display name is required'],
    ['Jo', 'Display name must be at least 3 characters'],
  ])('rejects the derby name "%s"', (name, error) => {
    const page = open();
    page.type('displayName', name);
    expect(page.errors()).toEqual([error]);
    expect(page.action('Save').enabled).toBe(false);
  });

  describe('tenants', () => {

    it('offers only the selected tenants as current tenant', () => {
      const page = open();
      expect(page.currentTenantOptions()).toEqual(['Empty', 'Gent', 'Antwerp']);
      page.toggle('Brussels');
      expect(page.currentTenantOptions()).toEqual(['Empty', 'Gent', 'Antwerp', 'Brussels']);
    });

    it('moves the current tenant when it is taken away', () => {
      const page = open();
      page.toggle('Antwerp');
      expect(page.currentTenant()).toBe('Gent');

      page.run('Save');

      expect(page.saved()).toEqual(expect.objectContaining({tenantIds: [1], currentTenantId: 1}));
    });

    it('has no current tenant without tenants', () => {
      const page = open();
      page.toggle('Gent');
      page.toggle('Antwerp');
      expect(page.currentTenant()).toBeUndefined();

      page.run('Save');

      expect(page.saved()).toEqual(expect.objectContaining({tenantIds: [], currentTenantId: null}));
    });

    it('saves another current tenant', () => {
      const page = open();
      page.chooseCurrentTenant('Gent');
      expect(page.currentTenant()).toBe('Gent');
      expect(page.action('Save').enabled).toBe(true);

      page.run('Save');

      expect(page.saved()).toEqual(expect.objectContaining({currentTenantId: 1}));
    });
  });

  it('says so when the changes cannot be saved', () => {
    userService.updateUser.mockReturnValue(throwError(() => new Error('forbidden')));
    const page = open();
    page.toggle('Trainer');
    page.run('Save');
    expect(page.notification()).toBe('Failed to save user');
    expect(page.isChecked('Trainer')).toBe(true);
    expect(page.action('Save').enabled).toBe(true);
  });

  it('is deleted after confirming', () => {
    const page = open();
    page.run('Delete');
    expect(userService.deleteUser).not.toHaveBeenCalled();

    page.dialog()!.onConfirm();

    expect(userService.deleteUser).toHaveBeenCalledWith(9);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/users']);
    expect(page.notification()).toBe('User deleted');
  });

  it('says so when the user cannot be loaded', () => {
    userService.getUser.mockReturnValue(throwError(() => new Error('gone')));
    const page = open();
    expect(page.notification()).toBe('Failed to load user');
    expect(page.action('Delete').visible).toBe(false);
  });
});
