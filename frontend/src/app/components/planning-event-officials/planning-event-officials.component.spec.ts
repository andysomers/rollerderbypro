import {ElementRef} from '@angular/core';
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
        {provide: Router, useValue: router},
        {provide: ElementRef, useValue: new ElementRef(document.createElement('div'))}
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

  it('lists officials added by hand, who have no application, apart from the applicants', () => {
    const comp = configure();
    expect(comp.addedByHand.map(o => o.derbyName)).toEqual(['Denial']);
  });

  it('lists the officials who applied', () => {
    const comp = configure();
    expect(comp.officialName(1)).toBe('Quagga');
  });

  it('marks an application as withdrawn and warns when that official is still in a crew', () => {
    const comp = configure();
    comp.setStatus(comp.applications[0], 'withdrawn');
    expect(comp.notesDialog?.status).toBe('withdrawn');
    expect(service.updateApplication).not.toHaveBeenCalled();
    comp.notesDialog!.notes = ' Injured ';
    comp.saveNotes();
    expect(service.updateApplication).toHaveBeenCalledWith(8, {status: 'withdrawn', statusNote: 'Injured'});
    expect(comp.applications[0].status).toBe('withdrawn');
    expect(notificationService.show).toHaveBeenCalled();
  });

  it('edits and removes the notes of an active official from the name', () => {
    const comp = configure();
    comp.openNotes(comp.applications[0]);
    comp.notesDialog!.notes = 'Prefers evenings';
    comp.saveNotes();
    expect(service.updateApplication).toHaveBeenCalledWith(8, {statusNote: 'Prefers evenings'});
    comp.openNotes(comp.applications[0]);
    comp.removeNotes();
    expect(service.updateApplication).toHaveBeenCalledWith(8, {statusNote: ''});
  });

  it('removes an application', () => {
    const comp = configure();
    comp.removeApplication(8);
    expect(service.deleteApplication).toHaveBeenCalledWith(8);
  });
});
