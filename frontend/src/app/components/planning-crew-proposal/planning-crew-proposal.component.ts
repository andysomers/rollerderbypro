import {ChangeDetectionStrategy, Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {Message} from '../../models/message';
import {PlannedGame, ProposalGame, ProposalOptions} from '../../models/planning/planning';

/** A rule-based suggestion for the games' crews, made from the event crews. Nothing is saved until it is accepted (and accepting can be undone in the history). */
@Component({
  selector: 'app-planning-crew-proposal',
  templateUrl: './planning-crew-proposal.component.html',
  styles: ['.proposal > label { display: block; }'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class PlanningCrewProposalComponent {
  private planningService = inject(PlanningService);
  private notificationService = inject(NotificationService);

  @Input() eventId!: number;
  @Input() games: PlannedGame[] = [];
  @Output() changed = new EventEmitter<void>();

  options: ProposalOptions = {};
  proposal?: ProposalGame[];
  skipped: string[] = [];

  public toggle(option: keyof ProposalOptions): void {
    this.options = {...this.options, [option]: !this.options[option]};
    this.proposal = undefined;
  }

  public gameName(gameId: number): string {
    const game = this.games.find(g => g.id === gameId);
    return game ? `${game.startTime.substring(5, 10)} ${game.homeTeamName || 'TBD'} - ${game.awayTeamName || 'TBD'}` : `Game ${gameId}`;
  }

  public propose(): void {
    this.skipped = [];
    this.planningService.getCrewProposal(this.eventId, this.options).subscribe({
      next: proposal => (this.proposal = proposal),
      error: () => this.notificationService.show(Message.error('Failed to make a proposal'))
    });
  }

  public accept(gameIds: number[]): void {
    this.planningService.acceptCrewProposal(this.eventId, gameIds, this.options).subscribe({
      next: result => {
        this.skipped = result.skipped.map(s => `${this.gameName(s.gameId)}${s.position ? ` ${s.position} ${s.slot}` : ''}: ${s.reason}`);
        this.notificationService.show(Message.success(`${result.applied} place(s) filled`));
        this.proposal = undefined;
        this.changed.emit();
      },
      error: () => this.notificationService.show(Message.error('Failed to accept the proposal'))
    });
  }

  public acceptAll(): void {
    this.accept((this.proposal ?? []).filter(g => g.places.length || g.crewSuggested).map(g => g.gameId));
  }
}
