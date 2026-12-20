import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {Router} from '@angular/router';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {Scope} from '../../models/scope';
import {Official} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';

@Component({
  selector: 'app-planning-officials',
  templateUrl: './planning-officials.component.html',
  styleUrls: ['./planning-officials.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent]
})
export class PlanningOfficialsComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private sessionService = inject(SessionService);
  private pageService = inject(PageService);
  private router = inject(Router);

  officials: Official[] = [];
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
    this.planningService.getOfficials().subscribe({
      next: officials => {
        this.officials = officials;
        this.loading = false;
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load officials'));
        this.loading = false;
      }
    });
  }

  get filteredOfficials(): Official[] {
    const query = this.query.trim().toLowerCase();
    return this.officials.filter(o => !query || o.derbyName.toLowerCase().includes(query) || o.leagueName.toLowerCase().includes(query));
  }

  public goToOfficial(id: number): void {
    RouterTools.goToPlanningOfficial(this.router, id);
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset('Officials')
        .withBackButton(() => RouterTools.goToPlanning(this.router))
        .withSearch((query?: string) => (this.query = query ?? ''))
        .withActions([
          {
            text: 'New Official',
            icon: 'add',
            visible: this.canWrite,
            enabled: true,
            active: true,
            primary: true,
            onClick: () => RouterTools.goToPlanningOfficial(this.router, 'new')
          }
        ])
    );
  }
}
