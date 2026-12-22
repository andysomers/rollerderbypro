import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {PlanningOfficialPickerComponent} from '../planning-official-picker/planning-official-picker.component';
import {SelectComponent} from '../select/select.component';
import {SelectInfo} from '../../models/select-info';
import {EventCrew, EventCrewMember, Official, PlanningPosition} from '../../models/planning/planning';

/** The event crews: any number, renamable, with their members by position, heads and pinned people. Officials can be in several crews. */
@Component({
  selector: 'app-planning-crew-crews',
  templateUrl: './planning-crew-crews.component.html',
  styleUrls: ['./planning-crew-crews.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [PlanningOfficialPickerComponent, SelectComponent]
})
export class PlanningCrewCrewsComponent {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);

  @Input() eventId!: number;
  @Input() crews: EventCrew[] = [];
  @Input() officials: Official[] = [];
  @Input() positions: PlanningPosition[] = [];
  @Input() canEdit = false;
  @Output() changed = new EventEmitter<void>();

  newName = '';
  /** What is being typed into each crew's "add a member" row. */
  drafts: Record<number, {officialId?: number; position?: string}> = {};

  public onNewName(event: Event): void {
    this.newName = (event.target as HTMLInputElement).value;
  }

  public addCrew(): void {
    const name = this.newName.trim();
    if (name) {
      this.run(this.planningService.createEventCrew(this.eventId, name), () => (this.newName = ''));
    }
  }

  public rename(crew: EventCrew, event: Event): void {
    const name = (event.target as HTMLInputElement).value.trim();
    if (name && name !== crew.name) {
      this.run(this.planningService.updateEventCrew(crew.id, {name}));
    } else {
      (event.target as HTMLInputElement).value = crew.name;
    }
  }

  public removeCrew(crew: EventCrew): void {
    this.run(this.planningService.deleteEventCrew(crew.id));
  }

  public draft(crew: EventCrew): {officialId?: number; position?: string} {
    return (this.drafts[crew.id] ??= {});
  }

  public draftOfficial(crew: EventCrew): Official | undefined {
    return this.officials.find(o => o.id === this.draft(crew).officialId);
  }

  public setOfficial(crew: EventCrew, officialId: number): void {
    this.draft(crew).officialId = officialId;
  }

  public setPosition(crew: EventCrew, position: string | undefined): void {
    this.draft(crew).position = position || undefined;
  }

  get positionCodes(): string[] {
    return this.positions.map(p => p.code);
  }

  readonly renderPosition = (code: string | undefined): SelectInfo => SelectInfo.of([code ?? 'Position…']);

  public canAdd(crew: EventCrew): boolean {
    const draft = this.draft(crew);
    return !!draft.officialId && !!draft.position;
  }

  public addMember(crew: EventCrew): void {
    const draft = this.draft(crew);
    if (draft.officialId && draft.position) {
      this.run(
        this.planningService.createCrewMember({crewId: crew.id, officialId: draft.officialId, position: draft.position}),
        () => delete this.drafts[crew.id]
      );
    }
  }

  public removeMember(member: EventCrewMember): void {
    this.run(this.planningService.deleteCrewMember(member.id));
  }

  public toggleHead(member: EventCrewMember): void {
    this.run(this.planningService.updateCrewMember(member.id, {isHead: !member.isHead}));
  }

  public slotsOf(position: string): number[] {
    return Array.from({length: this.positions.find(p => p.code === position)?.slots ?? 0}, (_, i) => i + 1);
  }

  public setPin(member: EventCrewMember, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.run(this.planningService.updateCrewMember(member.id, {pinSlot: value ? Number(value) : null}));
  }

  private run(
    request: {subscribe: (observer: {next: () => void; error: (e: {error?: unknown}) => void}) => unknown},
    after?: () => void
  ): void {
    request.subscribe({
      next: () => {
        after?.();
        this.changed.emit();
      },
      error: error => {
        const body = error?.error;
        const first = body && typeof body === 'object' ? Object.values(body as Record<string, unknown>)[0] : undefined;
        this.notificationService.show(Message.error(first ? String(Array.isArray(first) ? first[0] : first) : 'Failed to save'));
      }
    });
  }
}
