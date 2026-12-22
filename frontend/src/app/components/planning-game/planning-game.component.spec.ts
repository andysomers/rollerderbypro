import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of} from 'rxjs';
import {PlanningGameComponent, toLocalInput} from './planning-game.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {SessionService} from '../../services/session.service';
import {PageState} from '../../models/page.state';

const skaters = [1, 2, 3].map(id => ({id, charterId: 3, derbyName: `Skater ${id}`, derbyNumber: `0${id}`, pronouns: '', isCaptain: false}));
const homeCharter = {id: 3, eventId: 5, teamName: 'POD', leagueName: '', skaters};
const awayCharter = {id: 4, eventId: 5, teamName: 'Wet City', leagueName: 'Rainy Rollers', skaters: []};
const game = {
  id: 9,
  eventId: 5,
  sequence: 1,
  startTime: '2026-04-12T10:00:00Z',
  venue: 'Kiel',
  homeCharterId: 3,
  awayCharterId: 4,
  homeTeamName: 'POD',
  awayTeamName: 'Wet City'
};

describe('PlanningGameComponent', () => {
  let service: any, notificationService: any, router: any, pageState: PageState;

  function configure(gameId?: number, date?: string) {
    service = {
      getGame: vi.fn().mockReturnValue(of(game)),
      getCharters: vi.fn().mockReturnValue(of([homeCharter, awayCharter])),
      getRoster: vi.fn().mockReturnValue(of({home: [1, 2], away: []})),
      createGame: vi.fn().mockReturnValue(of({...game, id: 55})),
      updateGame: vi.fn().mockReturnValue(of(game)),
      saveRoster: vi.fn().mockImplementation((_: number, roster: any) => of({home: roster.home, away: roster.away}))
    };
    notificationService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    pageState = PageState.create({} as Router);
    const pageService = {invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => (pageState = fn(pageState)))};
    const params = convertToParamMap({eventId: '5', ...(gameId === undefined ? {} : {gameId: String(gameId)})});
    TestBed.configureTestingModule({
      providers: [
        PlanningGameComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: DialogService, useValue: {show: vi.fn()}},
        {provide: SessionService, useValue: {hasScope: () => of(true)}},
        {provide: PageService, useValue: pageService},
        {
          provide: ActivatedRoute,
          useValue: {paramMap: of(params), snapshot: {paramMap: params, queryParamMap: convertToParamMap(date ? {date} : {})}}
        },
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningGameComponent);
    comp.ngOnInit();
    return comp;
  }

  it('shows the game with its charters and the skaters already on the roster', () => {
    const comp = configure(9);
    expect(comp.homeTeamName).toBe('POD');
    expect(comp.charterOf('home')!.skaters.length).toBe(3);
    expect([...comp.roster.home]).toEqual([1, 2]);
    expect(comp.startTime).toBe(toLocalInput(game.startTime));
    expect(pageState.data.title).toBe('POD vs Wet City');
  });

  it('the roster follows the saved charters, not an unsaved choice in the form', () => {
    const comp = configure(9);
    comp.setCharter('home', 4);
    expect(comp.charterOf('home')!.id).toBe(3);
  });

  it('a skater can be on the charter but left out of the roster of this game', () => {
    const comp = configure(9);
    comp.toggleRoster('home', 3, true);
    comp.toggleRoster('home', 1, false);
    comp.saveRoster();
    expect(service.saveRoster).toHaveBeenCalledWith(9, {home: [2, 3], away: []});
    expect([...comp.roster.home]).toEqual([2, 3]);
  });

  it('choosing a charter fills in the team name, and a new game is created with a UTC time', () => {
    const comp = configure();
    expect(comp.canSave).toBe(false);
    comp.startTime = '2026-04-12T12:00';
    comp.setCharter('home', 3);
    comp.setCharter('away', 4);
    expect(comp.charterRenderer(4).text).toEqual(['Rainy Rollers: Wet City']);
    expect(comp.charterRenderer(3).text).toEqual(['POD']);
    expect(comp.awayTeamName).toBe('Wet City');
    expect(comp.homeTeamName).toBe('POD');
    comp.save();
    const body = service.createGame.mock.calls[0][0];
    expect(body).toMatchObject({eventId: 5, homeCharterId: 3, awayCharterId: 4, awayTeamName: 'Wet City'});
    expect(body.startTime).toBe(new Date('2026-04-12T12:00').toISOString());
    expect(router.navigate).toHaveBeenCalledWith(['/planning', 5, 'games', 55]);
  });

  it('a new game added under a day of the event starts on that day', () => {
    const comp = configure(undefined, '2026-04-13');
    expect(comp.startTime).toBe('2026-04-13T09:00');
    expect(comp.canSave).toBe(true);
  });
});
