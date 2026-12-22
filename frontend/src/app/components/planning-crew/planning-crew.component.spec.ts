import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {NEVER, of, throwError} from 'rxjs';
import {PlanningCrewComponent} from './planning-crew.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {ScreenService} from '../../services/screen.service';
import {UserStorageService} from '../../services/user-storage.service';
import {PageState} from '../../models/page.state';
import {ScreenSize} from '../../models/screen-size';
import {Action} from '../../models/action';

const event = {id: 5, name: 'Spring', startDate: '2026-04-11', endDate: '2026-04-12', venue: 'Kiel', notes: '', contactRetentionWeeks: 2};
const game = (id: number, startTime: string) => ({
  id,
  eventId: 5,
  sequence: id,
  startTime,
  venue: '',
  homeTeamName: `H${id}`,
  awayTeamName: `A${id}`
});
const games = [game(1, '2026-04-11T10:00:00'), game(2, '2026-04-11T12:00:00'), game(3, '2026-04-12T10:00:00')];
const positions = [
  {code: 'HR', name: 'Head Referee', kind: 'so', slots: 1},
  {code: 'OPR', name: 'Outside Pack Referee', kind: 'so', slots: 3},
  {code: 'HNSO', name: 'Head NSO', kind: 'nso', slots: 1}
];
const officials = [
  {id: 1, derbyName: 'Quagga'},
  {id: 2, derbyName: 'Denial'},
  {id: 3, derbyName: 'Zebra'},
  {id: 4, derbyName: 'Gone'}
];
const application = (officialId: number, positions: string[], levels: Record<string, number> = {}, status = 'active') => ({
  id: officialId,
  eventId: 5,
  officialId,
  positions,
  positionLevels: levels,
  status
});
const applications = [
  application(1, ['HR', 'OPR'], {HR: 2, OPR: 1}),
  application(2, ['HR'], {HR: 1}),
  application(4, ['HR'], {HR: 1}, 'withdrawn')
];
const entry = (
  id: number,
  gameId: number,
  position: string,
  slot: number,
  officialId: number,
  name: string,
  choice: string,
  version = 1
) => ({
  id,
  gameId,
  position,
  slot,
  officialId,
  officialName: name,
  version,
  choice
});

