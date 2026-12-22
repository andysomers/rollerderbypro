import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {PlanningCrewCrewsComponent} from './planning-crew-crews.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';

const select = (value: string) => ({target: {value}}) as unknown as Event;

describe('PlanningCrewCrewsComponent', () => {
  let service: any, notificationService: any, comp: PlanningCrewCrewsComponent, changed: any;
  const crew = {
    id: 3,
    eventId: 5,
    name: 'Blue',
    sortOrder: 0,
    members: [{id: 9, officialName: 'Quagga', position: 'OPR', isHead: false}],
    gameIds: []
  } as any;

  beforeEach(() => {
    service = {
      createEventCrew: vi.fn().mockReturnValue(of({})),
      updateEventCrew: vi.fn().mockReturnValue(of({})),
      deleteEventCrew: vi.fn().mockReturnValue(of(undefined)),
      createCrewMember: vi.fn().mockReturnValue(of({})),
      updateCrewMember: vi.fn().mockReturnValue(of({})),
      deleteCrewMember: vi.fn().mockReturnValue(of(undefined))
    };
    notificationService = {show: vi.fn()};
    TestBed.configureTestingModule({
      providers: [
        PlanningCrewCrewsComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService}
      ]
    });
    comp = TestBed.inject(PlanningCrewCrewsComponent);
    comp.eventId = 5;
    comp.crews = [crew];
    comp.positions = [{code: 'OPR', name: 'Outside Pack Referee', kind: 'so', slots: 3}];
    changed = vi.fn();
    comp.changed.subscribe(changed);
  });

  it('adds a crew with a name of your choice and renames it', () => {
    comp.onNewName(select(' Les Funny Names '));
    comp.addCrew();
    expect(service.createEventCrew).toHaveBeenCalledWith(5, 'Les Funny Names');
    expect(comp.newName).toBe('');
    comp.rename(crew, select('Red '));
    expect(service.updateEventCrew).toHaveBeenCalledWith(3, {name: 'Red'});
  });

  it('adds an official to a crew for a position, and makes them head or pins them', () => {
    comp.setDraft(crew, 'officialId', select('4'));
    expect(comp.canAdd(crew)).toBe(false);
    comp.setDraft(crew, 'position', select('OPR'));
    comp.addMember(crew);
    expect(service.createCrewMember).toHaveBeenCalledWith({crewId: 3, officialId: 4, position: 'OPR'});
    comp.toggleHead(crew.members[0]);
    expect(service.updateCrewMember).toHaveBeenCalledWith(9, {isHead: true});
    comp.setPin(crew.members[0], select('2'));
    expect(service.updateCrewMember).toHaveBeenLastCalledWith(9, {pinSlot: 2});
    expect(comp.slotsOf('OPR')).toEqual([1, 2, 3]);
  });

  it('shows what the server refused', () => {
    service.createCrewMember.mockReturnValue(throwError(() => ({error: {position: ['Quagga already has OPR in this crew']}})));
    comp.setDraft(crew, 'officialId', select('4'));
    comp.setDraft(crew, 'position', select('OPR'));
    comp.addMember(crew);
    expect(notificationService.show.mock.calls[0][0].text).toBe('Quagga already has OPR in this crew');
    expect(changed).not.toHaveBeenCalled();
  });
});
