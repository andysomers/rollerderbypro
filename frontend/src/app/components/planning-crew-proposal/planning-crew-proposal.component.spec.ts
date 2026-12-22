import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {PlanningCrewProposalComponent} from './planning-crew-proposal.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';

describe('PlanningCrewProposalComponent', () => {
  let service: any, notificationService: any, comp: PlanningCrewProposalComponent, changed: any;

  beforeEach(() => {
    service = {
      getCrewProposal: vi.fn().mockReturnValue(
        of([
          {gameId: 1, crewId: 3, crewName: 'Blue', crewSuggested: true, places: [{position: 'HR', slot: 1}]},
          {gameId: 2, crewId: 3, crewName: 'Blue', crewSuggested: false, places: []}
        ])
      ),
      acceptCrewProposal: vi
        .fn()
        .mockReturnValue(of({applied: 1, skipped: [{gameId: 1, position: 'HR', slot: 1, reason: 'This place was changed meanwhile'}]}))
    };
    notificationService = {show: vi.fn()};
    TestBed.configureTestingModule({
      providers: [
        PlanningCrewProposalComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService}
      ]
    });
    comp = TestBed.inject(PlanningCrewProposalComponent);
    comp.eventId = 5;
    comp.games = [{id: 1, startTime: '2026-04-11T10:00:00', homeTeamName: 'POD', awayTeamName: 'Wet City'} as never];
    changed = vi.fn();
    comp.changed.subscribe(changed);
  });

  it('makes a proposal with the options that were ticked, and saves nothing', () => {
    comp.toggle('assignCrews');
    comp.propose();
    expect(service.getCrewProposal).toHaveBeenCalledWith(5, {assignCrews: true});
    expect(comp.proposal?.length).toBe(2);
    expect(service.acceptCrewProposal).not.toHaveBeenCalled();
  });

  it('accepts the games that have something to propose and says what was skipped', () => {
    comp.propose();
    comp.acceptAll();
    expect(service.acceptCrewProposal).toHaveBeenCalledWith(5, [1], {});
    expect(comp.skipped).toEqual(['04-11 POD - Wet City HR 1: This place was changed meanwhile']);
    expect(changed).toHaveBeenCalled();
    expect(comp.proposal).toBeUndefined();
  });

  it('accepts one game', () => {
    comp.accept([2]);
    expect(service.acceptCrewProposal).toHaveBeenCalledWith(5, [2], {});
  });
});
