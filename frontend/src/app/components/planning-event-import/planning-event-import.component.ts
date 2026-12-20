import {ChangeDetectionStrategy, Component, inject, OnInit} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {PlanningService} from '../../services/planning.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';
import {NotificationService} from '../../services/notification.service';
import {ImportConflict, ImportPreviewItem, PlanningEvent, SheetImportResult} from '../../models/planning/planning';
import {RouterTools} from '../../tools/router.tools';
import {LoadingComponent} from '../loading/loading.component';
import {IconComponent} from '../icon/icon.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';

const KIND_TEXT = {officials: 'Officials', rosters: 'Team rosters', igrf: 'Game report (IGRF)'};

/** One place to import everything from the event's public Google Sheet: it shows what each tab holds, then imports what is ticked. */
@Component({
  selector: 'app-planning-event-import',
  templateUrl: './planning-event-import.component.html',
  styleUrls: ['./planning-event-import.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [LoadingComponent, IconComponent, CheckboxComponent]
})
export class PlanningEventImportComponent implements OnInit {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);
  private pageService = inject(PageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  eventId!: number;
  event?: PlanningEvent;
  loading = true;
  sheetUrl = '';
  checking = false;
  importing = false;
  message = '';
  items: ImportPreviewItem[] = [];
  chosen = new Set<string>();
  lines: string[] = [];
  failed = false;
  conflicts: ImportConflict[] = [];
  chosenConflicts = new Set<number>();

  ngOnInit(): void {
    RouterTools.observeParamMap(this.route, params => {
      this.eventId = RouterTools.toNumber(params, 'eventId')!;
    });
    this.planningService.getEvent(this.eventId).subscribe({
      next: event => {
        this.event = event;
        this.sheetUrl = event.sheetUrl ?? '';
        this.loading = false;
        this.updatePage();
        if (this.sheetUrl) {
          this.check();
        }
      },
      error: () => {
        this.notificationService.show(Message.error('Failed to load event'));
        this.loading = false;
      }
    });
  }

  public kindText(item: ImportPreviewItem): string {
    return KIND_TEXT[item.kind];
  }

  public setSheetUrl(event: Event): void {
    this.sheetUrl = (event.target as HTMLInputElement).value;
  }

  /** Looks at the tabs of the sheet and lists what could be imported; nothing is changed yet. */
  public check(): void {
    if (this.checking) {
      return;
    }
    this.checking = true;
    this.message = '';
    this.items = [];
    this.chosen = new Set();
    this.lines = [];
    this.conflicts = [];
    this.planningService.previewImport({eventId: this.eventId, sheetUrl: this.sheetUrl.trim()}).subscribe({
      next: preview => {
        this.checking = false;
        this.items = preview.items ?? [];
        this.chosen = new Set(this.items.map(i => i.tab));
        this.message = preview.status === 'ok' ? '' : `Needs manual review: ${preview.message ?? 'the sheet could not be read.'}`;
      },
      error: () => {
        this.checking = false;
        this.message = 'Checking the sheet failed. Try again later.';
      }
    });
  }

  public toggle(tab: string, on: boolean): void {
    if (on) {
      this.chosen.add(tab);
    } else {
      this.chosen.delete(tab);
    }
  }

  /** Imports the ticked tabs one after the other (officials first, then rosters and games). */
  public importChosen(applyFor: number[] = [], only?: string): void {
    if (this.importing) {
      return;
    }
    const order = ['officials', 'rosters', 'igrf'];
    const queue = this.items
      .filter(i => (only ? i.tab === only : this.chosen.has(i.tab)))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    this.importing = true;
    this.lines = [];
    this.conflicts = [];
    this.chosenConflicts = new Set();
    this.failed = false;
    this.next(queue, applyFor);
  }

  private next(queue: ImportPreviewItem[], applyFor: number[]): void {
    const item = queue.shift();
    if (!item) {
      this.importing = false;
      return;
    }
    const body = {
      eventId: this.eventId,
      sheetUrl: this.sheetUrl.trim(),
      tab: item.tab,
      applyFor,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };
    this.planningService.importSheet(item.kind, body).subscribe({
      next: result => {
        this.failed = this.failed || result.status !== 'ok';
        this.lines.push(...this.describe(item, result));
        this.conflicts.push(...(result.conflicts ?? []));
        this.next(queue, applyFor);
      },
      error: () => {
        this.failed = true;
        this.lines.push(`${item.tab}: the import failed. Try again later.`);
        this.next(queue, applyFor);
      }
    });
  }

  private describe(item: ImportPreviewItem, result: SheetImportResult): string[] {
    if (result.status !== 'ok') {
      return [`${item.tab}: needs manual review: ${result.message ?? 'the sheet could not be read.'}`];
    }
    let lines: string[];
    if (item.kind === 'officials') {
      lines = [
        `${item.tab}: ${result.officialsCreated} new officials, ${result.officialsUpdated} updated, ` +
          `${(result.applicationsCreated ?? 0) + (result.applicationsUpdated ?? 0)} applications.`
      ];
    } else if (item.kind === 'igrf') {
      lines = [
        `${item.tab}: ${result.chartersCreated} new charters, ${result.skatersAdded} skaters added, game ${result.gameCreated ? 'created' : 'updated'} ` +
          `with ${result.rosterSkaters} skaters on the roster.`
      ];
    } else {
      lines = [`${item.tab}: ${result.chartersCreated} new charters, ${result.skatersAdded} skaters added.`];
    }
    if (result.rosterKept) {
      lines.push('The game already had a roster, so it was left as it is.');
    }
    if (result.applicationsKept?.length) {
      lines.push(`Left as they are (withdrawn or not considered): ${result.applicationsKept.join(', ')}.`);
    }
    if (result.cvTextOnly?.length) {
      lines.push(`CV given as text, not a link: ${result.cvTextOnly.join(', ')}.`);
    }
    for (const skipped of result.skatersSkipped ?? []) {
      lines.push(`Not added (charter is full): ${skipped}`);
    }
    return lines.concat(result.warnings ?? []);
  }

  /** What the sheet would change for an official who is already planned in a crew, e.g. "positions: HR, IPR -> IPR". */
  public describeConflict(conflict: ImportConflict): string {
    const show = (value: unknown) =>
      Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value || '-');
    return Object.keys(conflict.incoming)
      .map(
        field =>
          `${field}: ${show((conflict.current as Record<string, unknown>)[field])} → ${show((conflict.incoming as Record<string, unknown>)[field])}`
      )
      .join('; ');
  }

  public toggleConflict(id: number, on: boolean): void {
    if (on) {
      this.chosenConflicts.add(id);
    } else {
      this.chosenConflicts.delete(id);
    }
  }

  public applyChosenConflicts(): void {
    const officials = this.items.find(i => i.kind === 'officials');
    if (officials) {
      this.importChosen([...this.chosenConflicts], officials.tab);
    }
  }

  private updatePage(): void {
    this.pageService.invoke(page =>
      page
        .reset(this.event ? `${this.event.name}: import` : 'Import')
        .withBackButton(() => RouterTools.goToPlanningEvent(this.router, this.eventId))
        .withActions([])
    );
  }
}
