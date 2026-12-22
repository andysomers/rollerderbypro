import {ChangeDetectionStrategy, Component, ElementRef, EventEmitter, inject, Input, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {SelectInfo} from '../../models/select-info';
import {Official} from '../../models/planning/planning';
import {SelectComponent} from '../select/select.component';

/** Picks an official of the event (with search), or adds one by hand: a derby name is typed and the official is created and picked. */
@Component({
  selector: 'app-planning-official-picker',
  templateUrl: './planning-official-picker.component.html',
  styleUrls: ['./planning-official-picker.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SelectComponent]
})
export class PlanningOfficialPickerComponent {
  private planningService = inject(PlanningService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The event whose officials these are: someone added by hand becomes an official of this event. */
  @Input() eventId!: number;
  @Input() officials: Official[] = [];
  @Input() placeholder = 'Add official…';
  @Input() title = 'Choose an official';
  /** The official shown as the current choice (nothing: the placeholder). */
  @Input() selection?: Official;
  @Output() picked = new EventEmitter<number>();

  adding = false;
  name = '';
  error = '';

  readonly render = (official: Official | undefined): SelectInfo => SelectInfo.of([official ? official.derbyName : this.placeholder]);

  public onSelect(official: Official | undefined): void {
    if (official) {
      this.picked.emit(official.id);
    }
  }

  public startAdding(): void {
    this.adding = true;
    this.name = '';
    this.error = '';
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('[data-testid=hand-name]')?.focus());
  }

  public cancel(): void {
    this.adding = false;
    this.error = '';
  }

  public onName(event: Event): void {
    this.name = (event.target as HTMLInputElement).value;
  }

  public add(): void {
    const name = this.name.trim();
    if (!name) {
      return;
    }
    this.planningService.createOfficial(this.eventId, name).subscribe({
      next: official => {
        this.adding = false;
        this.picked.emit(official.id);
      },
      error: error => (this.error = errorText(error))
    });
  }
}

/** The first message of an error answer of the API. */
export function errorText(error: {error?: unknown} | undefined, fallback = 'Failed to add the official'): string {
  const body = error?.error;
  const first = body && typeof body === 'object' ? Object.values(body as Record<string, unknown>)[0] : undefined;
  return first ? String(Array.isArray(first) ? first[0] : first) : fallback;
}
