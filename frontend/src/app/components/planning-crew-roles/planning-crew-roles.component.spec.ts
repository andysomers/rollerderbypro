import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {PlanningCrewRolesComponent} from './planning-crew-roles.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';

describe('PlanningCrewRolesComponent', () => {
  let service: any, comp: PlanningCrewRolesComponent, changed: any;

  beforeEach(() => {
    service = {createEventRole: vi.fn().mockReturnValue(of({})), deleteEventRole: vi.fn().mockReturnValue(of(undefined))};
    TestBed.configureTestingModule({
      providers: [
        PlanningCrewRolesComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: {show: vi.fn()}}
      ]
    });
    comp = TestBed.inject(PlanningCrewRolesComponent);
    comp.eventId = 5;
    comp.roles = [
      {id: 1, eventId: 5, role: 'STATS', roleName: 'Stats', slot: 2, officialId: 2, officialName: 'Denial', pronouns: ''},
      {id: 2, eventId: 5, role: 'STATS', roleName: 'Stats', slot: 1, officialId: 1, officialName: 'Quagga', pronouns: ''}
    ];
    changed = vi.fn();
    comp.changed.subscribe(changed);
  });

  it('lists the people of a role by place', () => {
    expect(comp.ofRole('STATS').map(r => r.officialName)).toEqual(['Quagga', 'Denial']);
    expect(comp.ofRole('THREF')).toEqual([]);
  });

  it('sets and removes a role', () => {
    comp.add('THREF', {target: {value: '3'}} as unknown as Event);
    expect(service.createEventRole).toHaveBeenCalledWith(5, 'THREF', 3);
    comp.remove(comp.roles[0]);
    expect(service.deleteEventRole).toHaveBeenCalledWith(1);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('ignores the empty choice', () => {
    comp.add('THREF', {target: {value: ''}} as unknown as Event);
    expect(service.createEventRole).not.toHaveBeenCalled();
  });
});
