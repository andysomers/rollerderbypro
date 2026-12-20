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
import {Charter, SheetImportResult, PlannedGame, PlanningEvent} from '../../models/planning/planning';
import {toLocalInput} from '../planning-game/planning-game.component';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';

@Component({
  selector: 'app-planning-event',
  templateUrl: './planning-event.component.html',
  styleUrls: ['./planning-event.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent]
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
      this.planningService.getEventActions()
    ]).subscribe({
      next: ([event, games, charters, actions]) => {
        this.event = event;
        this.games = games;
        this.charters = charters;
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

  public importCharters(): void {
    if (!this.event || this.importing) {
      return;
    }
    this.importing = true;
    this.importLines = [];
    const body = {eventId: this.event.id, sheetUrl: this.sheetUrl.trim(), tab: this.sheetTab.trim(), applyFor: []};
    this.planningService.importSheet('rosters', body).subscribe({
      next: result => {
        this.importing = false;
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
    const lines = [`Imported from "${result.tab}": ${result.chartersCreated} new charters, ${result.skatersAdded} skaters added.`];
    for (const skipped of result.skatersSkipped ?? []) {
      lines.push(`Not added (charter is full): ${skipped}`);
    }
    return lines.concat(result.warnings ?? []);
  }

  public setSheet(field: 'sheetUrl' | 'sheetTab', event: Event): void {
    this[field] = (event.target as HTMLInputElement).value;
  }

  /** The games of each day of the event (plus any day a game was moved to), in date order. */
  get days(): {date: string; games: PlannedGame[]}[] {
    const local = (iso: string) => toLocalInput(iso).substring(0, 10);
    const dates = new Set<string>(this.games.map(g => local(g.startTime)));
    for (let day = new Date(`${this.event?.startDate}T12:00:00`); this.event && day <= new Date(`${this.event.endDate}T12:00:00`);) {
      dates.add(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`);
      day = new Date(day.getTime() + 24 * 3600 * 1000);
    }
    return [...dates].sort().map(date => ({date, games: this.games.filter(g => local(g.startTime) === date)}));
  }

  get multiDay(): boolean {
    return this.days.length > 1;
  }

  public addGame(date?: string): void {
    RouterTools.goToPlanningGame(this.router, this.eventId!, 'new', date);
  }

  public goToGame(id: number): void {
    RouterTools.goToPlanningGame(this.router, this.eventId!, id);
  }

  public goToOfficials(): void {
    RouterTools.goToPlanningEventOfficials(this.router, this.eventId!);
  }

  public goToCharter(id: number): void {
    RouterTools.goToPlanningCharter(this.router, this.eventId!, id);
  }

  private updatePage(): void {
    const hasEvent = !!this.event;
    this.pageService.invoke(page =>
      page
        .reset(this.event?.name || (this.eventId ? 'Event' : 'New Event'))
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
            onClick: () => this.addGame()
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
