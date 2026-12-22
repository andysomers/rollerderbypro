import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {EVENT_ROLES, EventRole, EventRoleCode, Official} from '../../models/planning/planning';

/** The roles of the whole event (tournament heads and stats), which are not places on one game's crew and never count as a game worked. */
@Component({
  selector: 'app-planning-crew-roles',
  templateUrl: './planning-crew-roles.component.html',
  styleUrls: ['./planning-crew-roles.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PlanningCrewRolesComponent {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);

  @Input() eventId!: number;
  @Input() roles: EventRole[] = [];
  @Input() officials: Official[] = [];
  @Input() canEdit = false;
  @Output() changed = new EventEmitter<void>();

  readonly definitions = EVENT_ROLES;

  public ofRole(code: EventRoleCode): EventRole[] {
    return this.roles.filter(r => r.role === code).sort((a, b) => a.slot - b.slot);
  }

  public add(code: EventRoleCode, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const officialId = Number(select.value);
    select.value = '';
    if (!officialId) {
      return;
    }
    this.planningService.createEventRole(this.eventId, code, officialId).subscribe({
      next: () => this.changed.emit(),
      error: error => this.notificationService.show(Message.error(this.message(error)))
    });
  }

  public remove(role: EventRole): void {
    this.planningService.deleteEventRole(role.id).subscribe({
      next: () => this.changed.emit(),
      error: () => this.notificationService.show(Message.error('Failed to remove the role'))
    });
  }

  private message(error: {error?: unknown}): string {
    const body = error?.error;
    const first = body && typeof body === 'object' ? Object.values(body as Record<string, unknown>)[0] : undefined;
    return first ? String(Array.isArray(first) ? first[0] : first) : 'Failed to set the role';
  }
}
