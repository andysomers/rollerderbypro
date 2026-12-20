import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin, of} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {DialogOptions} from '../../models/dialog-options';
import {Action} from '../../models/action';
import {
  APPLICATION_STATUS_TEXT,
  ApplicationStatus,
  Charter,
  ImportConflict,
  SheetImportResult,
  Official,
  OfficialApplication,
  PlannedGame,
  PlanningEvent,
  PlanningPosition
} from '../../models/planning/planning';
import {SelectInfo} from '../../models/select-info';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';

@Component({
  selector: 'app-planning-event',
  templateUrl: './planning-event.component.html',
  styleUrls: ['./planning-event.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, SelectComponent, CheckboxComponent]
})
export class PlanningEventComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  eventId?: number;
  event?: PlanningEvent;
  games: PlannedGame[] = [];
  charters: Charter[] = [];
  officials: Official[] = [];
  applications: OfficialApplication[] = [];
  positions: PlanningPosition[] = [];
  applyOfficialId?: number;
  applyPositions = new Set<string>();
  canEdit = false;
  loading = true;

  name = '';
  startDate = '';
  endDate = '';
  venue = '';
  notes = '';
  retentionWeeks = 2;
  sheetUrl = '';
  sheetTab = '';
  importing = false;
  importLines: string[] = [];
  importFailed = false;
  importConflicts: ImportConflict[] = [];
  chosenConflicts = new Set<number>();
  errors: Record<string, string> = {};

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId');
    });
    this.refresh();
  }

  get canSave(): boolean {
    const weeksValid = Number.isInteger(this.retentionWeeks) && this.retentionWeeks >= 0 && this.retentionWeeks <= 52;
    return this.canEdit && !!this.name.trim() && !!this.startDate && !!this.endDate && weeksValid;
  }

  public refresh(): void {
    const id = this.eventId;
    forkJoin([
      id ? this.planningService.getEvent(id) : of(undefined),
      id ? this.planningService.getGames(id) : of([]),
      id ? this.planningService.getCharters(id) : of([]),
      this.planningService.getEventActions(),
      id ? this.planningService.getOfficials() : of([]),
      id ? this.planningService.getApplications(id) : of([]),
      id ? this.planningService.getPositions() : of([])
    ]).subscribe({
      next: ([event, games, charters, actions, officials, applications, positions]) => {
        this.event = event;
        this.games = games;
        this.charters = charters;
        this.officials = officials;
        this.applications = applications;
        this.positions = positions;
        this.canEdit = actions.includes(Action.EDIT);
        if (event) {
          this.name = event.name;
          this.startDate = event.startDate;
          this.endDate = event.endDate;
          this.venue = event.venue;
          this.notes = event.notes;
          this.retentionWeeks = event.contactRetentionWeeks;
          this.sheetUrl = event.sheetUrl ?? '';
        }
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load event'));
        this.loading = false;
      }
    });
  }

  public set(field: 'name' | 'startDate' | 'endDate' | 'venue' | 'notes', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
    // A new event spans one day unless the end is chosen separately.
    if (field === 'startDate' && (!this.endDate || this.endDate < this.startDate)) {
      this.endDate = this.startDate;
    }
    this.updatePage();
  }

  public setRetention(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.retentionWeeks = value === '' ? NaN : Number(value);
    this.updatePage();
  }

  public save(): void {
    const body = {
      name: this.name.trim(),
      startDate: this.startDate,
      endDate: this.endDate,
      venue: this.venue,
      notes: this.notes,
      sheetUrl: this.sheetUrl.trim(),
      contactRetentionWeeks: this.retentionWeeks
    };
    const request = this.event ? this.planningService.updateEvent(this.event.id, body) : this.planningService.createEvent(body);
    request.subscribe({
      next: saved => {
        this.errors = {};
        if (this.event) {
          this.refresh();
        } else {
          RouterTools.goToPlanningEvent(this.router, saved.id);
        }
      },
      error: error => {
        this.errors = error?.error && typeof error.error === 'object' ? error.error : {};
        this.notificationService.show(Message.error(Object.values(this.errors)[0]?.toString() || 'Failed to save event'));
      }
    });
  }

  public delete(): void {
    this.dialogService.show(
      DialogOptions.create('Delete Event', 'Delete this event with its games and charters?').withConfirm(() => {
        if (!this.event) {
          return;
        }
        this.planningService.deleteEvent(this.event.id).subscribe({
          next: () => {
            this.notificationService.show(Message.success('Event deleted'));
            RouterTools.goToPlanning(this.router);
          },
          error: () => this.notificationService.show(Message.error('Failed to delete event'))
        });
      })
    );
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

  public importFromSheet(kind: 'officials' | 'rosters', applyFor: number[] = []): void {
    if (!this.event || this.importing) {
      return;
    }
    this.importing = true;
    this.importLines = [];
    this.importConflicts = [];
    this.chosenConflicts = new Set();
    const body = {eventId: this.event.id, sheetUrl: this.sheetUrl.trim(), tab: this.sheetTab.trim(), applyFor};
    this.planningService.importSheet(kind, body).subscribe({
      next: result => {
        this.importing = false;
        this.importConflicts = result.conflicts ?? [];
        this.importFailed = result.status !== 'ok';
        this.importLines = this.describeImport(kind, result);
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

  private describeImport(kind: 'officials' | 'rosters', result: SheetImportResult): string[] {
    if (result.status !== 'ok') {
      return [`Needs manual review: ${result.message ?? 'the sheet could not be read.'}`];
    }
    const lines =
      kind === 'officials'
        ? [
            `Imported from "${result.tab}": ${result.officialsCreated} new officials, ${result.officialsUpdated} updated, ` +
              `${(result.applicationsCreated ?? 0) + (result.applicationsUpdated ?? 0)} applications.`
          ]
        : [`Imported from "${result.tab}": ${result.chartersCreated} new charters, ${result.skatersAdded} skaters added.`];
    if (result.applicationsKept?.length) {
      lines.push(`Left as they are (withdrawn or not considered): ${result.applicationsKept.join(', ')}.`);
    }
    if (result.cvTextOnly?.length) {
      lines.push(`CV given as text, not a link: ${result.cvTextOnly.join(', ')}.`);
    }
    for (const skipped of result.skatersSkipped ?? []) {
      lines.push(`Not added (charter is full): ${skipped}`);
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
    this.importFromSheet('officials', [...this.chosenConflicts]);
  }

  public setSheet(field: 'sheetUrl' | 'sheetTab', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
  }

  public goToGame(id: number): void {
    RouterTools.goToPlanningGame(this.router, this.eventId!, id);
  }

  public goToCharter(id: number): void {
    RouterTools.goToPlanningCharter(this.router, this.eventId!, id);
  }

  private updatePage(): void {
    const hasEvent = !!this.event;
    this.pageService.invoke(page =>
      page
        .reset(this.event?.name || 'New Event')
        .withBackButton(() => RouterTools.goToPlanning(this.router))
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
            visible: this.canEdit && hasEvent,
            enabled: hasEvent,
            active: false,
            primary: false,
            onClick: () => this.delete()
          },
          {
            text: 'New Game',
            icon: 'add',
            visible: this.canEdit && hasEvent,
            enabled: true,
            active: false,
            primary: false,
            onClick: () => RouterTools.goToPlanningGame(this.router, this.eventId!, 'new')
          },
          {
            text: 'New Charter',
            icon: 'add',
            visible: this.canEdit && hasEvent,
            enabled: true,
            active: false,
            primary: false,
            onClick: () => RouterTools.goToPlanningCharter(this.router, this.eventId!, 'new')
          }
        ])
    );
  }
}
