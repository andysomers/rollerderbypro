import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { StateSubject } from '../../tools/state.subject';
import { UserState } from './user.state';
import { UserService } from '../../services/user.service';
import { SessionService } from '../../services/session.service';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationService } from '../../services/notification.service';
import { RouterTools } from '../../tools/router.tools';
import { Message } from '../../models/message';
import { DialogOptions } from '../../models/dialog-options';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { TenantService } from '../../services/tenant.service';
import { SelectInfo } from '../../models/select-info';
import { Tenant } from '../../models/tenant';
import { LoadingComponent } from '../loading/loading.component';
import { NgTemplateOutlet, AsyncPipe } from '@angular/common';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { SelectComponent } from '../select/select.component';

@Component({
  selector: 'app-user',
  templateUrl: './user.component.html',
  styleUrls: ['./user.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    NgTemplateOutlet,
    CheckboxComponent,
    SelectComponent,
    AsyncPipe,
  ],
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

  state$: StateSubject<UserState> = new StateSubject<UserState>(
    UserState.create(),
  );
  selectedTenantIdValues: number[] = [];

  currentTenantRenderer = (value: unknown) => {
    if (!value) {
      return SelectInfo.of(['No tenant']);
    }
    const tenant = this.state$
      .getValue()
      .data.allTenants.find((t: Tenant) => t.id === value);
    return SelectInfo.of([tenant?.name || 'Unknown']);
  };

  constructor() {
    this.state$.subscribe((state) => {
      this.selectedTenantIdValues = state.selectedTenantObjects.map(
        (t) => t.id,
      );
      this.pageService.invoke((page) =>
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
              onClick: () => this.save(),
            },
            {
              text: 'Delete',
              icon: 'delete',
              visible: !!state.data.user?.id,
              enabled: state.canDelete,
              active: false,
              primary: false,
              onClick: () => this.delete(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    this.loadTenants();
    RouterTools.observeParamMap(this.route, (params) => {
      const userId = RouterTools.toNumber(params, 'userId');
      this.state$.invoke((state) => state.withQueryId(userId));
    });
    this.state$
      .get((state) => state.data.userId)
      .subscribe(() => {
        this.refresh();
      });
  }

  private loadTenants(): void {
    const defaultTenantId =
      this.sessionService.session?.currentTenantId ?? null;
    this.tenantService.getTenants().subscribe({
      next: (tenants) => {
        this.state$.invoke((state) =>
          state.withAllTenants(tenants, defaultTenantId),
        );
      },
    });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const userId = state.data.userId;
    if (!userId) {
      this.state$.invoke((state) => state.refresh(undefined));
      return;
    }

    this.userService.getUser(userId).subscribe({
      next: (user) => {
        this.state$.invoke((state) => state.refresh(user));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load user'));
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public save(): void {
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
      currentTenantId: state.data.currentTenantId,
    };
    this.userService.updateUser(state.data.user.id, updatedUser).subscribe({
      next: (user) => {
        this.state$.invoke((state) => state.refresh(user));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to save user'));
      },
    });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create(
        'Delete User',
        'Are you sure you want to delete this user?',
      ).withConfirm(() => this.doDelete()),
    );
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.user) {
      return;
    }
    this.userService.deleteUser(state.data.user.id).subscribe({
      next: () => {
        RouterTools.goToUsers(this.router);
        this.notificationService.show(Message.success('User deleted'));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to delete user'));
      },
    });
  }

  public withDisplayName(event: Event): void {
    this.state$.invoke((state) => state.withDisplayName((event.target as HTMLInputElement).value));
  }

  public withPronouns(event: Event): void {
    this.state$.invoke((state) => state.withPronouns((event.target as HTMLInputElement).value));
  }

  public withIsSkater(checked: boolean): void {
    this.state$.invoke((state) => state.withIsSkater(checked));
  }

  public withIsContactSafe(checked: boolean): void {
    this.state$.invoke((state) => state.withIsContactSafe(checked));
  }

  public withIsTrainer(checked: boolean): void {
    this.state$.invoke((state) => state.withIsTrainer(checked));
  }

  public withIsBench(checked: boolean): void {
    this.state$.invoke((state) => state.withIsBench(checked));
  }

  public withTenantToggle(tenantId: number, checked: boolean): void {
    this.state$.invoke((state) => state.withTenantToggle(tenantId, checked));
  }

  public withCurrentTenantId(tenantId: number | null): void {
    this.state$.invoke((state) => state.withCurrentTenantId(tenantId ?? null));
  }
}
