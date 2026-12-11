import {ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild} from "@angular/core";
import {Color} from "../../models/color";
import {Message} from "../../models/message";
import {ColorService} from "../../services/color.service";
import {NotificationService} from "../../services/notification.service";
import {ColorTools} from "../../tools/color.tools";
import {RendererTools} from "../../tools/renderer.tools";

/**
 * A select for team colors, with an option to add a color that is not in the list yet.
 */
@Component({
    selector: 'app-color-select',
    templateUrl: './color-select.component.html',
    styleUrls: ['./color-select.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ColorSelectComponent {

  protected readonly renderer = RendererTools.colorRenderer();

  @ViewChild("glassPane") glassPane?: ElementRef;
  @ViewChild("nameInput") nameInput?: ElementRef;

  @Input()
  public selection?: Color;

  @Input()
  public disabled: boolean = false;

  @Output()
  public selectEvent: EventEmitter<Color | undefined> = new EventEmitter<Color | undefined>();

  public dialogVisible: boolean = false;
  public saving: boolean = false;
  public name: string = '';
  public hex: string = ColorSelectComponent.DEFAULT_HEX;
  public error: string = '';

  private static readonly DEFAULT_HEX = '#00aaaa';

  constructor(private colorService: ColorService,
              private notificationService: NotificationService) {
  }

  public get colors(): Color[] {
    return ColorTools.getColors();
  }

  public showDialog(): void {
    this.name = '';
    this.hex = ColorSelectComponent.DEFAULT_HEX;
    this.error = '';
    this.dialogVisible = true;
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  public closeDialog(): void {
    this.dialogVisible = false;
  }

  public withName(event: any): void {
    this.name = event.target.value;
    this.error = '';
  }

  public withHex(event: any): void {
    this.hex = event.target.value;
  }

  public save(): void {
    const name = this.name.trim();
    if (!name || this.saving) {
      return;
    }
    if (this.colors.some(color => color.name.toLowerCase() === name.toLowerCase())) {
      this.error = 'There is already a color with this name';
      return;
    }

    this.saving = true;
    this.colorService.create({name: name, hex: this.hex}).subscribe({
      next: color => {
        this.saving = false;
        this.closeDialog();
        this.selectEvent.emit(color);
      },
      error: () => {
        this.saving = false;
        this.notificationService.show(Message.error(`Failed to add color`));
      }
    });
  }

  @HostListener('document:mouseup', ['$event'])
  handleDocumentClick(event: MouseEvent): void {
    // Only the pane around the dialog closes it.
    if (this.glassPane && event.target === this.glassPane.nativeElement) {
      this.closeDialog();
    }
  }

  @HostListener('document:keydown.escape')
  handleEscapePress(): void {
    this.closeDialog();
  }
}
