import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {PlanningCrewHistoryComponent} from './planning-crew-history.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';

describe('PlanningCrewHistoryComponent', () => {
  let service: any, notificationService: any, comp: PlanningCrewHistoryComponent, changed: any;

  beforeEach(() => {
    service = {revertChange: vi.fn().mockReturnValue(of({}))};
    notificationService = {show: vi.fn()};
    TestBed.configureTestingModule({
      providers: [
        PlanningCrewHistoryComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService}
      ]
    });
    comp = TestBed.inject(PlanningCrewHistoryComponent);
    comp.changes = [
      {id: 1, by: 'Ann', text: 'added Quagga as HR 1', at: '', revertible: true},
      {id: 2, by: 'Bob', text: 'added crew Blue', at: '', revertible: false}
    ];
    changed = vi.fn();
    comp.changed.subscribe(changed);
  });

  it('lists the newest change first', () => {
    expect(comp.newestFirst.map(c => c.id)).toEqual([2, 1]);
  });

  it('undoes a change and asks for the grid to be loaded again', () => {
    comp.revert(comp.changes[0]);
    expect(service.revertChange).toHaveBeenCalledWith(1);
    expect(changed).toHaveBeenCalled();
  });

  it('says why an undo was refused', () => {
    service.revertChange.mockReturnValue(throwError(() => ({error: {message: 'This place was changed after this change'}})));
    comp.revert(comp.changes[0]);
    expect(notificationService.show.mock.calls[0][0].text).toBe('This place was changed after this change');
    expect(changed).toHaveBeenCalled();
  });
});
