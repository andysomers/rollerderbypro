import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of} from 'rxjs';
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

  function configure(sheetUrl = '') {
    service = {
      getEvent: vi.fn().mockReturnValue(of({...event, sheetUrl})),
      previewImport: vi.fn().mockReturnValue(of({status: 'ok', items})),
      importSheet: vi
        .fn()
        .mockImplementation((kind: string) =>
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
    const params = convertToParamMap({eventId: '5'});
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

  it('checks the remembered sheet by itself and ticks everything it recognised', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    expect(service.previewImport).toHaveBeenCalledWith({eventId: 5, sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit'});
    expect(comp.items.length).toBe(3);
    expect([...comp.chosen]).toEqual(['IGRF', 'Officials responses', 'Team Rosters']);
    expect(pageState.data.title).toBe('Spring: import');
  });

  it('imports the ticked tabs officials first, then rosters and the game, and shows what happened', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    comp.toggle('Team Rosters', false);
    comp.importChosen();
    expect(service.importSheet.mock.calls.map((c: any[]) => c[0])).toEqual(['officials', 'igrf']);
    expect(service.importSheet.mock.calls[1][1]).toMatchObject({eventId: 5, tab: 'IGRF'});
    expect(comp.lines.some(l => l.includes('game created with 4 skaters on the roster'))).toBe(true);
    expect(comp.lines.some(l => l.includes('2 new officials'))).toBe(true);
    expect(comp.conflicts.length).toBe(1);
  });

  it('updates only the ticked applications of officials who are already in a crew', () => {
    const comp = configure('https://docs.google.com/spreadsheets/d/abc/edit');
    comp.importChosen();
    comp.toggleConflict(8, true);
    comp.applyChosenConflicts();
    expect(service.importSheet).toHaveBeenLastCalledWith('officials', expect.objectContaining({tab: 'Officials responses', applyFor: [8]}));
  });

  it('shows "needs manual review" when nothing in the sheet was recognised', () => {
    const comp = configure();
    service.previewImport.mockReturnValue(of({status: 'needs-review', message: 'The sheet is private or does not exist.'}));
    comp.sheetUrl = 'https://docs.google.com/spreadsheets/d/zzz/edit';
    comp.check();
    expect(comp.items).toEqual([]);
    expect(comp.message).toBe('Needs manual review: The sheet is private or does not exist.');
  });
});
