import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {Action} from '../../models/action';
import {
  APPLICATION_STATUS_TEXT,
  ApplicationStatus,
  ImportConflict,
  SheetImportResult,
  Official,
  OfficialApplication,
  PlanningEvent,
  PlanningPosition
} from '../../models/planning/planning';
import {SelectInfo} from '../../models/select-info';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';

/** The officials who applied for one event: their status, the positions they want, and the import from the master sheet. */
@Component({
  selector: 'app-planning-event-officials',
  templateUrl: './planning-event-officials.component.html',
  styleUrls: ['./planning-event-officials.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, SelectComponent, CheckboxComponent]
})
export class PlanningEventOfficialsComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  eventId!: number;
  event?: PlanningEvent;
  officials: Official[] = [];
  applications: OfficialApplication[] = [];
  positions: PlanningPosition[] = [];
  applyOfficialId?: number;
  applyPositions = new Set<string>();
  canEdit = false;
  loading = true;

  sheetUrl = '';
  sheetTab = '';
  importing = false;
  importLines: string[] = [];
  importFailed = false;
  importConflicts: ImportConflict[] = [];
  chosenConflicts = new Set<number>();

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
    });
    this.refresh();
  }

  public refresh(): void {
    forkJoin([
      this.planningService.getEvent(this.eventId),
      this.planningService.getEventActions(),
      this.planningService.getOfficials(),
      this.planningService.getApplications(this.eventId),
      this.planningService.getPositions()
    ]).subscribe({
      next: ([event, actions, officials, applications, positions]) => {
        this.event = event;
        this.sheetUrl = this.sheetUrl || (event.sheetUrl ?? '');
        this.canEdit = actions.includes(Action.EDIT);
        this.officials = officials;
        this.applications = applications;
        this.positions = positions;
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load the officials'));
        this.loading = false;
      }
    });
  }

  officialRenderer = (id: unknown) => SelectInfo.of([this.officials.find(o => o.id === id)?.derbyName ?? 'Choose an official']);

  get availableOfficialIds(): number[] {
    const applied = new Set(this.applications.map(a => a.officialId));
    return this.officials.filter(o => !applied.has(o.id)).map(o => o.id);
  }

  public officialName(id: number): string {
    return this.officials.find(o => o.id === id)?.derbyName ?? '?';
  }

  public positionNames(codes: string[]): string {
    return codes.join(', ');
  }

  public togglePosition(code: string, on: boolean): void {
    if (on) {
      this.applyPositions.add(code);
    } else {
      this.applyPositions.delete(code);
    }
  }

  public addApplication(): void {
    if (!this.event || !this.applyOfficialId) {
      return;
    }
    const codes = [...this.applyPositions];
    const kinds = new Set(this.positions.filter(p => codes.includes(p.code)).map(p => p.kind));
    this.planningService
      .createApplication({
        eventId: this.event.id,
        officialId: this.applyOfficialId,
        appliesSo: kinds.has('so'),
        appliesNso: kinds.has('nso'),
        positions: codes
      })
      .subscribe({
        next: () => {
          this.applyOfficialId = undefined;
          this.applyPositions = new Set();
          this.refresh();
        },
        error: () => this.notificationService.show(Message.error('Failed to add official'))
      });
  }

  readonly statuses: ApplicationStatus[] = ['active', 'withdrawn', 'not-considered'];
  statusRenderer = (status: unknown) => SelectInfo.of([APPLICATION_STATUS_TEXT[status as ApplicationStatus] ?? '']);

  public statusText(application: OfficialApplication): string {
    return APPLICATION_STATUS_TEXT[application.status] + (application.statusNote ? `: ${application.statusNote}` : '');
  }

  public setStatus(application: OfficialApplication, status: ApplicationStatus | undefined): void {
    if (!status || status === application.status) {
      return;
    }
    this.planningService.updateApplication(application.id, {status}).subscribe({
      next: updated => {
        this.applications = this.applications.map(a => (a.id === updated.id ? updated : a));
        if (updated.status !== 'active' && updated.crewCount > 0) {
          this.notificationService.show(
            Message.error(
              `${this.officialName(updated.officialId)} is still planned in ${updated.crewCount} crew place(s). Remove them there if needed.`
            )
          );
        }
      },
      error: () => this.notificationService.show(Message.error('Failed to change the status'))
    });
  }

  public setStatusNote(application: OfficialApplication, event: Event): void {
    const statusNote = (event.target as HTMLInputElement).value;
    this.planningService.updateApplication(application.id, {statusNote}).subscribe({
      next: updated => (this.applications = this.applications.map(a => (a.id === updated.id ? updated : a))),
      error: () => this.notificationService.show(Message.error('Failed to save the reason'))
    });
  }

  public removeApplication(id: number): void {
    this.planningService.deleteApplication(id).subscribe({
      next: () => this.refresh(),
      error: () => this.notificationService.show(Message.error('Failed to remove official'))
    });
  }

  public importFromSheet(applyFor: number[] = []): void {
    if (!this.event || this.importing) {
      return;
    }
    this.importing = true;
    this.importLines = [];
    this.importConflicts = [];
    this.chosenConflicts = new Set();
    const body = {eventId: this.event.id, sheetUrl: this.sheetUrl.trim(), tab: this.sheetTab.trim(), applyFor};
    this.planningService.importSheet('officials', body).subscribe({
      next: result => {
        this.importing = false;
        this.importConflicts = result.conflicts ?? [];
        this.importFailed = result.status !== 'ok';
        this.importLines = this.describeImport(result);
        if (!this.importFailed) {
          this.refresh();
        }
      },
      error: () => {
        this.importing = false;
        this.importFailed = true;
        this.importLines = ['The import failed. Try again later.'];
      }
    });
  }

  private describeImport(result: SheetImportResult): string[] {
    if (result.status !== 'ok') {
      return [`Needs manual review: ${result.message ?? 'the sheet could not be read.'}`];
    }
    const lines = [
      `Imported from "${result.tab}": ${result.officialsCreated} new officials, ${result.officialsUpdated} updated, ` +
        `${(result.applicationsCreated ?? 0) + (result.applicationsUpdated ?? 0)} applications.`
    ];
    if (result.applicationsKept?.length) {
      lines.push(`Left as they are (withdrawn or not considered): ${result.applicationsKept.join(', ')}.`);
    }
    if (result.cvTextOnly?.length) {
      lines.push(`CV given as text, not a link: ${result.cvTextOnly.join(', ')}.`);
    }
    return lines.concat(result.warnings ?? []);
  }

  /** What the sheet would change for an official who is already planned in a crew, e.g. "positions: HR, IPR -> IPR". */
  public describeConflict(conflict: ImportConflict): string {
    const show = (value: unknown) =>
      Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value || '-');
    return Object.keys(conflict.incoming)
      .map(
        field =>
          `${field}: ${show((conflict.current as Record<string, unknown>)[field])} → ${show((conflict.incoming as Record<string, unknown>)[field])}`
      )
      .join('; ');
  }

  public toggleConflict(id: number, on: boolean): void {
    if (on) {
      this.chosenConflicts.add(id);
    } else {
      this.chosenConflicts.delete(id);
    }
  }

  public applyChosenConflicts(): void {
    this.importFromSheet([...this.chosenConflicts]);
  }

  public setSheet(field: 'sheetUrl' | 'sheetTab', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset(this.event ? `${this.event.name}: officials` : 'Officials')
        .withBackButton(() => RouterTools.goToPlanningEvent(this.router, this.eventId))
        .withActions([])
    );
  }
}
