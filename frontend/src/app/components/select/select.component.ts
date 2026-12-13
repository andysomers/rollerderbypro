import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { SelectInfo } from '../../models/select-info';
import { Objects } from '../../tools/objects';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-select',
  templateUrl: './select.component.html',
  styleUrls: ['./select.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent],
})
export class SelectComponent<T = unknown> {
  @ViewChild('dialog') dialog!: ElementRef;
  @ViewChild('glassPane') glassPane!: ElementRef;
  @ViewChild('scroll') scroll!: ElementRef;

  @Input()
  public title: string = 'Choose';

  @Input()
  public selection: T | undefined;

  @Input()
  public values: (T | undefined)[] = [];

  @Input()
  public moreValues: (T | undefined)[] = [];

  @Input()
  public highlights: (T | undefined)[] = [];

  @Input()
  public renderer: (value: T) => SelectInfo = (value) =>
    SelectInfo.of([value === undefined || value === null ? '' : String(value)]);

  @Input()
  public disabled: boolean = false;

  @Input()
  public includeEmpty: boolean = true;

  @Input()
  public transparent: boolean = false;

  @Input()
  public hiddenTrigger: boolean = false;

  /** When set, the list ends with an option with this text, which emits addEvent. */
  @Input()
  public addText?: string;

  @Output()
  public selectEvent: EventEmitter<T> = new EventEmitter<T>();

  @Output()
  public addEvent: EventEmitter<void> = new EventEmitter<void>();

  public dialogVisible: boolean = false;
  public moreVisible: boolean = false;

  private cache: Map<T, SelectInfo> = new Map<T, SelectInfo>();

  public showDialog() {
    if (this.disabled) {
      return;
    }

    this.dialogVisible = true;
    this.moreVisible =
      !Objects.isNull(this.selection) &&
      !this.isPresentInValues(this.selection);
    setTimeout(() => {
      const index = this.values.indexOf(this.selection);
      this.scroll.nativeElement.scrollTop = index * 42;
    });
  }

  public closeDialog() {
    this.cache.clear();
    this.dialogVisible = false;
    this.moreVisible = false;
  }

  public onSelect(value: T | undefined): void {
    this.closeDialog();
    this.selectEvent.emit(value as T);
  }

  public onAdd(): void {
    this.closeDialog();
    this.addEvent.emit();
  }

  public showMore() {
    this.moreVisible = true;
  }

  @HostListener('document:mouseup', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    if (!this.dialog || !this.glassPane) {
      return;
    }
    const glassClick = this.glassPane.nativeElement.contains(event.target);
    const dialogClick = this.dialog.nativeElement.contains(event.target);
    if (glassClick && !dialogClick) {
      this.closeDialog();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscapePress(): void {
    this.closeDialog();
  }

  public isPresentInValues(value: T | undefined): boolean {
    return this.values.includes(value);
  }

  public isHighlighted(value: T | undefined): boolean {
    return this.highlights.includes(value);
  }

  public render(value: T | undefined): SelectInfo {
    // `undefined` (nothing selected) is rendered by the renderer too, like any other value.
    const key = value as T;
    if (this.cache.has(key)) {
      return this.cache.get(key)!;
    }
    const result = this.renderer(key);
    this.cache.set(key, result);
    return result;
  }
}
