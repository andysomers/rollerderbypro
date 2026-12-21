import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, Subject} from 'rxjs';
import {PlanningEventImportComponent} from './planning-event-import.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';

const event = {
  id: 5,
  name: 'Spring',
  startDate: '2026-04-12',
  endDate: '2026-04-12',
  venue: '',
  notes: '',
  contactRetentionWeeks: 2,
  sheetUrl: ''
};
const items = [
  {tab: 'IGRF', kind: 'igrf', summary: 'One Love vs Crime City, game 1', warnings: []},
  {tab: 'Officials responses', kind: 'officials', summary: '27 applicants', warnings: []},
  {tab: 'Team Rosters', kind: 'rosters', summary: '2 teams', warnings: []}
];

describe('PlanningEventImportComponent', () => {
  let service: any, router: any, pageState: PageState;

  function configure(sheetUrl = '', eventId: string | null = '5') {
    service = {
      getEvent: vi.fn().mockReturnValue(of({...event, sheetUrl})),
      previewImport: vi.fn().mockReturnValue(of({status: 'ok', items})),
      importSheet: vi.fn().mockImplementation((kind: string) =>
        of({
          status: 'ok',
          tab: 'T',
          officialsCreated: 2,
          officialsUpdated: 0,
          applicationsCreated: 2,
          applicationsUpdated: 0,
          chartersCreated: 1,
          skatersAdded: 4,
          gameCreated: true,
          rosterSkaters: 4,
          rosterTeams: 2,
          conflicts:
            kind === 'officials'
              ? [{applicationId: 8, official: 'Quagga', current: {positions: ['HR']}, incoming: {positions: ['JT']}}]
              : []
        })
      )
    };
    router = {navigate: vi.fn()};
    pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    const params = convertToParamMap(eventId ? {eventId} : {});
    TestBed.configureTestingModule({
      providers: [
        PlanningEventImportComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: {show: vi.fn()}},
        {provide: PageService, useValue: pageService},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningEventImportComponent);
    comp.ngOnInit();
    return comp;
  }

  it('starts with an empty link, checks the remembered sheet only when asked, then ticks everything it recognised', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    expect(comp.sheetUrl).toBe('');
    expect(service.previewImport).not.toHaveBeenCalled();
    expect(comp.items.length).toBe(0);
    comp.check();
    expect(service.previewImport).toHaveBeenCalledWith({eventId: 5, sheetUrl: ''});
    expect(comp.items.length).toBe(3);
    expect([...comp.chosen]).toEqual(['IGRF', 'Officials responses', 'Team Rosters']);
    expect(pageState.data.title).toBe('Spring: import');
  });

  it('is busy while the sheet is being checked, and ignores a second click', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    const pending = new Subject<any>();
    service.previewImport.mockReturnValue(pending);
    comp.check();
    comp.check();
    expect(comp.checking).toBe(true);
    expect(service.previewImport).toHaveBeenCalledTimes(1);
    pending.next({status: 'ok', items});
    expect(comp.checking).toBe(false);
  });

  it('selects the whole link when the field gets focus, so a new link replaces it', () => {
    const comp = configure();
    comp.sheetUrl = 'https://docs.google.com/spreadsheets/d/abc/edit';
    const input = document.createElement('input');
    input.value = comp.sheetUrl;
    comp.selectAll({target: input} as unknown as Event);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, comp.sheetUrl.length]);
  });

  it('imports the ticked tabs officials first, then rosters and the game, and shows what happened', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    comp.check();
    comp.toggle('Team Rosters', false);
    comp.importChosen();
    expect(service.importSheet.mock.calls.map((c: any[]) => c[0])).toEqual(['officials', 'igrf']);
    expect(service.importSheet.mock.calls[1][1]).toMatchObject({eventId: 5, tab: 'IGRF'});
    expect(comp.lines.some(l => l.includes('game created with 4 skaters on the rosters'))).toBe(true);
    expect(comp.lines.some(l => l.includes('2 new officials'))).toBe(true);
    expect(comp.conflicts.length).toBe(1);
    expect(comp.sheetUrl).toBe('');
  });

  it('updates only the ticked applications of officials who are already in a crew', () => {
    const comp = configure();
    comp.sheetUrl = 'https://docs.google.com/spreadsheets/d/abc/edit';
    comp.check();
    comp.importChosen();
    comp.toggleConflict(8, true);
    comp.applyChosenConflicts();
    expect(service.importSheet).toHaveBeenLastCalledWith(
      'officials',
      expect.objectContaining({tab: 'Officials responses', applyFor: [8], sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit'})
    );
  });

  it('shows "needs manual review" when nothing in the sheet was recognised', () => {
    const comp = configure();
    service.previewImport.mockReturnValue(of({status: 'needs-review', message: 'The sheet is private or does not exist.'}));
    comp.sheetUrl = 'https://docs.google.com/spreadsheets/d/zzz/edit';
    comp.check();
    expect(comp.items).toEqual([]);
    expect(comp.message).toBe('Needs manual review: The sheet is private or does not exist.');
  });

  it('starts a new event from the sheet: venue and dates are proposed, the name is typed, and the event is created before importing', () => {
    const comp = configure('', null);
    expect(pageState.data.title).toBe('New event from a sheet');
    service.previewImport.mockReturnValue(
      of({
        status: 'ok',
        items,
        proposal: {venue: 'Sporthal Kiel', startDate: '2026-03-13', endDate: '2026-03-15'},
        warnings: ['Two venues named']
      })
    );
    service.createEvent = vi.fn().mockImplementation((body: any) => of({...event, ...body, id: 9}));
    comp.sheetUrl = 'https://docs.google.com/spreadsheets/d/abc/edit';
    comp.check();
    expect(service.previewImport).toHaveBeenCalledWith({sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit'});
    expect([comp.venue, comp.startDate, comp.endDate, comp.name]).toEqual(['Sporthal Kiel', '2026-03-13', '2026-03-15', '']);
    expect(comp.proposalWarnings).toEqual(['Two venues named']);
    expect(comp.canStart).toBe(false);
    comp.name = 'Spring Triple Header';
    expect(comp.canStart).toBe(true);
    comp.importChosen();
    expect(service.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({name: 'Spring Triple Header', venue: 'Sporthal Kiel', startDate: '2026-03-13', endDate: '2026-03-15'})
    );
    expect(service.importSheet.mock.calls[0][1]).toMatchObject({eventId: 9});
    expect(pageState.data.title).toBe('Spring Triple Header: import');
  });
});
