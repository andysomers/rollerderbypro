import {ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild} from "@angular/core";
import {StatsBookJam, StatsBookJamTeam, StatsBookSkater} from "../../models/statsbook";

// The number of blockers (pivot included) of a full line-up.
const FULL_LINEUP = 4;

/** The jams in a game's StatsBook, read-only, in the layout of the (new) jams page. */
@Component({
    selector: 'app-statsbook',
    templateUrl: './statsbook.component.html',
    styleUrls: ['../jams2/jams2.component.scss', './statsbook.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class StatsBookComponent {

  readonly periods = [1, 2];

  @ViewChild('rail') rail?: ElementRef<HTMLElement>;

  @Input() teamNames: string[] = [];
  @Input() teamColors: string[] = [];

  selected?: StatsBookJam;
  railPeriod = 1;

  private allJams: StatsBookJam[] = [];

  @Input()
  set jams(jams: StatsBookJam[] | undefined) {
    this.allJams = jams ?? [];
    this.selected = this.allJams[0];
    this.railPeriod = this.selected?.period ?? 1;
  }

  public get railJams(): StatsBookJam[] {
    return this.allJams.filter(jam => jam.period === this.railPeriod);
  }

  public get previousJam(): StatsBookJam | undefined {
    return this.neighbour(-1);
  }

  public get nextJam(): StatsBookJam | undefined {
    return this.neighbour(1);
  }

  public teams(jam: StatsBookJam): StatsBookJamTeam[] {
    return [jam.team1, jam.team2];
  }

  // Empty slots keep the tiles of an incomplete line-up the same size as the others.
  public emptySlots(team: StatsBookJamTeam): number[] {
    return Array.from({length: Math.max(0, FULL_LINEUP - team.blockers.length)}, (_, index) => index);
  }

  public otherPenalties(skaters: StatsBookSkater[]): string {
    return skaters.map(skater => `${skater.derbyNumber} (${skater.penalties.join(' - ')})`).join(', ');
  }

  public leadText(jam: StatsBookJam): string {
    if (jam.lead === null) {
      return 'Lead unknown';
    }
    return jam.lead === 0 ? 'No lead' : `Lead: ${this.teamNames[jam.lead - 1]}`;
  }

  public selectPeriod(period: number): void {
    this.railPeriod = period;
  }

  public selectJam(jam: StatsBookJam | undefined): void {
    if (!jam) {
      return;
    }
    this.selected = jam;
    this.railPeriod = jam.period;
    // Once the rail shows the new selection
    setTimeout(() => this.rail?.nativeElement.querySelector('.jams2-rail-item-selected')?.scrollIntoView({block: 'nearest'}));
  }

  private neighbour(offset: number): StatsBookJam | undefined {
    return this.selected && this.allJams[this.allJams.indexOf(this.selected) + offset];
  }
}
