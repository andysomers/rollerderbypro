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
      importSheet: vi.fn().mockReturnValue(
        of({
          status: 'ok',
          tab: 'Officials responses',
          officialsCreated: 2,
          officialsUpdated: 1,
          applicationsCreated: 3,
          applicationsUpdated: 0,
          cvTextOnly: ['Bob'],
          warnings: ['Row 3: unknown position']
        })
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
    comp.addApplication();
    expect(service.createApplication).toHaveBeenCalledWith({
      eventId: 5,
      officialId: 2,
      appliesSo: true,
      appliesNso: false,
      positions: ['HR']
    });
    comp.removeApplication(8);
    expect(service.deleteApplication).toHaveBeenCalledWith(8);
  });

  it('imports officials from the sheet and reports what happened, including warnings', () => {
    const comp = configure();
    comp.sheetUrl = ' https://docs.google.com/spreadsheets/d/abc/edit ';
    comp.importFromSheet();
    expect(service.importSheet).toHaveBeenCalledWith('officials', {
      eventId: 5,
      sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
      tab: '',
      applyFor: []
    });
    expect(comp.importFailed).toBe(false);
    expect(comp.importLines[0]).toContain('2 new officials, 1 updated, 3 applications');
    expect(comp.importLines).toContain('CV given as text, not a link: Bob.');
    expect(comp.importLines).toContain('Row 3: unknown position');
    expect(service.getApplications).toHaveBeenCalledTimes(2);
  });

  it('shows what the sheet would change for officials already in a crew and updates only the ticked ones', () => {
    const comp = configure();
    const conflict = {
      applicationId: 8,
      official: 'Quagga',
      current: {positions: ['HNSO', 'JT']},
      incoming: {positions: ['JT'], appliesSo: false}
    };
    service.importSheet.mockReturnValue(
      of({
        status: 'ok',
        tab: 'T',
        officialsCreated: 0,
        officialsUpdated: 0,
        applicationsCreated: 0,
        applicationsUpdated: 0,
        conflicts: [conflict]
      })
    );
    comp.importFromSheet();
    expect(comp.importConflicts.length).toBe(1);
    expect(comp.describeConflict(conflict)).toBe('positions: HNSO, JT → JT; appliesSo: - → no');
    comp.toggleConflict(8, true);
    comp.applyChosenConflicts();
    expect(service.importSheet).toHaveBeenLastCalledWith('officials', expect.objectContaining({eventId: 5, applyFor: [8]}));
  });

  it('shows "needs manual review" when the sheet cannot be read', () => {
    const comp = configure();
    service.importSheet.mockReturnValue(of({status: 'needs-review', message: 'The sheet is private or does not exist.'}));
    comp.importFromSheet();
    expect(comp.importFailed).toBe(true);
    expect(comp.importLines).toEqual(['Needs manual review: The sheet is private or does not exist.']);
  });
});
