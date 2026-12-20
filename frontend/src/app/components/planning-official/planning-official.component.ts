import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {Scope} from '../../models/scope';
import {Official} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';

@Component({
  selector: 'app-planning-official',
  templateUrl: './planning-official.component.html',
  styleUrls: ['./planning-official.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent]
})
export class PlanningOfficialComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private sessionService = inject(SessionService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  officialId?: number;
  official?: Official;
  canEdit = false;
  loading = true;
  fields = {derbyName: '', pronouns: '', leagueName: '', cvUrl: '', notes: ''};
  errors: Record<string, string> = {};

  constructor() {
    this.sessionService.hasScope(Scope.PLANNING_WRITE).subscribe(canEdit => {
      this.canEdit = canEdit;
      this.updatePage();
    });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => (this.officialId = RouterTools.toNumber(params, 'officialId')));
    this.refresh();
  }

  get canSave(): boolean {
    return this.canEdit && !!this.fields.derbyName.trim();
  }

  public refresh(): void {
    if (!this.officialId) {
      this.loading = false;
      this.updatePage();
      return;
    }
    this.planningService.getOfficial(this.officialId).subscribe({
      next: official => {
        this.official = official;
        this.fields = {
          derbyName: official.derbyName,
          pronouns: official.pronouns,
          leagueName: official.leagueName,
          cvUrl: official.cvUrl,
          notes: official.notes
        };
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load official'));
        this.loading = false;
      }
    });
  }

  public set(field: keyof typeof this.fields, event: Event): void {
    this.fields = {...this.fields, [field]: (event.target as HTMLInputElement).value};
    this.updatePage();
  }

  public save(): void {
    const body = {...this.fields, derbyName: this.fields.derbyName.trim()};
    const request = this.official ? this.planningService.updateOfficial(this.official.id, body) : this.planningService.createOfficial(body);
    request.subscribe({
      next: saved => {
        this.errors = {};
        if (this.official) {
          this.refresh();
        } else {
          RouterTools.goToPlanningOfficial(this.router, saved.id);
        }
      },
      error: error => {
        this.errors = error?.error && typeof error.error === 'object' ? error.error : {};
        const first = Object.values(this.errors)[0];
        this.notificationService.show(Message.error((Array.isArray(first) ? first[0] : first) || 'Failed to save official'));
      }
    });
  }

  public error(field: string): string {
    const value: unknown = this.errors[field];
    return Array.isArray(value) ? value[0] : ((value as string) ?? '');
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create('Delete Official', 'Delete this official? Planned crews keep the name.').withConfirm(() => {
        if (!this.official) {
          return;
        }
        this.planningService.deleteOfficial(this.official.id).subscribe({
          next: () => {
            this.notificationService.show(Message.success('Official deleted'));
            RouterTools.goToPlanningOfficials(this.router);
          },
          error: () => this.notificationService.show(Message.error('Failed to delete official'))
        });
      })
    );
  }

  private updatePage(): void {
    const hasOfficial = !!this.official;
    this.pageService.invoke(page =>
      page
        .reset(this.official?.derbyName || (this.officialId ? 'Official' : 'New Official'))
        .withBackButton(() => RouterTools.goToPlanningOfficials(this.router))
        .withActions([
          {
            text: 'Save',
            icon: 'save',
            visible: this.canEdit,
            enabled: this.canSave,
            active: true,
            primary: true,
            onClick: () => this.save()
          },
          {
            text: 'Delete',
            icon: 'delete',
            visible: this.canEdit && hasOfficial,
            enabled: hasOfficial,
            active: false,
            primary: false,
            onClick: () => this.delete()
          }
        ])
    );
  }
}
