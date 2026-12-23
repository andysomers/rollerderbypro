import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {PlanningCrewProposalComponent} from './planning-crew-proposal.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';

const place = (position: string, slot: number, officialId: number, officialName: string, extra: object = {}) => ({
  position,
  slot,
  officialId,
  officialName,
  action: 'add',
  current: null,
  ...extra
});

describe('PlanningCrewProposalComponent', () => {
  let service: any, notificationService: any, comp: PlanningCrewProposalComponent, changed: any, closed: any;

  const game = (id: number, time: string) =>
    ({id, startTime: `2026-04-11T${time}:00`, homeTeamName: 'POD', awayTeamName: 'Wet City'}) as never;

  beforeEach(() => {
    service = {
      getCrewProposal: vi.fn().mockReturnValue(
        of({
          crews: [
            {
              crewId: 3,
              crewName: 'Blue',
              isNew: false,
              members: [
                {
                  position: 'HR',
                  officialId: 10,
                  officialName: 'Quagga',
                  choice: 'first',
                  source: 'existing',
                  experience: true,
                  experienceNote: ''
                },
                {
                  position: 'OPR',
                  officialId: 11,
                  officialName: 'Denial',
                  choice: 'second',
                  source: 'proposed',
                  experience: false,
                  experienceNote: 'No OPR experience, has JR experience'
                }
              ],
              gaps: [{position: 'JT', missing: 1}]
            }
          ],
          games: [
            {
              gameId: 1,
              crewId: 3,
              crewName: 'Blue',
              crewSuggested: true,
              places: [place('HR', 1, 10, 'Quagga'), place('OPR', 1, 11, 'Denial')]
            },
            {gameId: 2, crewId: 3, crewName: 'Blue', crewSuggested: false, places: [place('HR', 1, 10, 'Quagga')]},
            {gameId: 3, crewId: 3, crewName: 'Blue', crewSuggested: false, places: [place('HR', 1, 10, 'Quagga')]},
            {gameId: 4, crewId: 3, crewName: 'Blue', crewSuggested: false, places: []}
          ]
        })
      ),
      acceptCrewProposal: vi
        .fn()
        .mockReturnValue(of({applied: 3, skipped: [{gameId: 1, position: 'HR', slot: 1, reason: 'Changed meanwhile'}]}))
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
    comp.officials = [
      {id: 10, derbyName: 'Quagga'},
      {id: 11, derbyName: 'Denial'}
    ] as never;
    comp.applications = [
      {officialId: 10, status: 'active', positions: ['HR', 'OPR']},
      {officialId: 11, status: 'withdrawn', positions: ['HR']}
    ] as never;
    comp.eventCrews = [
      {
        id: 3,
        name: 'Blue',
        members: [
          {position: 'HR', officialId: 10},
          {position: 'OPR', officialId: 11}
        ]
      }
    ] as never;
    comp.ngOnInit();
    comp.games = [game(1, '10:00'), game(2, '12:00'), game(3, '14:00'), game(4, '16:00')];
    comp.positions = [
      {code: 'HR', name: 'Head Referee', kind: 'so', slots: 1},
      {code: 'OPR', name: 'Outside Pack Referee', kind: 'so', slots: 3}
    ];
    changed = vi.fn();
    closed = vi.fn();
    comp.changed.subscribe(changed);
    comp.closed.subscribe(closed);
  });

  it('makes a proposal with the options that were ticked and saves nothing until the last step', () => {
    comp.toggle('assignCrews');
    comp.next();
    expect(service.getCrewProposal).toHaveBeenCalledWith(5, {assignCrews: true, crews: 1, extra: 0, heads: {1: {HR: 10}}});
    expect(comp.step).toBe('preview');
    expect(service.acceptCrewProposal).not.toHaveBeenCalled();
  });

  it('leaves out the days that are unticked', () => {
    comp.games = [game(1, '10:00'), game(2, '12:00'), {id: 3, startTime: '2026-04-12T14:00:00'} as never, game(4, '16:00')];
    expect(comp.days).toEqual(['2026-04-11', '2026-04-12']);
    comp.toggleDay('2026-04-12');
    comp.next();
    expect(comp.proposal.map(g => g.gameId)).toEqual([1, 2, 4]);
    expect([...comp.selected]).toEqual([1, 2]);
  });

  it('shows the places as columns in position order and ticks the games that have something to accept', () => {
    comp.next();
    expect(comp.columns.map(c => c.label)).toEqual(['HR', 'OPR 1']);
    expect([...comp.selected]).toEqual([1, 2, 3]);
  });

  it('goes through the steps and back', () => {
    comp.next();
    comp.next();
    expect(comp.step).toBe('totals');
    comp.next();
    expect(comp.step).toBe('accept');
    comp.back();
    expect(comp.step).toBe('totals');
  });

  it('totals the officials as they would be and warns for three games in a row', () => {
    comp.entries = [{id: 90, gameId: 4, officialId: 12, officialName: 'Mosh', position: 'HR', slot: 1} as never];
    comp.next();
    expect(comp.officialTotals.map(t => [t.name, t.before, t.after, t.inARow])).toEqual([
      ['Denial', 0, 1, 1],
      ['Mosh', 1, 1, 1],
      ['Quagga', 0, 3, 3]
    ]);
    expect(comp.officialTotals.filter(t => comp.warns(t)).map(t => t.name)).toEqual(['Quagga']);
    comp.toggleGame(2);
    expect(comp.officialTotals.find(t => t.name === 'Quagga')?.inARow).toBe(1);
    expect(comp.warningCount).toBe(0);
  });

  it('counts a replaced official out of the totals', () => {
    service.getCrewProposal.mockReturnValue(
      of({
        crews: [],
        games: [
          {
            gameId: 1,
            crewId: 3,
            crewName: 'Blue',
            crewSuggested: false,
            places: [place('HR', 1, 10, 'Quagga', {action: 'replace', current: {id: 90, version: 1}})]
          }
        ]
      })
    );
    comp.entries = [{id: 90, gameId: 1, officialId: 12, officialName: 'Mosh', position: 'HR', slot: 1} as never];
    comp.next();
    expect(comp.officialTotals.map(t => [t.name, t.before, t.after])).toEqual([['Quagga', 0, 1]]);
    expect(comp.replaceCount).toBe(1);
  });

  it('accepts only the ticked games, reports what was skipped and closes, so the wizard can be run again', () => {
    comp.next();
    comp.toggleGame(3);
    comp.accept();
    expect(service.acceptCrewProposal).toHaveBeenCalledWith(5, [1, 2], {crews: 1, extra: 0, heads: {1: {HR: 10}}});
    expect(notificationService.show).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalled();
    expect(closed).toHaveBeenCalled();
  });

  it('builds crews from the applications with the chosen number, sharing and heads, and offers only applicants as heads', () => {
    comp.setCrews({target: {value: '2'}} as never);
    comp.toggle('share');
    comp.setHead(2, 'HR', {target: {value: '10'}} as never);
    expect(comp.crewNumbers).toEqual([1, 2]);
    expect(comp.crewLabel(1)).toBe('Blue');
    expect(comp.crewLabel(2)).toBe('Crew 2 (new)');
    expect(comp.headChoices('HR', 1).map(o => o.derbyName)).toEqual(['Quagga']);
    comp.next();
    expect(service.getCrewProposal).toHaveBeenCalledWith(5, {crews: 2, extra: 0, share: true, heads: {1: {HR: 10}, 2: {HR: 10}}});
  });

  it('shows the members of each crew with a flag for a position without experience and counts the flags', () => {
    comp.next();
    expect(comp.lineup.map(c => [c.crewName, c.members.length, c.gaps.length])).toEqual([['Blue', 2, 1]]);
    expect(comp.lineup[0].members.filter(m => m.experienceNote).map(m => m.officialName)).toEqual(['Denial']);
    expect(comp.newMemberCount).toBe(1);
    expect(comp.flagCount).toBe(1);
  });
});
