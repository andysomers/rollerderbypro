import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { ProfileState } from './profile.state';
import { UserService } from '../../services/user.service';
import { NotificationService } from '../../services/notification.service';
import { Message } from '../../models/message';
import { UserPayload } from '../../models/user-payload';
import { User } from '../../models/user';
import { StateSubject } from '../../tools/state.subject';
import { PageService } from '../../services/page.service';
import { Router } from '@angular/router';
import { RouterTools } from '../../tools/router.tools';
import { SessionService } from '../../services/session.service';
import { TenantService } from '../../services/tenant.service';
import { SelectInfo } from '../../models/select-info';
import { Tenant } from '../../models/tenant';
import { LoadingComponent } from '../loading/loading.component';
import { IconComponent } from '../icon/icon.component';
import { CheckboxComponent } from '../checkbox/checkbox.component';
import { SelectComponent } from '../select/select.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    LoadingComponent,
    IconComponent,
    CheckboxComponent,
    SelectComponent,
    AsyncPipe,
  ],
})
export class ProfileComponent implements OnInit {
  private userService = inject(UserService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private sessionService = inject(SessionService);
  private tenantService = inject(TenantService);
  private router = inject(Router);

  state$: StateSubject<ProfileState> = new StateSubject<ProfileState>(
    ProfileState.create(),
  );
  tenantIdValues: number[] = [];

  tenantRenderer = (value: unknown) => {
    if (!value) {
      return SelectInfo.of(['No tenant']);
    }
    const tenant = this.state$
      .getValue()
      .data.tenants.find((t: Tenant) => t.id === value);
    return SelectInfo.of([tenant?.name || 'Unknown']);
  };

  constructor() {
    this.state$.subscribe((state) => {
      this.pageService.invoke((page) =>
        page
          .reset(page.data.session?.displayName || 'Profile')
          .withBackButton(() => RouterTools.goHome(this.router))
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
              text: 'Logout',
              icon: 'logout',
              visible: true,
              enabled: true,
              active: false,
              primary: false,
              onClick: () => this.logout(),
            },
          ]),
      );
    });
  }

  ngOnInit(): void {
    this.refresh();
    this.loadTenants();
  }

  private loadTenants(): void {
    const session = this.sessionService.session;
    if (!session || !session.tenantIds || session.tenantIds.length <= 1) {
      return;
    }
    this.tenantService.getTenants().subscribe({
      next: (tenants) => {
        const userTenants = tenants.filter((t) =>
          session.tenantIds.includes(t.id),
        );
        this.tenantIdValues = userTenants.map((t) => t.id);
        this.state$.invoke((state) => state.withTenants(userTenants));
      },
    });
  }

  public refresh(): void {
    this.userService.getCurrentUser().subscribe({
      next: (user) => this.withRefresh(user),
      error: () => {
        this.notificationService.show(
          Message.error('Failed to load user profile'),
        );
        this.state$.invoke((state) => state.withLoading(false));
      },
    });
  }

  public manageAccount(): void {
    this.sessionService.manageAccount();
  }

  private logout(): void {
    this.sessionService.logout();
  }

  public save(): void {
    const state = this.state$.getValue();
    const tenantChanged =
      state.data.currentTenantId !== state.data.originalTenantId;
    const user: UserPayload = {
      displayName: state.data.displayName,
      pronouns: state.data.pronouns,
      currentTenantId: tenantChanged ? state.data.currentTenantId : undefined,
      derbyNumbers: state.changedDerbyNumbers,
    };
    this.userService.postCurrentUser(user).subscribe({
      next: (user) => {
        this.withRefresh(user);
        this.notificationService.show(Message.success('User profile saved'));
      },
      error: () => {
        this.notificationService.show(
          Message.error('Failed to save user profile'),
        );
      },
    });
  }

  public withDisplayName(event: Event): void {
    this.state$.invoke((state) => state.withDisplayName((event.target as HTMLInputElement).value));
  }

  public withPronouns(event: Event): void {
    this.state$.invoke((state) => state.withPronouns((event.target as HTMLInputElement).value));
  }

  public withDerbyNumber(event: Event): void {
    this.state$.invoke((state) => state.withDerbyNumber((event.target as HTMLInputElement).value));
  }

  public withDerbyNumberForAll(checked: boolean): void {
    this.state$.invoke((state) => state.withDerbyNumberForAll(checked));
  }

  public withCurrentTenant(tenantId: number | null): void {
    this.state$.invoke((state) => state.withCurrentTenantId(tenantId ?? null));
  }

  public withRefresh(user: User): void {
    this.state$.invoke((state) => state.refresh(user));
  }
}
