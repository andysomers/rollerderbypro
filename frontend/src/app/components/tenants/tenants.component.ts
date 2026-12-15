import {Component, ChangeDetectionStrategy, OnInit, inject} from '@angular/core';
import {StateSubject} from '../../tools/state.subject';
import {NotificationService} from '../../services/notification.service';
import {Router} from '@angular/router';
import {Message} from '../../models/message';
import {TenantService} from '../../services/tenant.service';
import {TenantsState} from './tenants.state';
import {RouterTools} from '../../tools/router.tools';
import {PageService} from '../../services/page.service';
import {Tab} from '../../models/tab';
import {Tabs} from '../../models/tabs';
import {LoadingComponent} from '../loading/loading.component';
import {AsyncPipe} from '@angular/common';

@Component({
  selector: 'app-tenants',
  templateUrl: './tenants.component.html',
  styleUrls: ['./tenants.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, AsyncPipe]
})
export class TenantsComponent implements OnInit {
  private tenantService = inject(TenantService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private router = inject(Router);

  state$: StateSubject<TenantsState> = new StateSubject<TenantsState>(TenantsState.create());

  constructor() {
    this.pageService.invoke(page =>
      page
        .reset('Administration')
        .withShowMenu(true)
        .withBackButton(() => RouterTools.goHome(this.router))
        .withTabs(
          Tabs.of(
            [
              Tab.of('Users', true, () => RouterTools.goToUsers(this.router)),
              Tab.of('Tenants', true),
              Tab.of('Colors', true, () => RouterTools.goToColors(this.router)),
              Tab.of('Categories', true, () => RouterTools.goToCategories(this.router))
            ],
            1
          )
        )
        .withSearch((query?: string) => this.search(query))
        .withActions([
          {
            text: 'Add Tenant',
            icon: 'add',
            visible: true,
            enabled: true,
            active: true,
            primary: true,
            onClick: () => this.newTenant()
          }
        ])
    );
  }

  ngOnInit(): void {
    this.refresh();
  }

  public refresh(): void {
    this.tenantService.getTenants().subscribe({
      next: tenants => this.state$.invoke(state => state.refresh(tenants)),
      error: () => {
        this.notificationService.show(Message.error('Failed to load tenants'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  public search(value: string | undefined): void {
    this.state$.invoke(state => state.withSearch(value));
  }

  public goToTenant(tenantId: number): void {
    RouterTools.goToTenant(this.router, tenantId);
  }

  public newTenant(): void {
    RouterTools.goToTenantNew(this.router);
  }
}