describe('PlanningCrewComponent', () => {
  let service: any, notificationService: any, storage: any, comp: PlanningCrewComponent, pageState: PageState;
  let entries: any[];

  function configure(actions: Action[] = [Action.EDIT], stored?: unknown, screen = ScreenSize.XXL_MAX) {
    entries = [
      entry(10, 1, 'HR', 1, 1, 'Quagga', 'second'),
      entry(11, 2, 'HR', 1, 1, 'Quagga', 'second'),
      entry(12, 3, 'HR', 1, 3, 'Zebra', 'not-applied')
    ];
    service = {
      getEvent: vi.fn().mockReturnValue(of(event)),
      getEventActions: vi.fn().mockReturnValue(of(actions)),
      getGames: vi.fn().mockReturnValue(of(games)),
      getPositions: vi.fn().mockReturnValue(of(positions)),
      getOfficials: vi.fn().mockReturnValue(of(officials)),
      getApplications: vi.fn().mockReturnValue(of(applications)),
      getEventCrew: vi.fn().mockImplementation(() => of(entries)),
      getEventChanges: vi.fn().mockReturnValue(of({changes: [], cursor: 7})),
      getCrewTotals: vi.fn().mockReturnValue(of([])),
      getEventCrews: vi.fn().mockReturnValue(of([{id: 1, eventId: 5, name: 'Blue', sortOrder: 0, members: [], gameIds: [1]}])),
      getEventRoles: vi.fn().mockReturnValue(of([])),
      getGameCrews: vi.fn().mockReturnValue(of([{gameId: 1, crewId: 1, pins: []}])),
      createCrew: vi.fn().mockReturnValue(of({})),
      updateCrew: vi.fn().mockReturnValue(of({})),
      deleteCrew: vi.fn().mockReturnValue(of(undefined)),
      createOfficial: vi.fn().mockReturnValue(of({id: 9, derbyName: 'Newbie'})),
      setGameCrew: vi.fn().mockReturnValue(of({})),
      updateApplication: vi.fn().mockImplementation((id: number, body: object) => of({...applications.find(a => a.id === id), ...body}))
    };
    notificationService = {show: vi.fn()};
    storage = {get: vi.fn().mockReturnValue(stored), set: vi.fn()};
    pageState = PageState.create({} as Router);
    const params = convertToParamMap({eventId: '5'});
    TestBed.configureTestingModule({
      providers: [
        PlanningCrewComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: PageService, useValue: {invoke: (fn: (p: PageState) => PageState) => (pageState = fn(pageState))}},
        {provide: ScreenService, useValue: {size$: of(screen)}},
        {provide: UserStorageService, useValue: storage},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: {navigate: vi.fn()}}
      ]
    });
    comp = TestBed.inject(PlanningCrewComponent);
    comp.ngOnInit();
    return comp;
  }

  const row = (position: string, slot = 1) => comp.sections.flatMap(s => s.rows).find(r => r.position === position && r.slot === slot)!;

  afterEach(() => comp.ngOnDestroy());

  it('shows the games in columns grouped by day and the skating places as rows', () => {
    configure();
    expect(pageState.data.title).toBe('Spring: crew planning');
    expect(comp.days.map(d => [d.date, d.games.length])).toEqual([
      ['2026-04-11', 2],
      ['2026-04-12', 1]
    ]);
    expect(comp.sections.map(s => s.kind)).toEqual(['so']);
    expect(comp.sections[0].rows.map(r => r.label)).toEqual(['HR', 'OPR 1', 'OPR 2', 'OPR 3']);
    expect(comp.entry(1, row('HR'))?.officialName).toBe('Quagga');
    expect(pageState.data.contentWide).toBe(true);
  });

  it('shows skating and non-skating officials one at a time, or both on one page, and remembers the choice per user', () => {
    configure();
    comp.setView({kind: 'nso'});
    expect(comp.sections.map(s => s.kind)).toEqual(['nso']);
    comp.setView({all: true});
    expect(comp.sections.map(s => s.kind)).toEqual(['so', 'nso']);
    expect(storage.set).toHaveBeenLastCalledWith('planning.crewView', {all: true, kind: 'nso'});
  });

  it('starts with the view the user chose last time', () => {
    configure([Action.EDIT], {all: true, kind: 'so'});
    expect(comp.sections.map(s => s.kind)).toEqual(['so', 'nso']);
  });

  it('colours a cell by how the position matches what the official applied for', () => {
    configure();
    expect(comp.cellClass(1, row('HR'))['choice-second']).toBe(true);
    expect(comp.cellClass(3, row('HR'))['choice-not-applied']).toBe(true);
    expect(comp.cellClass(1, row('OPR'))['filled']).toBe(false);
  });

  it('colours an official without an application as "did not apply", so the name stays readable', () => {
    configure();
    entries.push(entry(13, 1, 'OPR', 1, 9, 'Newbie', null as never));
    comp.load();
    expect(comp.cellClass(1, row('OPR'))['choice-not-applied']).toBe(true);
  });

  it('adds an official by hand to a cell: created for the event and put in the place', () => {
    configure();
    comp.openEditor(1, row('OPR'));
    comp.startHand();
    comp.onHandName({target: {value: ' Newbie '}} as unknown as Event);
    comp.addByHand();
    expect(service.createOfficial).toHaveBeenCalledWith(5, 'Newbie');
    expect(service.createCrew).toHaveBeenCalledWith({gameId: 1, position: 'OPR', slot: 1, officialId: 9});
  });

  it('moves the popup back into the window when the Add and Back buttons would end below it', async () => {
    configure();
    const popup = document.createElement('div');
    popup.dataset['testid'] = 'cell-editor';
    popup.scrollTop = 40;
    popup.getBoundingClientRect = () => ({top: window.innerHeight - 60, bottom: window.innerHeight + 90}) as DOMRect;
    document.body.appendChild(popup);
    comp.openEditor(1, row('OPR'));
    comp.startHand();
    await new Promise(resolve => setTimeout(resolve));
    popup.remove();
    expect(parseFloat(comp.editor!.style['top'])).toBe(window.innerHeight - 60 - 98);
    expect(comp.editor!.style['bottom']).toBeUndefined();
    expect(popup.scrollTop).toBe(0);
  });

  it('shows why an official could not be added by hand', () => {
    configure();
    service.createOfficial.mockReturnValue(throwError(() => ({error: {derbyName: ['An official with this derby name already exists']}})));
    comp.openEditor(1, row('OPR'));
    comp.startHand();
    comp.onHandName({target: {value: 'Quagga'}} as unknown as Event);
    comp.addByHand();
    expect(comp.editor?.error).toBe('An official with this derby name already exists');
    expect(service.createCrew).not.toHaveBeenCalled();
  });

  it('highlights every cell of the official the mouse is over', () => {
    configure();
    comp.setHover(1, row('HR'));
    expect(comp.cellClass(2, row('HR'))['highlight']).toBe(true);
    expect(comp.cellClass(3, row('HR'))['highlight']).toBe(false);
    comp.setHover();
    expect(comp.cellClass(2, row('HR'))['highlight']).toBe(false);
  });

  it('suggests the applicants of the event and those added by hand: for the position first, first choice before second, and not those who withdrew', () => {
    configure();
    comp.openEditor(1, row('OPR'));
    expect(comp.suggestions.map(s => [s.official.derbyName, s.choice])).toEqual([
      ['Quagga', 'first'],
      ['Denial', 'not-applied'],
      ['Zebra', null]
    ]);
    comp.openEditor(2, row('HR'));
    expect(comp.suggestions.map(s => s.official.derbyName)).toEqual(['Denial', 'Quagga', 'Zebra']);
    comp.onQuery({target: {value: 'gon'}} as unknown as Event);
    expect(comp.suggestions).toEqual([]);
  });

  it('does not offer an official who already holds a position in the game, unless a head adds one more position', () => {
    configure();
    entries.push(entry(13, 1, 'OPR', 1, 1, 'Quagga', 'first'), entry(14, 1, 'OPR', 2, 2, 'Denial', 'not-applied'));
    comp.load();
    // Quagga is HR + OPR (a head and one more), Denial is OPR only: neither can take a third place or a second place of the same kind
    comp.openEditor(1, row('OPR', 3));
    expect(comp.suggestions.map(s => s.official.derbyName)).toEqual(['Zebra']);
    // the cell being edited does not count against its own official
    comp.openEditor(1, row('OPR', 2));
    expect(comp.suggestions.map(s => s.official.derbyName)).toEqual(['Denial', 'Zebra']);
    // in game 2 Quagga is only HR, so a head may still take one other position
    comp.openEditor(2, row('OPR', 1));
    expect(comp.suggestions.map(s => s.official.derbyName)).toEqual(['Quagga', 'Denial', 'Zebra']);
  });

  it('puts an official in an empty place and loads the grid again', () => {
    configure();
    comp.openEditor(1, row('OPR', 2));
    comp.pick(officials[0] as never);
    expect(service.createCrew).toHaveBeenCalledWith({gameId: 1, position: 'OPR', slot: 2, officialId: 1});
    expect(comp.editor).toBeUndefined();
    expect(service.getEventCrew).toHaveBeenCalledTimes(2);
  });

  it('changes and clears a filled place using the version that was on screen', () => {
    configure();
    comp.openEditor(1, row('HR'));
    comp.pick(officials[1] as never);
    expect(service.updateCrew).toHaveBeenCalledWith(10, {officialId: 2, version: 1});
    comp.openEditor(2, row('HR'));
    comp.clear();
    expect(service.deleteCrew).toHaveBeenCalledWith(11, 1);
  });

  it('shows a conflict when someone changed the cell meanwhile, and applies your change on top when asked', () => {
    configure();
    const theirs = entry(10, 1, 'HR', 1, 3, 'Zebra', 'not-applied', 2);
    service.updateCrew.mockReturnValueOnce(throwError(() => ({status: 409, error: {message: 'Changed by Ann', current: theirs}})));
    comp.openEditor(1, row('HR'));
    comp.pick(officials[1] as never);
    expect(comp.editor?.conflict?.message).toBe('Changed by Ann');
    expect(comp.editor?.conflict?.current?.officialName).toBe('Zebra');
    comp.applyMine();
    expect(service.updateCrew).toHaveBeenLastCalledWith(10, {officialId: 2, version: 2});
    expect(comp.editor).toBeUndefined();
  });

  it('lets you apply your change over someone who filled the same empty place', () => {
    configure();
    service.createCrew.mockReturnValueOnce(throwError(() => ({status: 409, error: {message: 'OPR 1 was just filled by someone else.'}})));
    comp.openEditor(1, row('OPR'));
    comp.pick(officials[1] as never);
    entries.push(entry(20, 1, 'OPR', 1, 3, 'Zebra', 'applied', 4)); // what the reload shows
    comp.load();
    comp.applyMine();
    expect(service.updateCrew).toHaveBeenCalledWith(20, {officialId: 2, version: 4});
  });

  it('ignores an answer to a poll that started before the grid was loaded again', () => {
    configure();
    let answer: (feed: unknown) => void = () => undefined;
    service.getEventChanges.mockReturnValueOnce({subscribe: (observer: {next: (feed: unknown) => void}) => (answer = observer.next)});
    comp.poll();
    comp.load();
    answer({changes: [{id: 9, gameId: 1, by: 'Me', text: 'added Quagga as HR 1', at: '', after: {position: 'HR', slot: 1}}], cursor: 9});
    expect(comp.othersEdited).toBe(false);
  });

  it('does not poll while the grid reloads after your own change', () => {
    configure();
    service.getEventCrew.mockReturnValueOnce(NEVER);
    comp.load();
    service.getEventChanges.mockClear();
    comp.poll();
    expect(service.getEventChanges).not.toHaveBeenCalled();
    expect(comp.othersEdited).toBe(false);
  });

  it('does not take your own save for someone else\'s change when a poll is on its way', () => {
    configure();
    let answer: (feed: unknown) => void = () => undefined;
    service.getEventChanges.mockReturnValueOnce({subscribe: (observer: {next: (feed: unknown) => void}) => (answer = observer.next)});
    comp.poll();
    comp.openEditor(1, row('OPR'));
    comp.pick(officials[1] as never);
    answer({changes: [{id: 9, gameId: 1, by: 'Me', text: 'added Zebra as OPR 1', at: '', after: {position: 'OPR', slot: 1}}], cursor: 9});
    expect(comp.othersEdited).toBe(false);
  });

  it('keeps their change when you choose to', () => {
    configure();
    service.updateCrew.mockReturnValueOnce(throwError(() => ({status: 409, error: {message: 'Changed by Ann', current: null}})));
    comp.openEditor(1, row('HR'));
    comp.pick(officials[1] as never);
    comp.keepTheirs();
    expect(comp.editor).toBeUndefined();
    expect(service.updateCrew).toHaveBeenCalledTimes(1);
  });

  it('shows what the server refused in the editor', () => {
    configure();
    service.createCrew.mockReturnValueOnce(throwError(() => ({status: 400, error: {officialId: 'Gone has withdrawn'}})));
    comp.openEditor(1, row('OPR'));
    comp.pick(officials[3] as never);
    expect(comp.editor?.error).toBe('Gone has withdrawn');
  });

  it('polls every few seconds and tells you when others changed cells, also the one you are editing', () => {
    configure();
    comp.openEditor(1, row('HR'));
    expect(service.getEventChanges).toHaveBeenLastCalledWith(5);
    service.getEventChanges.mockReturnValueOnce(
      of({
        changes: [
          {
            id: 8,
            gameId: 1,
            by: 'Ann',
            text: 'changed Quagga to Denial as HR 1',
            at: '',
            after: {position: 'HR', slot: 1, officialName: 'Denial'}
          }
        ],
        cursor: 8
      })
    );
    service.getEventChanges.mockReturnValueOnce(of({changes: [], cursor: 8})); // the reload after the change
    vi.useFakeTimers();
    comp.poll();
    expect(service.getEventChanges).toHaveBeenCalledWith(5, 7);
    expect(comp.othersEdited).toBe(true);
    expect(comp.cellClass(1, row('HR'))['touched']).toBe(true);
    expect(comp.editor?.changedBy).toBe('Ann');
    expect(service.getEventCrew).toHaveBeenCalledTimes(2);
    comp.poll();
    expect(service.getEventChanges).toHaveBeenLastCalledWith(5, 8);
    vi.advanceTimersByTime(2900);
    expect(comp.othersEdited).toBe(true);
    vi.advanceTimersByTime(200);
    expect(comp.othersEdited).toBe(false);
    vi.useRealTimers();
  });

  it('does not reload when nobody changed anything', () => {
    configure();
    comp.poll();
    expect(service.getEventCrew).toHaveBeenCalledTimes(1);
    expect(comp.othersEdited).toBe(false);
  });

  it('is view only without the edit action', () => {
    configure([]);
    comp.openEditor(1, row('OPR'));
    expect(comp.editor).toBeUndefined();
  });

  it('sets the crew of a game', () => {
    configure();
    comp.setGameCrew(games[1], {target: {value: '1'}} as unknown as Event);
    expect(service.setGameCrew).toHaveBeenCalledWith(2, 1);
    comp.setGameCrew(games[1], {target: {value: ''}} as unknown as Event);
    expect(service.setGameCrew).toHaveBeenLastCalledWith(2, null);
    expect(comp.crewName(1)).toBe('Blue');
  });

  it('does not show the grid on a narrow screen', () => {
    configure([Action.EDIT], undefined, ScreenSize.M_876);
    expect(comp.narrow).toBe(true);
  });

  it('shows the grid on a screen as wide as a tablet held sideways', () => {
    configure([Action.EDIT], undefined, ScreenSize.L_1200);
    expect(comp.narrow).toBe(false);
  });

  it('adds, edits and removes the notes of an official from the planning view', () => {
    configure();
    comp.openNotes(1);
    comp.notesDialog!.notes = ' Prefers evenings ';
    comp.saveNotes();
    expect(service.updateApplication).toHaveBeenCalledWith(1, {statusNote: 'Prefers evenings'});
    expect(comp.notes).toEqual({1: 'Prefers evenings'});
    comp.openNotes(1);
    comp.saveNotes(true);
    expect(service.updateApplication).toHaveBeenLastCalledWith(1, {statusNote: ''});
    expect(comp.notes).toEqual({});
  });

  it('does not open the notes of an official without an application', () => {
    configure();
    comp.openNotes(3);
    expect(comp.notesDialog).toBeUndefined();
  });

  it('does not open the notes in view only mode', () => {
    configure([]);
    comp.openNotes(1);
    expect(comp.notesDialog).toBeUndefined();
  });
});
