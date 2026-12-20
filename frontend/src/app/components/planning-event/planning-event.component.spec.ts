import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {PlanningEventComponent} from './planning-event.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';
import {Action} from '../../models/action';

const event = {id: 5, name: 'Spring', startDate: '2026-04-12', endDate: '2026-04-12', venue: 'Kiel', notes: '', contactRetentionWeeks: 2};
const game = {id: 9, eventId: 5, sequence: 1, startTime: '2026-04-12T10:00:00Z', venue: '', homeTeamName: 'POD', awayTeamName: 'Wet City'};
const charter = {id: 3, eventId: 5, teamName: 'POD', leagueName: '', skaters: [{id: 1}, {id: 2}]};
const input = (value: string) => ({target: {value}}) as unknown as Event;

describe('PlanningEventComponent', () => {
  let service: any, notificationService: any, dialogService: any, router: any, pageState: PageState;

  function configure(eventId?: number, actions: Action[] = [Action.EDIT, Action.DELETE]) {
    service = {
      getEvent: vi.fn().mockReturnValue(of(event)),
      getGames: vi.fn().mockReturnValue(of([game])),
      getCharters: vi.fn().mockReturnValue(of([charter])),
      getEventActions: vi.fn().mockReturnValue(of(actions)),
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
      deleteApplication: vi.fn().mockReturnValue(of(undefined)),
      createEvent: vi.fn().mockReturnValue(of({...event, id: 77})),
      updateEvent: vi.fn().mockReturnValue(of(event)),
      deleteEvent: vi.fn().mockReturnValue(of(undefined))
    };
    notificationService = {show: vi.fn()};
    dialogService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    const params = convertToParamMap(eventId === undefined ? {} : {eventId: String(eventId)});
    TestBed.configureTestingModule({
      providers: [
        PlanningEventComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: DialogService, useValue: dialogService},
        {provide: PageService, useValue: pageService},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningEventComponent);
    comp.ngOnInit();
    return comp;
  }

  const action = (text: string) => pageState.data.allActions.find(a => a.text === text)!;

  it('shows an event with its games and charters', () => {
    const comp = configure(5);
    expect(service.getGames).toHaveBeenCalledWith(5);
    expect(comp.name).toBe('Spring');
    expect(comp.games.length).toBe(1);
    expect(comp.charters[0].skaters.length).toBe(2);
    expect(pageState.data.title).toBe('Spring');
    expect(action('New Game').visible).toBe(true);
  });

  it('a new event is saved when the name and dates are filled in, and opens afterwards', () => {
    const comp = configure();
    expect(service.getGames).not.toHaveBeenCalled();
    expect(comp.canSave).toBe(false);
    comp.set('name', input('Autumn'));
    comp.set('startDate', input('2026-10-03'));
    // A one-day event follows the first day until the last day is chosen.
    expect(comp.endDate).toBe('2026-10-03');
    expect(comp.canSave).toBe(true);
    comp.save();
    expect(service.createEvent).toHaveBeenCalledWith({
      name: 'Autumn',
      startDate: '2026-10-03',
      endDate: '2026-10-03',
      venue: '',
      notes: '',
      sheetUrl: '',
      contactRetentionWeeks: 2
    });
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 77]);
  });

  it('shows the server error when saving fails', () => {
    const comp = configure(5);
    service.updateEvent.mockReturnValue(throwError(() => ({error: {endDate: 'The end date cannot be before the start date'}})));
    comp.save();
    expect(comp.errors['endDate']).toContain('end date');
    expect(notificationService.show).toHaveBeenCalled();
  });

  it('people without edit rights cannot save or delete', () => {
    const comp = configure(5, [Action.READ]);
    expect(comp.canEdit).toBe(false);
    expect(action('Save').visible).toBe(false);
    expect(action('Delete').visible).toBe(false);
  });

  it('deletes an event after confirmation and returns to the list', () => {
    configure(5);
    action('Delete').onClick!();
    const options = dialogService.show.mock.calls[0][0];
    options.onConfirm();
    expect(service.deleteEvent).toHaveBeenCalledWith(5);
    expect(router.navigate).toHaveBeenCalledWith(['/planning']);
  });

  it('lists the officials who applied and offers only those who did not apply yet', () => {
    const comp = configure(5);
    expect(comp.officialName(1)).toBe('Quagga');
    expect(comp.availableOfficialIds).toEqual([2]);
  });

  it('marks an application as withdrawn and warns when that official is still in a crew', () => {
    const comp = configure(5);
    comp.setStatus(comp.applications[0], 'withdrawn');
    expect(service.updateApplication).toHaveBeenCalledWith(8, {status: 'withdrawn'});
    expect(comp.applications[0].status).toBe('withdrawn');
    expect(notificationService.show).toHaveBeenCalled();
  });

  it('adds an official with chosen positions, marking skating or non-skating from them, and removes one', () => {
    const comp = configure(5);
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
    const comp = configure(5);
    comp.sheetUrl = ' https://docs.google.com/spreadsheets/d/abc/edit ';
    comp.importFromSheet('officials');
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

  it('shows "needs manual review" when the sheet cannot be read', () => {
    const comp = configure(5);
    service.importSheet.mockReturnValue(of({status: 'needs-review', message: 'The sheet is private or does not exist.'}));
    comp.importFromSheet('rosters');
    expect(comp.importFailed).toBe(true);
    expect(comp.importLines).toEqual(['Needs manual review: The sheet is private or does not exist.']);
  });

  it('shows what the sheet would change for officials already in a crew and updates only the ticked ones', () => {
    const comp = configure(5);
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
    comp.importFromSheet('officials');
    expect(comp.importConflicts.length).toBe(1);
    expect(comp.describeConflict(conflict)).toBe('positions: HNSO, JT → JT; appliesSo: - → no');
    comp.toggleConflict(8, true);
    comp.applyChosenConflicts();
    expect(service.importSheet).toHaveBeenLastCalledWith('officials', expect.objectContaining({eventId: 5, applyFor: [8]}));
  });
});
