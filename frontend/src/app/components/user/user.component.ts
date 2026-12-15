import {Component, OnInit, ChangeDetectionStrategy, inject} from '@angular/core';
import {StateSubject} from '../../tools/state.subject';
import {UserState} from './user.state';
import {UserService} from '../../services/user.service';
import {SessionService} from '../../services/session.service';
import {ActivatedRoute, Router} from '@angular/router';
import {NotificationService} from '../../services/notification.service';
import {RouterTools} from '../../tools/router.tools';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {TenantService} from '../../services/tenant.service';
import {SelectInfo} from '../../models/select-info';
import {Tenant} from '../../models/tenant';
import {LoadingComponent} from '../loading/loading.component';
import {NgTemplateOutlet, AsyncPipe} from '@angular/common';
import {CheckboxComponent} from '../checkbox/checkbox.component';
import {SelectComponent} from '../select/select.component';
import {UserEvent} from '../../models/user-event';
import {describeEvent} from './user-event-text';
import {DatePipe} from '@angular/common';

@Component({
  selector: 'app-user',
  templateUrl: './user.component.html',
  styleUrls: ['./user.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, NgTemplateOutlet, CheckboxComponent, SelectComponent, AsyncPipe, DatePipe]
})
export class UserComponent implements OnInit {
  private userService = inject(UserService);
  private sessionService = inject(SessionService);
  private tenantService = inject(TenantService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);

  state$: StateSubject<UserState> = new StateSubject<UserState>(UserState.create());
  selectedTenantIdValues: number[] = [];
  events: UserEvent[] = [];
  describeEvent = describeEvent;

  currentTenantRenderer = (value: unknown) => {
    if (!value) {
      return SelectInfo.of(['No tenant']);
    }
    const tenant = this.state$.getValue().data.allTenants.find((t: Tenant) => t.id === value);
    return SelectInfo.of([tenant?.name || 'Unknown']);
  };

  constructor() {
    this.state$.subscribe(state => {
      this.selectedTenantIdValues = state.selectedTenantObjects.map(t => t.id);
      this.pageService.invoke(page =>
        page
          .reset(state.data.user?.displayName || 'User')
          .withBackButton(() => RouterTools.goToUsers(this.router))
          .withActions([
            {
              text: 'Save',
              icon: 'save',
              visible: true,
              enabled: state.canSave,
              active: true,
              primary: true,
              onClick: () => this.save()
            },
            {
              text: state.data.user?.active === false ? 'Enable' : 'Disable',
              icon: state.data.user?.active === false ? 'check_circle' : 'block',
              visible: !!state.data.user?.id,
              enabled: state.canDelete,
              active: false,
              primary: false,
              onClick: () => (state.data.user?.active === false ? this.setActive(true) : this.disable())
            },
            {
              text: 'Delete',
              icon: 'delete',
              visible: !!state.data.user?.id,
              enabled: state.canDelete,
              active: false,
              primary: false,
              onClick: () => this.delete()
            }
          ])
      );
    });
  }

  ngOnInit(): void {
    this.loadTenants();
    RouterTools.observeParamMap(this.route, params => {
      const userId = RouterTools.toNumber(params, 'userId');
      this.state$.invoke(state => state.withQueryId(userId));
    });
    this.state$
      .get(state => state.data.userId)
      .subscribe(() => {
        this.refresh();
      });
  }

  private loadTenants(): void {
    const defaultTenantId = this.sessionService.session?.currentTenantId ?? null;
    this.tenantService.getTenants().subscribe({
      next: tenants => {
        this.state$.invoke(state => state.withAllTenants(tenants, defaultTenantId));
      }
    });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const userId = state.data.userId;
    if (!userId) {
      this.state$.invoke(state => state.refresh(undefined));
      return;
    }

    this.userService.getUser(userId).subscribe({
      next: user => {
        this.state$.invoke(state => state.refresh(user));
        this.loadEvents(user.id);
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load user'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  private loadEvents(userId: number): void {
    this.userService.getUserEvents(userId).subscribe({
      next: events => (this.events = events),
      error: () => (this.events = [])
    });
  }

  public save(): void {
    const state = this.state$.getValue();
    if (!state.data.user) {
      return;
    }
    const removed = state.data.allTenants.filter(
      tenant => (state.data.user?.tenantIds ?? []).includes(tenant.id) && !state.data.selectedTenantIds.includes(tenant.id)
    );
    if (removed.length > 0) {
      const names = removed.map(tenant => tenant.name).join(', ');
      this.dialogService.show(
        DialogOptions.create('Remove from league', `${state.data.displayName} will lose access to ${names}. Continue?`).withConfirm(() =>
          this.doSave()
        )
      );
      return;
    }
    this.doSave();
  }

  private doSave(): void {
    const state = this.state$.getValue();
    if (!state.data.user) {
      return;
    }

    const updatedUser = {
      id: state.data.userId,
      displayName: state.data.displayName,
      pronouns: state.data.pronouns,
      skater: state.data.isSkater,
      contactSafe: state.data.isContactSafe,
      trainer: state.data.isTrainer,
      bench: state.data.isBench,
      tenantIds: state.data.selectedTenantIds,
      currentTenantId: state.data.currentTenantId
    };
    this.userService.updateUser(state.data.user.id, updatedUser).subscribe({
      next: user => {
        this.state$.invoke(state => state.refresh(user));
        this.loadEvents(user.id);
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to save user'));
      }
    });
  }

  public disable(): void {
    const name = this.state$.getValue().data.displayName;
    this.dialogService.show(
      DialogOptions.create(
        'Disable user',
        `${name} will no longer be able to sign in. Their data is kept and you can enable them again.`
      ).withConfirm(() => this.setActive(false))
    );
  }

  private setActive(active: boolean): void {
    const user = this.state$.getValue().data.user;
    if (!user) {
      return;
    }
    this.userService.setUserActive(user.id, active).subscribe({
      next: updated => {
        this.state$.invoke(state => state.refresh(updated));
        this.loadEvents(updated.id);
        this.notificationService.show(Message.success((active ? 'User enabled' : 'User disabled') + UserComponent.keycloakNote(updated)));
      },
      error: error => this.notificationService.show(Message.error(UserComponent.errorText(error, 'Failed to update user')))
    });
  }

  /** A note for the notification when the Keycloak account was not changed along with the app account. */
  private static keycloakNote(user: {keycloak?: string}): string {
    switch (user.keycloak) {
      case 'not-configured':
        return ' (the Keycloak account was not changed: the connection to Keycloak is not set up)';
      case 'no-account':
        return ' (this user has no Keycloak account, only the app record was changed)';
      default:
        return '';
    }
  }

  private static errorText(error: {error?: {error?: string}}, fallback: string): string {
    return error?.error?.error ?? fallback;
  }

  public delete(): void {
    const name = this.state$.getValue().data.displayName;
    this.dialogService.show(
      DialogOptions.create(
        'Delete user for good',
        `${name} and their Keycloak account will be deleted, with their league memberships, course progress and test results. This cannot be undone. Disable the user instead to keep the data.`
      ).withConfirm(() => this.doDelete(), 'Delete for good')
    );
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.user) {
      return;
    }
    this.userService.deleteUser(state.data.user.id, state.data.user.username).subscribe({
      next: deleted => {
        RouterTools.goToUsers(this.router);
        this.notificationService.show(Message.success('User deleted' + UserComponent.keycloakNote(deleted)));
      },
      error: error => {
        this.notificationService.show(Message.error(UserComponent.errorText(error, 'Failed to delete user')));
      }
    });
  }

  public withDisplayName(event: Event): void {
    this.state$.invoke(state => state.withDisplayName((event.target as HTMLInputElement).value));
  }

  public withPronouns(event: Event): void {
    this.state$.invoke(state => state.withPronouns((event.target as HTMLInputElement).value));
  }

  public withIsSkater(checked: boolean): void {
    this.state$.invoke(state => state.withIsSkater(checked));
  }

  public withIsContactSafe(checked: boolean): void {
    this.state$.invoke(state => state.withIsContactSafe(checked));
  }

  public withIsTrainer(checked: boolean): void {
    this.state$.invoke(state => state.withIsTrainer(checked));
  }

  public withIsBench(checked: boolean): void {
    this.state$.invoke(state => state.withIsBench(checked));
  }

  public withTenantToggle(tenantId: number, checked: boolean): void {
    this.state$.invoke(state => state.withTenantToggle(tenantId, checked));
  }

  public withCurrentTenantId(tenantId: number | null): void {
    this.state$.invoke(state => state.withCurrentTenantId(tenantId ?? null));
  }
}
