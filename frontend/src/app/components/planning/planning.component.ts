import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {Router} from '@angular/router';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {Scope} from '../../models/scope';
import {PlanningEvent} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';

@Component({
  selector: 'app-planning',
  templateUrl: './planning.component.html',
  styleUrls: ['./planning.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent]
})
export class PlanningComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private sessionService = inject(SessionService);
  private pageService = inject(PageService);
  private router = inject(Router);

  events: PlanningEvent[] = [];
  loading = true;
  canWrite = false;
  query = '';

  constructor() {
    this.sessionService.hasScope(Scope.PLANNING_WRITE).subscribe(canWrite => {
      this.canWrite = canWrite;
      this.updatePage();
    });
  }

  ngOnInit(): void {
    this.updatePage();
    this.planningService.getEvents().subscribe({
      next: events => {
        this.events = events;
        this.loading = false;
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load events'));
        this.loading = false;
      }
    });
  }

  get filteredEvents(): PlanningEvent[] {
    const query = this.query.trim().toLowerCase();
    return this.events.filter(event => !query || event.name.toLowerCase().includes(query) || event.venue.toLowerCase().includes(query));
  }

  public search(query: string | undefined): void {
    this.query = query ?? '';
  }

  public goToEvent(id: number): void {
    RouterTools.goToPlanningEvent(this.router, id);
  }

  public newEvent(): void {
    RouterTools.goToPlanningEventNew(this.router);
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset('Planning')
        .withShowMenu(true)
        .withBackButton(() => RouterTools.goHome(this.router))
        .withSearch((query?: string) => this.search(query))
        .withActions([
          {
            text: 'Officials',
            icon: 'person',
            visible: true,
            enabled: true,
            active: false,
            primary: false,
            onClick: () => RouterTools.goToPlanningOfficials(this.router)
          },
          {
            text: 'New Event',
            icon: 'add',
            visible: this.canWrite,
            enabled: true,
            active: true,
            primary: true,
            onClick: () => this.newEvent()
          }
        ])
    );
  }
}
