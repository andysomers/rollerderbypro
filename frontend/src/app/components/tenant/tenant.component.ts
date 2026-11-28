import {Component, OnInit, ChangeDetectionStrategy} from "@angular/core";
import {StateSubject} from "../../tools/state.subject";
import {TenantState} from "./tenant.state";
import {TenantService, TenantPayload} from "../../services/tenant.service";
import {ActivatedRoute, Router} from "@angular/router";
import {NotificationService} from "../../services/notification.service";
import {RouterTools} from "../../tools/router.tools";
import {Message} from "../../models/message";
import {DialogOptions} from "../../models/dialog-options";
import {DialogService} from "../../services/dialog.service";
import {PageService} from "../../services/page.service";
import {THEME_PRESETS, ThemePreset, ThemeService} from "../../services/theme.service";

@Component({
    selector: 'app-tenant',
    templateUrl: './tenant.component.html',
    styleUrls: ['./tenant.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TenantComponent implements OnInit {

  state$: StateSubject<TenantState> = new StateSubject<TenantState>(TenantState.create());
  themePresets: ThemePreset[] = THEME_PRESETS;
  badgeBackground: string = '';
  badgeText: string = '';

  constructor(private tenantService: TenantService,
              private pageService: PageService,
              private themeService: ThemeService,
              private route: ActivatedRoute,
              private router: Router,
              private notificationService: NotificationService,
              private dialogService: DialogService) {
    this.state$.subscribe(state => {
      this.pageService.invoke(page => page.reset(state.data.tenant?.name || 'New Tenant')
        .withBackButton(() => RouterTools.goToTenants(this.router))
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
            text: 'Delete',
            icon: 'delete',
            visible: !!state.data.tenant?.id,
            enabled: state.canDelete,
            active: false,
            primary: false,
            onClick: () => this.delete()
          }
        ])
      );
      const badge = this.themeService.badgeColors(state.data.primaryColor);
      this.badgeBackground = badge.background;
      this.badgeText = badge.text;
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      const tenantId = RouterTools.toNumber(params, 'tenantId');
      this.state$.invoke(state => state.withQueryId(tenantId));
    });
    this.state$.get(state => state.data.tenantId).subscribe(() => {
      this.refresh();
    });
  }

  public refresh(): void {
    const state = this.state$.getValue();
    const tenantId = state.data.tenantId;
    if (!tenantId) {
      this.state$.invoke(state => state.refresh(undefined));
      return;
    }

    this.tenantService.getTenant(tenantId).subscribe({
      next: tenant => {
        this.state$.invoke(state => state.refresh(tenant));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load tenant'));
        this.state$.invoke(state => state.withLoading(false));
      }
    });
  }

  public save(): void {
    const state = this.state$.getValue();
    const payload: TenantPayload = {
      name: state.data.name,
      shortName: state.data.shortName,
      description: state.data.description,
      primaryColor: state.data.primaryColor,
      secondaryColor: state.data.secondaryColor,
      logoData: state.data.logoData,
    };

    if (!state.data.tenant) {
      this.tenantService.createTenant(payload).subscribe({
        next: tenant => {
          RouterTools.goToTenant(this.router, tenant.id);
        },
        error: () => {
          this.notificationService.show(Message.error('Failed to save tenant'));
        }
      });
      return;
    }

    this.tenantService.updateTenant(state.data.tenant.id, payload).subscribe({
      next: tenant => {
        this.state$.invoke(state => state.refresh(tenant));
        this.notificationService.show(Message.success('Tenant saved'));
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to save tenant'));
      }
    });
  }

  public delete(): void {
    this.dialogService.show(DialogOptions
      .create('Delete Tenant', 'Are you sure you want to delete this tenant?')
      .withConfirm(() => this.doDelete()));
  }

  private doDelete(): void {
    const state = this.state$.getValue();
    if (!state.data.tenant) {
      return;
    }
    this.tenantService.deleteTenant(state.data.tenant.id).subscribe({
      next: () => {
        RouterTools.goToTenants(this.router);
        this.notificationService.show(Message.success('Tenant deleted'));
      },
      error: (error) => {
        if (error.status === 409) {
          this.notificationService.show(Message.error('Cannot delete tenant that has linked resources'));
        } else {
          this.notificationService.show(Message.error('Failed to delete tenant'));
        }
      }
    });
  }

  public withName(event: any): void {
    this.state$.invoke(state => state.withName(event.target.value));
  }

  public withDescription(event: any): void {
    this.state$.invoke(state => state.withDescription(event.target.value));
  }

  public withShortName(event: any): void {
    this.state$.invoke(state => state.withShortName(event.target.value));
  }

  public selectThemeColor(color: string): void {
    const secondary = this.themeService.deriveSecondary(color);
    this.state$.invoke(state => state.withPrimaryColor(color, secondary));
  }

  public clearLogo(): void {
    this.state$.invoke(state => state.withLogoData(''));
    const fileInput = document.getElementById('tenant-logo') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  }

  public withLogo(event: any): void {
    const file: File | undefined = event?.target?.files?.[0];
    if (!file) {
      return;
    }

    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      this.notificationService.show(Message.error('Logo must be a PNG, JPG, or WEBP image'));
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const data = (reader.result || '') as string;
      this.state$.invoke(state => state.withLogoData(data));
    };
    reader.onerror = () => {
      this.notificationService.show(Message.error('Failed to read logo image'));
    };
    reader.readAsDataURL(file);
  }
}
