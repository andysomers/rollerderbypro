import {Component, ChangeDetectionStrategy, OnInit, inject} from '@angular/core';
import {StateSubject} from '../../tools/state.subject';
import {NotificationService} from '../../services/notification.service';
import {Router} from '@angular/router';
import {Message} from '../../models/message';
import {UserService} from '../../services/user.service';
import {TenantService} from '../../services/tenant.service';
import {UsersState} from './users.state';
import {RouterTools} from '../../tools/router.tools';
import {PageService} from '../../services/page.service';
import {Tab} from '../../models/tab';
import {Tabs} from '../../models/tabs';
import {LoadingComponent} from '../loading/loading.component';
import {AsyncPipe} from '@angular/common';

@Component({
  selector: 'app-users',
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, AsyncPipe]
})
export class UsersComponent implements OnInit {
  private userService = inject(UserService);
  private tenantService = inject(TenantService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private router = inject(Router);

  state$: StateSubject<UsersState> = new StateSubject<UsersState>(UsersState.create());

  constructor() {
    this.pageService.invoke(page =>
      page
        .reset('Administration')
        .withShowMenu(true)
        .withBackButton(() => RouterTools.goHome(this.router))
        .withTabs(
          Tabs.of(
            [
              Tab.of('Users', true),
              Tab.of('Tenants', true, () => RouterTools.goToTenants(this.router)),
              Tab.of('Colors', true, () => RouterTools.goToColors(this.router)),
              Tab.of('Categories', true, () => RouterTools.goToCategories(this.router))
            ],
            0
          )
        )
        .withSearch((query?: string) => this.search(query))
        .withActions([
          {
            text: 'Sync with Keycloak',
            icon: 'refresh_auto',
            visible: true,
            enabled: true,
            active: false,
            primary: false,
            onClick: () => this.sync()
          }
        ])
    );
  }

  ngOnInit(): void {
    this.tenantService.getTenants().subscribe({next: tenants => this.state$.invoke(state => state.withTenants(tenants))});
    this.refresh();
  }

  public refresh(): void {
    this.userService.getUsers().subscribe({
      next: users => this.state$.invoke(state => state.refresh(users)),
      error: () => {
        this.notificationService.show(Message.error('Failed to load users'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  /** Disables the accounts whose Keycloak account was deleted or disabled there. */
  public sync(): void {
    this.userService.syncUsers().subscribe({
      next: result => {
        const count = result.disabled.length;
        this.notificationService.show(
          Message.success(count ? `Disabled ${count} user(s): ${result.disabled.join(', ')}` : 'Everyone is in line with Keycloak')
        );
        this.refresh();
      },
      error: error => this.notificationService.show(Message.error(error?.error?.error ?? 'Failed to sync with Keycloak'))
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke(state => state.withSearch(value));
  }

  public goToUser(userId: number): void {
    RouterTools.goToUser(this.router, userId);
  }
}
