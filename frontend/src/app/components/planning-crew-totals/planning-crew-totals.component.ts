import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output} from '@angular/core';
import {CrewTotal} from '../../models/planning/planning';

/** Running totals per official: games worked, distinct positions and the positions they applied for. Hovering a row highlights their cells. */
@Component({
  selector: 'app-planning-crew-totals',
  templateUrl: './planning-crew-totals.component.html',
  styleUrls: ['./planning-crew-totals.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PlanningCrewTotalsComponent {
  @Input() totals: CrewTotal[] = [];
  @Input() hover?: string;
  /** The notes of the officials (by official id), shown under their name. */
  @Input() notes: Record<number, string> = {};
  @Input() canEdit = false;
  @Output() editNotes = new EventEmitter<number>();
  @Output() hoverChange = new EventEmitter<string | undefined>();

  public keyOf(total: CrewTotal): string {
    return total.officialId ? `id:${total.officialId}` : `name:${total.name.trim().toLowerCase()}`;
  }

  /** Planned officials first, then the applicants who are not planned yet. */
  get planned(): CrewTotal[] {
    return this.totals.filter(t => t.gamesWorked > 0);
  }

  get unplanned(): CrewTotal[] {
    return this.totals.filter(t => t.gamesWorked === 0);
  }

  public days(total: CrewTotal): string {
    return Object.entries(total.gamesPerDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, count]) => count)
      .join(' / ');
  }
}
