import {
  Component,
  ViewChild,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { RouterTools } from '../../tools/router.tools';
import { SessionService } from '../../services/session.service';
import { PageButton, PageState } from '../../models/page.state';
import { PageService } from '../../services/page.service';
import { Scope } from '../../models/scope';
import { Tab } from '../../models/tab';
import { ScreenService } from '../../services/screen.service';
import { SearchComponent } from '../search/search.component';
import { StateSubject } from '../../tools/state.subject';
import { TenantService } from '../../services/tenant.service';
import { Tenant } from '../../models/tenant';
import { ThemeService } from '../../services/theme.service';
import { NgTemplateOutlet, AsyncPipe } from '@angular/common';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-page',
  templateUrl: './page.component.html',
  styleUrls: ['./page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgTemplateOutlet, IconComponent, SearchComponent, AsyncPipe],
})
export class PageComponent {
  private router = inject(Router);
  private sessionService = inject(SessionService);
  private screenService = inject(ScreenService);
  private pageService = inject(PageService);
  private tenantService = inject(TenantService);
  private themeService = inject(ThemeService);

  @ViewChild('search1') searchField?: SearchComponent;
  @ViewChild('search2') searchField2?: SearchComponent;

  protected readonly Scope = Scope;

  page$: StateSubject<PageState>;
  tenantName: string = '';
  private tenants: Tenant[] = [];
  private hasSession = false;

  constructor() {
    const pageService = this.pageService;

    this.page$ = pageService.page$;
    this.sessionService.session$.subscribe((session) => {
      this.pageService.invoke((page) => page.withUserSession(session));
      if (session) {
        this.hasSession = true;
        this.loadTenants(session.currentTenantId);
      } else {
        this.tenants = [];
        this.tenantName = '';
        if (this.hasSession) {
          this.hasSession = false;
          this.themeService.reset();
        }
      }
    });
    this.screenService.size$.subscribe((size) => {
      this.pageService.invoke((page) => page.withScreenSize(size));
    });
    this.page$
      .get((page) => page.data.title)
      .subscribe(() => {
        this.searchField?.clear();
        this.searchField2?.clear();
      });
  }

  private loadTenants(currentTenantId: number | null): void {
    this.tenantService.getTenants().subscribe({
      next: (tenants) => {
        this.tenants = tenants;
        this.resolveTenantName(currentTenantId);
        this.resolveTheme(currentTenantId);
      },
      error: () => {
        this.tenantName = '';
        this.themeService.reset();
      },
    });
  }

  private resolveTenantName(currentTenantId: number | null): void {
    if (!currentTenantId) {
      this.tenantName = '';
      return;
    }
    const tenant = this.tenants.find((t) => t.id === currentTenantId);
    this.tenantName = tenant?.name || '';
  }

  private resolveTheme(currentTenantId: number | null): void {
    if (!currentTenantId) {
      this.themeService.reset();
      return;
    }
    const tenant = this.tenants.find((t) => t.id === currentTenantId);
    this.themeService.applyTenant(tenant);
  }

  public goHome(): void {
    RouterTools.goHome(this.router);
  }

  public goToProfile(): void {
    RouterTools.goToProfile(this.router);
  }

  public goBack(): void {
    const page = this.pageService.page;
    page.data.backButton?.onClick();
  }

  public goTo(path: string): void {
    this.router.navigate([path]);
  }

  public isPathActive(path: string): boolean {
    return this.router.url.startsWith(path);
  }

  public onTabClick(tab: Tab): void {
    if (tab.onClick && tab.enabled) {
      tab.onClick();
    }
  }

  public onButtonClick(button: PageButton) {
    if (button.onClick) {
      button.onClick();
    }
  }

  public onSearch(query: string | undefined): void {
    const page = this.pageService.page;
    if (!page.data.search) {
      return;
    }
    page.data.search(query);
  }
}
