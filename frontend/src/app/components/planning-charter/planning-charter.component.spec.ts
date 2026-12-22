import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {PlanningCharterComponent} from './planning-charter.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {SessionService} from '../../services/session.service';
import {PageState} from '../../models/page.state';

const skater = (id: number) => ({id, charterId: 3, derbyName: `S${id}`, derbyNumber: String(id), pronouns: '', isCaptain: false});
const input = (value: string) => ({target: {value}}) as unknown as Event;

describe('PlanningCharterComponent', () => {
  let service: any, notificationService: any, router: any, count: number;

  function configure(charterId?: number) {
    service = {
      getCharter: vi
        .fn()
        .mockImplementation(() =>
          of({id: 3, eventId: 5, teamName: 'POD', leagueName: 'ARD', skaters: Array.from({length: count}, (_, i) => skater(i + 1))})
        ),
      createCharter: vi.fn().mockReturnValue(of({id: 66})),
      updateCharter: vi.fn().mockReturnValue(of({})),
      createCharterSkater: vi.fn().mockReturnValue(of({})),
      updateCharterSkater: vi.fn().mockReturnValue(of({})),
      deleteCharterSkater: vi.fn().mockReturnValue(of(undefined))
    };
    notificationService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    let pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    const params = convertToParamMap({eventId: '5', ...(charterId === undefined ? {} : {charterId: String(charterId)})});
    TestBed.configureTestingModule({
      providers: [
        PlanningCharterComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: DialogService, useValue: {show: vi.fn()}},
        {provide: SessionService, useValue: {hasScope: () => of(true)}},
        {provide: PageService, useValue: pageService},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningCharterComponent);
    comp.ngOnInit();
    return comp;
  }

  beforeEach(() => (count = 3));

  it('creates a charter from a team name and opens it', () => {
    const comp = configure();
    comp.setText('teamName', input('Wet City'));
    comp.save();
    expect(service.createCharter).toHaveBeenCalledWith({eventId: 5, teamName: 'Wet City', leagueName: ''});
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'charters', 66]);
  });

  it('adds a skater with a number kept as text and reloads the charter', () => {
    const comp = configure(3);
    comp.setText('newName', input('Newbie'));
    comp.setText('newNumber', input('030'));
    comp.addSkater();
    expect(service.createCharterSkater).toHaveBeenCalledWith({charterId: 3, derbyName: 'Newbie', derbyNumber: '030', pronouns: ''});
    expect(service.getCharter).toHaveBeenCalledTimes(2);
    expect(comp.newName).toBe('');
  });

  it('does not allow a twenty-first skater', () => {
    count = 20;
    const comp = configure(3);
    comp.setText('newName', input('One too many'));
    expect(comp.canAddSkater).toBe(false);
    comp.addSkater();
    expect(service.createCharterSkater).not.toHaveBeenCalled();
  });

  it('removes a skater, marks a captain, and shows server errors when adding fails', () => {
    const comp = configure(3);
    comp.removeSkater(2);
    expect(service.deleteCharterSkater).toHaveBeenCalledWith(2);
    comp.toggleCaptain(1, true);
    expect(service.updateCharterSkater).toHaveBeenCalledWith(1, {isCaptain: true});
    service.createCharterSkater.mockReturnValue(throwError(() => ({error: {charterId: 'A charter has at most 20 skaters'}})));
    comp.setText('newName', input('X'));
    comp.addSkater();
    expect(notificationService.show).toHaveBeenCalled();
  });
});
