import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of} from 'rxjs';
import {PlanningEventOfficialsComponent} from './planning-event-officials.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';
import {Action} from '../../models/action';

const event = {id: 5, name: 'Spring', startDate: '2026-04-12', endDate: '2026-04-12', venue: 'Kiel', notes: '', contactRetentionWeeks: 2};

describe('PlanningEventOfficialsComponent', () => {
  let service: any, notificationService: any, router: any, pageState: PageState;

  function configure() {
    service = {
      getEvent: vi.fn().mockReturnValue(of(event)),
      getEventActions: vi.fn().mockReturnValue(of([Action.EDIT])),
      getOfficials: vi.fn().mockReturnValue(
        of([
          {id: 1, derbyName: 'Quagga'},
          {id: 2, derbyName: 'Denial'}
        ])
      ),
      getApplications: vi
        .fn()
        .mockReturnValue(
          of([{id: 8, eventId: 5, officialId: 1, positions: ['HNSO', 'JT'], status: 'active', statusNote: '', crewCount: 0}])
        ),
      updateApplication: vi
        .fn()
        .mockImplementation((id: number, body: any) =>
          of({id, eventId: 5, officialId: 1, positions: ['HNSO'], status: 'active', statusNote: '', crewCount: 2, ...body})
        ),
      getPositions: vi.fn().mockReturnValue(
        of([
          {code: 'HR', name: 'Head Referee', kind: 'so'},
          {code: 'JT', name: 'Jam Timer', kind: 'nso'}
        ])
      ),
      createApplication: vi.fn().mockReturnValue(of({})),
      deleteApplication: vi.fn().mockReturnValue(of(undefined))
    };
    notificationService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    const params = convertToParamMap({eventId: '5'});
    TestBed.configureTestingModule({
      providers: [
        PlanningEventOfficialsComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: PageService, useValue: pageService},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningEventOfficialsComponent);
    comp.ngOnInit();
    return comp;
  }

  it('shows the officials of the event under its own title', () => {
    configure();
    expect(pageState.data.title).toBe('Spring: officials');
  });

  it('lists the officials who applied and offers only those who did not apply yet', () => {
    const comp = configure();
    expect(comp.officialName(1)).toBe('Quagga');
    expect(comp.availableOfficialIds).toEqual([2]);
  });

  it('marks an application as withdrawn and warns when that official is still in a crew', () => {
    const comp = configure();
    comp.setStatus(comp.applications[0], 'withdrawn');
    expect(service.updateApplication).toHaveBeenCalledWith(8, {status: 'withdrawn'});
    expect(comp.applications[0].status).toBe('withdrawn');
    expect(notificationService.show).toHaveBeenCalled();
  });

  it('adds an official with chosen positions, marking skating or non-skating from them, and removes one', () => {
    const comp = configure();
    comp.applyOfficialId = 2;
    comp.togglePosition('HR', true);
    comp.showAddForm = true;
    comp.addApplication();
    expect(service.createApplication).toHaveBeenCalledWith({
      eventId: 5,
      officialId: 2,
      appliesSo: true,
      appliesNso: false,
      positions: ['HR']
    });
    expect(comp.showAddForm).toBe(false);
    comp.removeApplication(8);
    expect(service.deleteApplication).toHaveBeenCalledWith(8);
  });
});
