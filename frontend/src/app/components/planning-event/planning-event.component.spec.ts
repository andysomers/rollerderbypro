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
const charter = {id: 3, eventId: 5, teamName: 'POD', leagueName: 'Rainy Rollers', skaters: [{id: 1}, {id: 2}]};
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
    expect(comp.charterLabel(comp.charters[0])).toBe('Rainy Rollers: POD');
    expect(pageState.data.title).toBe('Spring');
    expect(action('New Game')).toBeUndefined();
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

  it('games are listed per day, for a one-day event too, with an add button per day that pre-fills the day', () => {
    const comp = configure(5);
    expect(comp.days.map(d => d.date)).toEqual(['2026-04-12']);
    service.getEvent.mockReturnValue(of({...event, startDate: '2026-04-12', endDate: '2026-04-14'}));
    comp.refresh();
    expect(comp.days.map(d => d.date)).toEqual(['2026-04-12', '2026-04-13', '2026-04-14']);
    expect(comp.days[0].games.length).toBe(1);
    expect(comp.days[1].games.length).toBe(0);
    comp.addGame('2026-04-13');
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'games', 'new'], {queryParams: {date: '2026-04-13'}});
  });

  it('the new charter button sits in the charters section, not in the page buttons', () => {
    const comp = configure(5);
    expect(action('New Charter')).toBeUndefined();
    comp.addCharter();
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'charters', 'new']);
  });

  it('has Officials and Import buttons next to Save and Delete', () => {
    configure(5);
    action('Officials').onClick!();
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'officials']);
    action('Import').onClick!();
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'import']);
  });

  it('people without edit rights see Officials but not Import', () => {
    configure(5, [Action.READ]);
    expect(action('Import').visible).toBe(false);
    expect(action('Officials').visible).toBe(true);
  });
});
