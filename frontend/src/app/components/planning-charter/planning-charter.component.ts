import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router} from '@angular/router';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {SessionService} from '../../services/session.service';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {Scope} from '../../models/scope';
import {Charter, charterLabel, MAX_CHARTER_SKATERS} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';

@Component({
  selector: 'app-planning-charter',
  templateUrl: './planning-charter.component.html',
  styleUrls: ['./planning-charter.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent]
})
export class PlanningCharterComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private sessionService = inject(SessionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly maxSkaters = MAX_CHARTER_SKATERS;
  eventId!: number;
  charterId?: number;
  charter?: Charter;
  canEdit = false;
  loading = true;

  teamName = '';
  leagueName = '';
  errors: Record<string, string> = {};

  newName = '';
  newNumber = '';
  newPronouns = '';

  constructor() {
    this.sessionService
      .hasScope(Scope.PLANNING_WRITE)
      .pipe(takeUntilDestroyed())
      .subscribe(canEdit => {
        this.canEdit = canEdit;
        this.updatePage();
      });
  }

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
      this.charterId = RouterTools.toNumber(params, 'charterId');
    });
    this.refresh();
  }

  get canSave(): boolean {
    return this.canEdit && !!this.teamName.trim();
  }

  get canAddSkater(): boolean {
    return this.canEdit && !!this.charter && !!this.newName.trim() && this.charter.skaters.length < this.maxSkaters;
  }

  public refresh(): void {
    if (!this.charterId) {
      this.loading = false;
      this.updatePage();
      return;
    }
    this.planningService.getCharter(this.charterId).subscribe({
      next: charter => {
        this.charter = charter;
        this.teamName = charter.teamName;
        this.leagueName = charter.leagueName;
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load charter'));
        this.loading = false;
      }
    });
  }

  public setText(field: 'teamName' | 'leagueName' | 'newName' | 'newNumber' | 'newPronouns', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
    this.updatePage();
  }

  public save(): void {
    const body = {eventId: this.eventId, teamName: this.teamName.trim(), leagueName: this.leagueName.trim()};
    const request = this.charter ? this.planningService.updateCharter(this.charter.id, body) : this.planningService.createCharter(body);
    request.subscribe({
      next: saved => {
        this.errors = {};
        if (this.charter) {
          this.refresh();
        } else {
          RouterTools.goToPlanningCharter(this.router, this.eventId, saved.id);
        }
      },
      error: error => {
        this.errors = error?.error && typeof error.error === 'object' ? error.error : {};
        this.notificationService.show(Message.error(Object.values(this.errors)[0]?.toString() || 'Failed to save charter'));
      }
    });
  }

  public addSkater(): void {
    if (!this.charter || !this.canAddSkater) {
      return;
    }
    const body = {
      charterId: this.charter.id,
      derbyName: this.newName.trim(),
      derbyNumber: this.newNumber.trim(),
      pronouns: this.newPronouns.trim()
    };
    this.planningService.createCharterSkater(body).subscribe({
      next: () => {
        this.newName = this.newNumber = this.newPronouns = '';
        this.refresh();
      },
      error: error =>
        this.notificationService.show(Message.error(Object.values(error?.error ?? {})[0]?.toString() || 'Failed to add skater'))
    });
  }

  public toggleCaptain(skaterId: number, isCaptain: boolean): void {
    this.planningService.updateCharterSkater(skaterId, {isCaptain}).subscribe({
      next: () => this.refresh(),
      error: () => this.notificationService.show(Message.error('Failed to update skater'))
    });
  }

  public removeSkater(skaterId: number): void {
    this.planningService.deleteCharterSkater(skaterId).subscribe({
      next: () => this.refresh(),
      error: () => this.notificationService.show(Message.error('Failed to remove skater'))
    });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create('Delete Charter', 'Delete this charter and its skaters? Games using it keep the team name.').withConfirm(() => {
        if (!this.charter) {
          return;
        }
        this.planningService.deleteCharter(this.charter.id).subscribe({
          next: () => {
            this.notificationService.show(Message.success('Charter deleted'));
            RouterTools.goToPlanningEvent(this.router, this.eventId);
          },
          error: () => this.notificationService.show(Message.error('Failed to delete charter'))
        });
      })
    );
  }

  private updatePage(): void {
    const hasCharter = !!this.charter;
    this.pageService.invoke(page =>
      page
        .reset((this.charter ? charterLabel(this.charter) : '') || (this.charterId ? 'Charter' : 'New Charter'))
        .withBackButton(() => RouterTools.goToPlanningEvent(this.router, this.eventId))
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
            visible: this.canEdit && hasCharter,
            enabled: hasCharter,
            active: false,
            primary: false,
            onClick: () => this.delete()
          }
        ])
    );
  }
}
