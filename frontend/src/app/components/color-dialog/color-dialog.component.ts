import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { Color } from '../../models/color';
import { Message } from '../../models/message';
import { ColorService } from '../../services/color.service';
import { NotificationService } from '../../services/notification.service';
import { IconComponent } from '../icon/icon.component';

/**
 * A dialog to add a color, or to edit the given one.
 */
@Component({
  selector: 'app-color-dialog',
  templateUrl: './color-dialog.component.html',
  styleUrls: ['./color-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent],
})
export class ColorDialogComponent implements OnInit, AfterViewInit {
  private colorService = inject(ColorService);
  private notificationService = inject(NotificationService);

  @ViewChild('glassPane') glassPane?: ElementRef;
  @ViewChild('nameInput') nameInput?: ElementRef;

  @Input()
  public color?: Color;

  /** The colors in the list, whose names are taken. */
  @Input()
  public colors: Color[] = [];

  @Output()
  public saveEvent: EventEmitter<Color> = new EventEmitter<Color>();

  @Output()
  public deleteEvent: EventEmitter<void> = new EventEmitter<void>();

  @Output()
  public closeEvent: EventEmitter<void> = new EventEmitter<void>();

  public saving: boolean = false;
  public name: string = '';
  public hex: string = '#00aaaa';
  public error: string = '';

  ngOnInit(): void {
    if (this.color) {
      this.name = this.color.name;
      this.hex = this.color.hex;
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  public withName(event: Event): void {
    this.name = (event.target as HTMLInputElement).value;
    this.error = '';
  }

  public withHex(event: Event): void {
    this.hex = (event.target as HTMLInputElement).value;
  }

  public save(): void {
    const name = this.name.trim();
    if (!name || this.saving) {
      return;
    }
    if (
      this.colors.some(
        (color) =>
          color.id !== this.color?.id &&
          color.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      this.error = 'There is already a color with this name';
      return;
    }

    this.saving = true;
    const payload = { name: name, hex: this.hex };
    const request = this.color
      ? this.colorService.update(this.color.id!, payload)
      : this.colorService.create(payload);
    request.subscribe({
      next: (color) => {
        this.saving = false;
        this.saveEvent.emit(color);
      },
      error: () => {
        this.saving = false;
        this.notificationService.show(Message.error('Failed to save color'));
      },
    });
  }

  @HostListener('document:mouseup', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    // Only the pane around the dialog closes it.
    if (this.glassPane && event.target === this.glassPane.nativeElement) {
      this.closeEvent.emit();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscapePress(): void {
    this.closeEvent.emit();
  }
}
