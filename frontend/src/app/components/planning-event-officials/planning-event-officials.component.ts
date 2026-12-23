import {ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {forkJoin} from 'rxjs';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {Action} from '../../models/action';
import {APPLICATION_STATUS_TEXT, ApplicationStatus, Official, OfficialApplication, PlanningEvent} from '../../models/planning/planning';
import {SelectInfo} from '../../models/select-info';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {SelectComponent} from '../select/select.component';

/** The officials who applied for one event: their status, the positions they want, and the import from the master sheet. */
@Component({
  selector: 'app-planning-event-officials',
  templateUrl: './planning-event-officials.component.html',
  styleUrls: ['./planning-event-officials.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, SelectComponent]
})
export class PlanningEventOfficialsComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  eventId!: number;
  event?: PlanningEvent;
  officials: Official[] = [];
  applications: OfficialApplication[] = [];
  canEdit = false;
  loading = true;

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
    });
    this.refresh();
  }

  public refresh(): void {
    forkJoin([
      this.planningService.getEvent(this.eventId),
      this.planningService.getEventActions(),
      this.planningService.getOfficials(this.eventId),
      this.planningService.getApplications(this.eventId)
    ]).subscribe({
      next: ([event, actions, officials, applications]) => {
        this.event = event;
        this.canEdit = actions.includes(Action.EDIT);
        this.officials = officials;
        this.applications = applications;
        this.loading = false;
        this.updatePage();
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load the officials'));
        this.loading = false;
      }
    });
  }

  /** Officials added by hand while planning the crew: they have no application. */
  get addedByHand(): Official[] {
    const applied = new Set(this.applications.map(a => a.officialId));
    return this.officials.filter(o => !applied.has(o.id));
  }

  public officialName(id: number): string {
    return this.officials.find(o => o.id === id)?.derbyName ?? '?';
  }

  public positionNames(codes: string[]): string {
    return codes.join(', ');
  }

  readonly statusTexts = APPLICATION_STATUS_TEXT;
  readonly statuses: ApplicationStatus[] = ['active', 'withdrawn', 'not-considered'];
  statusRenderer = (status: unknown) => SelectInfo.of([APPLICATION_STATUS_TEXT[status as ApplicationStatus] ?? '']);

  public statusText(application: OfficialApplication): string {
    return APPLICATION_STATUS_TEXT[application.status];
  }

  /** The notes dialog: opened when an official is withdrawn or not considered (status set) and from the official's name. */
  notesDialog?: {application: OfficialApplication; status?: ApplicationStatus; notes: string; experience: Record<string, boolean>};

  public setStatus(application: OfficialApplication, status: ApplicationStatus | undefined): void {
    if (!status || status === application.status) {
      return;
    }
    if (status === 'active') {
      this.saveStatus(application, {status});
    } else {
      this.notesDialog = {application, status, notes: application.statusNote, experience: this.experienceOf(application)};
      this.focusNotes();
    }
  }

  @HostListener('document:keydown.escape')
  public closeNotes(): void {
    this.notesDialog = undefined;
  }

  public openNotes(application: OfficialApplication): void {
    if (this.canEdit) {
      this.notesDialog = {application, notes: application.statusNote, experience: this.experienceOf(application)};
      this.focusNotes();
    }
  }

  private experienceOf(application: OfficialApplication): Record<string, boolean> {
    return {...this.officials.find(o => o.id === application.officialId)?.experience};
  }

  /** What is known about the official's experience in a position: yes, no, or empty (unknown). */
  public experienceValue(code: string): string {
    const known = this.notesDialog?.experience[code];
    return known === undefined ? '' : known ? 'yes' : 'no';
  }

  public onExperienceChange(code: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const experience = {...this.notesDialog!.experience};
    if (value === '') delete experience[code];
    else experience[code] = value === 'yes';
    this.notesDialog!.experience = experience;
  }

  private focusNotes(): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('[data-testid=status-note]')?.focus());
  }

  public onNotesInput(event: Event): void {
    this.notesDialog!.notes = (event.target as HTMLInputElement).value;
  }

  public saveNotes(): void {
    const {application, status, notes, experience} = this.notesDialog!;
    this.notesDialog = undefined;
    this.saveStatus(application, status ? {status, statusNote: notes.trim()} : {statusNote: notes.trim()});
    this.saveExperience(application.officialId, experience);
  }

  private saveExperience(officialId: number, experience: Record<string, boolean>): void {
    const official = this.officials.find(o => o.id === officialId);
    if (!official || JSON.stringify(official.experience ?? {}) === JSON.stringify(experience)) return;
    this.planningService.updateOfficial(officialId, {experience}).subscribe({
      next: updated => (this.officials = this.officials.map(o => (o.id === updated.id ? updated : o))),
      error: () => this.notificationService.show(Message.error('Failed to save the experience'))
    });
  }

  public removeNotes(): void {
    const {application} = this.notesDialog!;
    this.notesDialog = undefined;
    this.saveStatus(application, {statusNote: ''});
  }

  private saveStatus(application: OfficialApplication, changes: {status?: ApplicationStatus; statusNote?: string}): void {
    this.planningService.updateApplication(application.id, changes).subscribe({
      next: updated => {
        this.applications = this.applications.map(a => (a.id === updated.id ? updated : a));
        if (changes.status && updated.status !== 'active' && updated.crewCount > 0) {
          this.notificationService.show(
            Message.error(
              `${this.officialName(updated.officialId)} is still planned in ${updated.crewCount} crew place(s). Remove them there if needed.`
            )
          );
        }
      },
      error: () => this.notificationService.show(Message.error('Failed to save the status or notes'))
    });
  }

  public removeApplication(id: number): void {
    this.planningService.deleteApplication(id).subscribe({
      next: () => this.refresh(),
      error: () => this.notificationService.show(Message.error('Failed to remove official'))
    });
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset(this.event ? `${this.event.name}: officials` : 'Officials')
        .withBackButton(() => RouterTools.goToPlanningEvent(this.router, this.eventId))
        .withActions([])
    );
  }
}
