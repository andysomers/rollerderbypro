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
import {Charter, PlannedGame, PlanningEvent} from '../../models/planning/planning';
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
          {text: 'Save', icon: 'save', visible: this.canEdit, enabled: this.canSave, active: true, primary: true, onClick: () => this.save()},
          {text: 'Delete', icon: 'delete', visible: this.canEdit && hasEvent, enabled: hasEvent, active: false, primary: false, onClick: () => this.delete()},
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
