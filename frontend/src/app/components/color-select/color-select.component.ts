import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { Color } from '../../models/color';
import { RendererTools } from '../../tools/renderer.tools';
import { SelectComponent } from '../select/select.component';
import { ColorDialogComponent } from '../color-dialog/color-dialog.component';

/**
 * A select for team colors, with an option to add a color that is not in the list yet.
 */
@Component({
  selector: 'app-color-select',
  templateUrl: './color-select.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SelectComponent, ColorDialogComponent],
})
export class ColorSelectComponent {
  protected readonly renderer = RendererTools.colorRenderer();

  @Input()
  public selection?: Color;

  @Input()
  public colors: Color[] = [];

  @Input()
  public disabled: boolean = false;

  @Output()
  public selectEvent: EventEmitter<Color | undefined> = new EventEmitter<
    Color | undefined
  >();

  public dialogVisible: boolean = false;

  public onAdded(color: Color): void {
    this.dialogVisible = false;
    this.selectEvent.emit(color);
  }
}
