import {
  Component,
  EventEmitter,
  Input,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-checkbox',
  templateUrl: './checkbox.component.html',
  styleUrls: ['./checkbox.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IconComponent],
})
export class CheckboxComponent {
  @Input()
  text: string = '';

  @Input()
  textFaded: string = '';

  @Input()
  disabled: boolean = false;

  @Input()
  checked: boolean = false;

  // The output keeps the name `checked` next to the `checked` input, for `[checked]` and `(checked)`.
  // eslint-disable-next-line @angular-eslint/no-output-rename
  @Output('checked')
  checkedEvent: EventEmitter<boolean> = new EventEmitter<boolean>();

  public toggle(): void {
    if (this.disabled) {
      return;
    }
    this.checked = !this.checked;
    this.checkedEvent.emit(this.checked);
  }
}
