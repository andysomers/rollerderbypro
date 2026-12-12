import {Component, EventEmitter, Input, Output, ViewChild, ChangeDetectionStrategy} from "@angular/core";
import {Skater} from "../../models/skater";
import {RendererTools} from "../../tools/renderer.tools";
import {SelectComponent} from "../select/select.component";

// Reusable jersey-style skater tile: a large number with the name below, an
// optional corner role icon (jammer/pivot) and an optional penalty footer.
// Clicking the body opens the shared skater-selection dialog.
@Component({
    selector: 'app-jams2-skater-tile',
    templateUrl: './jams2-skater-tile.component.html',
    styleUrls: ['./jams2-skater-tile.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class Jams2SkaterTileComponent {

  protected readonly RendererTools = RendererTools;

  @ViewChild('select') select?: SelectComponent;

  @Input() skater?: Pick<Skater, 'derbyNumber' | 'derbyName'>;
  @Input() icon: string = '';
  @Input() iconSide: 'left' | 'right' = 'left';
  @Input() size: 'lg' | 'sm' = 'lg';
  @Input() penalties: number = 0;
  @Input() showPenalties: boolean = false;
  // When set, the footer lists these codes instead of counting penalties with buttons.
  @Input() penaltyCodes?: string[];
  @Input() accentColor?: string;
  @Input() values: Skater[] = [];
  @Input() moreValues: Skater[] = [];
  @Input() editable: boolean = true;
  @Input() placeholder: string = 'Select';
  @Input() title: string = 'Select Skater';

  @Output() selectEvent = new EventEmitter<Skater | undefined>();
  @Output() penaltyChange = new EventEmitter<number>();

  public openSelect(): void {
    if (this.editable) {
      this.select?.showDialog();
    }
  }
}
