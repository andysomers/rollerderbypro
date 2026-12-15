import {Component, ViewChild, ChangeDetectionStrategy, inject} from '@angular/core';
import {Router} from '@angular/router';
import {RouterTools} from '../../tools/router.tools';
import {SessionService} from '../../services/session.service';
import {PageButton, PageState} from '../../models/page.state';
import {PageService} from '../../services/page.service';
import {Scope} from '../../models/scope';
import {Tab} from '../../models/tab';
import {ScreenService} from '../../services/screen.service';
import {SearchComponent} from '../search/search.component';
import {StateSubject} from '../../tools/state.subject';
import {TenantService} from '../../services/tenant.service';
import {Tenant} from '../../models/tenant';
import {ThemeService} from '../../services/theme.service';
import {UserService} from '../../services/user.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {SelectInfo} from '../../models/select-info';
import {SelectComponent} from '../select/select.component';
import {switchMap} from 'rxjs';
import {NgTemplateOutlet, AsyncPipe} from '@angular/common';
import {IconComponent} from '../icon/icon.component';

@Component({
  selector: 'app-page',
  templateUrl: './page.component.html',
  styleUrls: ['./page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgTemplateOutlet, IconComponent, SearchComponent, SelectComponent, AsyncPipe]
})
export class PageComponent {
  private router = inject(Router);
  private sessionService = inject(SessionService);
  private screenService = inject(ScreenService);
  private pageService = inject(PageService);
  private tenantService = inject(TenantService);
  private themeService = inject(ThemeService);
  private userService = inject(UserService);
  private notificationService = inject(NotificationService);

  @ViewChild('search1') searchField?: SearchComponent;
  @ViewChild('search2') searchField2?: SearchComponent;
  @ViewChild('leagueSelect') leagueSelect?: SelectComponent;

  protected readonly Scope = Scope;

  page$: StateSubject<PageState>;
  tenantName: string = '';
  private tenants: Tenant[] = [];
  availableTenants: Tenant[] = [];
  tenantIdValues: number[] = [];
  currentTenantId: number | null = null;
  switchingTenant = false;
  /** Explains the empty pages of someone without an active league; empty when there is nothing to explain. */
  leagueNotice = '';
  tenantRenderer = (value: unknown) => SelectInfo.of([this.tenants.find(t => t.id === value)?.name || 'Unknown']);
  private hasSession = false;

  constructor() {
    const pageService = this.pageService;

    this.page$ = pageService.page$;
    this.sessionService.session$.subscribe(session => {
      this.pageService.invoke(page => page.withUserSession(session));
      this.leagueNotice = PageComponent.noticeFor(session);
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
    this.screenService.size$.subscribe(size => {
      this.pageService.invoke(page => page.withScreenSize(size));
    });
    this.page$
      .get(page => page.data.title)
      .subscribe(() => {
        this.searchField?.clear();
        this.searchField2?.clear();
      });
  }

  private static noticeFor(session: {tenantIds?: number[]; currentTenantId?: number | null} | undefined): string {
    if (!session || session.currentTenantId) {
      return '';
    }
    return (session.tenantIds ?? []).length > 1
      ? 'No league is selected. Pick one in the league menu at the top to see its courses, tests and games.'
      : 'You are not in a league yet. Ask an administrator to add you to one.';
  }

  private loadTenants(currentTenantId: number | null): void {
    this.tenantService.getTenants().subscribe({
      next: tenants => {
        this.tenants = tenants;
        this.currentTenantId = currentTenantId;
        this.availableTenants = tenants.filter(t => (this.sessionService.session?.tenantIds ?? []).includes(t.id));
        this.tenantIdValues = this.availableTenants.map(t => t.id);
        this.resolveTenantName(currentTenantId);
        this.resolveTheme(currentTenantId);
      },
      error: () => {
        this.tenantName = '';
        this.availableTenants = [];
        this.tenantIdValues = [];
        this.themeService.reset();
      }
    });
  }

  public get canSwitchLeague(): boolean {
    return this.availableTenants.length > 1;
  }

  public openLeagueSelector(): void {
    if (!this.switchingTenant && this.canSwitchLeague) {
      this.leagueSelect?.showDialog();
    }
  }

  public changeLeague(value: unknown): void {
    const nextId = Number(value);
    if (!Number.isFinite(nextId) || nextId === this.currentTenantId || this.switchingTenant) {
      return;
    }
    this.switchingTenant = true;
    this.userService
      .setCurrentTenant(nextId)
      .pipe(
        switchMap(user => {
          const id = user.currentTenantId ?? nextId;
          this.sessionService.withCurrentTenant(id);
          return this.sessionService.refreshToken();
        })
      )
      .subscribe({
        next: refreshed => {
          this.switchingTenant = false;
          if (!refreshed) {
            this.notificationService.show(Message.error('Failed to change current league'));
            return;
          }
          // Go to the home page: a detail page of the old league may not exist in the new one.
          if (this.router.url.startsWith('/home')) {
            this.router.navigateByUrl('/', {skipLocationChange: true}).then(() => this.router.navigateByUrl('/home'));
          } else {
            this.router.navigateByUrl('/home');
          }
        },
        error: () => {
          this.switchingTenant = false;
          this.notificationService.show(Message.error('Failed to change current league'));
        }
      });
  }

  private resolveTenantName(currentTenantId: number | null): void {
    if (!currentTenantId) {
      this.tenantName = '';
      return;
    }
    const tenant = this.tenants.find(t => t.id === currentTenantId);
    this.tenantName = tenant?.name || '';
  }

  private resolveTheme(currentTenantId: number | null): void {
    if (!currentTenantId) {
      this.themeService.reset();
      return;
    }
    const tenant = this.tenants.find(t => t.id === currentTenantId);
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
