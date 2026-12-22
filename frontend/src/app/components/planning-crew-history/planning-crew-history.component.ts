import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {CrewChange} from '../../models/planning/planning';

/** The change history of the event, newest first, with undo for the changes to crew places. */
@Component({
  selector: 'app-planning-crew-history',
  templateUrl: './planning-crew-history.component.html',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PlanningCrewHistoryComponent {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);

  @Input() changes: CrewChange[] = [];
  @Input() canEdit = false;
  @Output() changed = new EventEmitter<void>();

  get newestFirst(): CrewChange[] {
    return [...this.changes].reverse();
  }

  public time(change: CrewChange): string {
    return change.at
      ? new Date(change.at).toLocaleString([], {weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit'})
      : '';
  }

  public revert(change: CrewChange): void {
    this.planningService.revertChange(change.id).subscribe({
      next: () => this.changed.emit(),
      error: error => {
        this.notificationService.show(Message.error(error?.error?.message ?? error?.error?.error ?? 'Failed to undo this change'));
        this.changed.emit();
      }
    });
  }
}
