import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import {of, Subject, throwError} from 'rxjs';
import {PlanningComponent} from './planning.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';

const events = [
  {
    id: 1,
    name: 'Spring Triple Header',
    startDate: '2026-04-12',
    endDate: '2026-04-12',
    venue: 'Sporthal Kiel',
    notes: '',
    contactRetentionWeeks: 2
  },
  {id: 2, name: 'Autumn Scrimmage', startDate: '2026-10-03', endDate: '2026-10-04', venue: 'Rink', notes: '', contactRetentionWeeks: 2}
];

describe('PlanningComponent', () => {
  let planningService: any, notificationService: any, router: any, pageState: PageState;

  function configure(canWrite = true, result = of(events)) {
    planningService = {getEvents: vi.fn().mockReturnValue(result)};
    notificationService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    TestBed.configureTestingModule({
      providers: [
        PlanningComponent,
        {provide: PlanningService, useValue: planningService},
        {provide: NotificationService, useValue: notificationService},
        {provide: SessionService, useValue: {hasScope: () => of(canWrite)}},
        {provide: PageService, useValue: pageService},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningComponent);
    comp.ngOnInit();
    return comp;
  }

  it('lists the events and filters them with the search box', () => {
    const comp = configure();
    expect(comp.loading).toBe(false);
    expect(comp.filteredEvents.map(e => e.name)).toEqual(['Spring Triple Header', 'Autumn Scrimmage']);
    comp.search('kiel');
    expect(comp.filteredEvents.map(e => e.id)).toEqual([1]);
  });

  it('hides the New Event action from people who cannot write', () => {
    configure(false);
    expect(pageState.data.allActions.find(a => a.text === 'New Event')!.visible).toBe(false);
  });

  it('lets people who can write start a new event, and opens an event', () => {
    const comp = configure(true);
    const action = pageState.data.allActions.find(a => a.text === 'New Event')!;
    expect(action.visible).toBe(true);
    action.onClick!();
    expect(router.navigate).toHaveBeenCalledWith(['/planning/new']);
    comp.goToEvent(2);
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 2]);
  });

  it('reports a failed load', () => {
    const comp = configure(true, throwError(() => new Error('x')) as any);
    expect(comp.loading).toBe(false);
    expect(notificationService.show).toHaveBeenCalled();
  });

  it('a page that was left cannot change the header of the page opened afterwards when the session is refreshed', () => {
    const session$ = new Subject<boolean>();
    const invoke = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        PlanningComponent,
        {provide: PlanningService, useValue: {getEvents: () => of(events)}},
        {provide: NotificationService, useValue: {show: vi.fn()}},
        {provide: SessionService, useValue: {hasScope: () => session$}},
        {provide: PageService, useValue: {invoke}},
        {provide: Router, useValue: {navigate: vi.fn()}}
      ]
    });
    TestBed.inject(PlanningComponent);
    session$.next(true);
    const calls = invoke.mock.calls.length;
    TestBed.resetTestingModule(); // leaving the page destroys the component
    session$.next(true);
    expect(invoke.mock.calls.length).toBe(calls);
  });
});
