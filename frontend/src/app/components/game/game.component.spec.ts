import {TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {GameComponent} from './game.component';
import {SelectComponent} from '../select/select.component';
import {CheckboxComponent} from '../checkbox/checkbox.component';
import {ColorSelectComponent} from '../color-select/color-select.component';
import {DateComponent} from '../date/date.component';
import {LeagueService} from '../../services/league.service';
import {TeamService} from '../../services/team.service';
import {SkaterService} from '../../services/skater.service';
import {GameService} from '../../services/game.service';
import {ColorService} from '../../services/color.service';
import {JamService} from '../../services/jam.service';
import {TenantService} from '../../services/tenant.service';
import {SessionService} from '../../services/session.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {Action} from '../../models/action';
import {Game} from '../../models/game';
import {DialogOptions} from '../../models/dialog-options';

const LEAGUES = [
  {id: 1, displayName: 'Gent Derby'},
  {id: 2, displayName: 'Antwerp Roller Derby'},
];
const TEAMS = [
  {id: 11, leagueId: 1, displayName: 'Gent A'},
  {id: 12, leagueId: 1, displayName: 'Gent B'},
  {id: 21, leagueId: 2, displayName: 'Antwerp All Stars'},
];
const COLORS = [
  {id: 1, code: 'pink', name: 'Pink', hex: '#ff77cc'},
  {id: 2, code: 'black', name: 'Black', hex: '#000000'},
];
const TENANTS = [
  {id: 1, name: 'Gent', shortName: 'G', description: 'Gent league', primaryColor: '', secondaryColor: '', logoData: ''},
  {id: 2, name: 'Antwerp', shortName: 'A', description: 'Antwerp league', primaryColor: '', secondaryColor: '', logoData: ''},
];

// The selects on the page, in order.
const LEAGUE_1 = 0, TEAM_1 = 1, LEAGUE_2 = 2, TEAM_2 = 3, COLOR_1 = 4, COLOR_2 = 5;

function savedGame(): Game {
  return {
    id: 50,
    location: 'Sporthal',
    teamId1: 12,
    teamColor1: 'pink', teamColorName1: 'Pink', teamColorHex1: '#ff77cc',
    teamId2: 21,
    teamColor2: 'black', teamColorName2: 'Black', teamColorHex2: '#000000',
    isLive: false,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [1, 2],
  };
}

describe('Game', () => {
  let gameService: any;
  let actions: Action[];
  let router: any;
  let route: any;
  let currentTenantId: number | null;

  function open(gameId?: number) {
    const params = convertToParamMap(gameId ? {gameId: '' + gameId} : {});
    route.paramMap = of(params);
    route.snapshot = {paramMap: params};
    const fixture = TestBed.createComponent(GameComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const render = () => fixture.detectChanges();
    const pageService = TestBed.inject(PageService);
    const selects = () => Array.from(element.querySelectorAll<HTMLElement>('app-select'));
    const checkbox = (text: string) => Array.from(element.querySelectorAll<HTMLElement>('app-checkbox'))
      .find(c => c.querySelector('.checkbox-text')!.childNodes[0].textContent!.trim() === text)!;
    const fieldInput = (label: string) => Array.from(element.querySelectorAll<HTMLElement>('.field'))
      .find(f => f.querySelector('.field-label')?.textContent!.trim() === label)!
      .querySelector<HTMLInputElement>('input')!;
    const page = {
      title: () => pageService.page.data.title,
      tabs: () => pageService.page.data.tabs.tabs.filter(t => t.enabled).map(t => t.title),
      action: (text: string) => pageService.page.data.allActions.find(a => a.text === text)!,
      run: (text: string) => {
        page.action(text).onClick!();
        render();
      },
      shown: (select: number) => selects()[select].querySelector('.select-text')!.textContent!.trim(),
      options: (select: number) => {
        selects()[select].querySelector<HTMLElement>('.select')!.click();
        render();
        const options = Array.from(selects()[select].querySelectorAll<HTMLElement>('.dialog .list > div'))
          .map(i => i.textContent!.trim()).filter(t => t);
        selects()[select].querySelector<HTMLElement>('.dialog-close button')?.click();
        render();
        return options;
      },
      choose: (select: number, option: string) => {
        selects()[select].querySelector<HTMLElement>('.select')!.click();
        render();
        const item = Array.from(selects()[select].querySelectorAll<HTMLElement>('.dialog .list > div'))
          .find(i => i.textContent!.trim() === option);
        if (!item) {
          throw new Error(`No option "${option}"`);
        }
        (item.firstElementChild as HTMLElement).click();
        render();
      },
      type: (label: string, value: string) => {
        const input = fieldInput(label);
        input.value = value;
        input.dispatchEvent(new Event('input'));
        render();
      },
      value: (label: string) => fieldInput(label).value,
      isDisabled: (label: string) => fieldInput(label).disabled,
      toggle: (text: string) => {
        checkbox(text).querySelector<HTMLElement>('.checkbox')!.click();
        render();
      },
      isChecked: (text: string) => (checkbox(text).querySelector('.checkbox-icon app-icon') as any).name === 'checkbox_checked',
      errors: () => Array.from(element.querySelectorAll('.field-error')).map(e => e.textContent!.trim()),
      saved: () => gameService.create.mock.lastCall?.[0] ?? gameService.update.mock.lastCall?.[1],
      notification: () => TestBed.inject(NotificationService).notifications$.getValue()?.text,
      dialog: () => {
        let options: DialogOptions | undefined;
        TestBed.inject(DialogService).dialogOptions$.subscribe(o => options = o).unsubscribe();
        return options;
      },
    };
    return page;
  }

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    actions = [Action.READ, Action.EDIT, Action.DELETE];
    currentTenantId = 1;
    let stored = savedGame();
    gameService = {
      oneById: vi.fn().mockImplementation(() => of({...stored})),
      getActions: vi.fn().mockImplementation(() => of(actions)),
      create: vi.fn().mockImplementation((game: Game) => of({...game, id: 51})),
      update: vi.fn().mockImplementation((id: number, game: Game) => {
        stored = {...stored, ...game};
        return of(stored);
      }),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    router = {navigate: vi.fn()};
    route = {};
    TestBed.configureTestingModule({
      declarations: [GameComponent, SelectComponent, CheckboxComponent, ColorSelectComponent, DateComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        {provide: LeagueService, useValue: {getLeagues: () => of(LEAGUES.map(l => ({...l})))}},
        {provide: TeamService, useValue: {getTeams: () => of(TEAMS)}},
        {provide: SkaterService, useValue: {getSkaters: () => of([])}},
        {provide: GameService, useValue: gameService},
        {provide: ColorService, useValue: {getColors: () => of(COLORS)}},
        {provide: JamService, useValue: {getJamByGameId: () => of([])}},
        {provide: TenantService, useValue: {getTenants: () => of(TENANTS)}},
        {provide: SessionService, useValue: {get session() { return {currentTenantId}; }}},
        {provide: Router, useValue: router},
        {provide: ActivatedRoute, useValue: route},
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  describe('creating', () => {

    it('starts as a new game for the current tenant, without the jams and stats tabs', () => {
      const page = open();
      expect(page.title()).toBe('New Game');
      expect(page.tabs()).toEqual(['Info']);
      expect(page.isChecked('Gent')).toBe(true);
      expect(page.isChecked('Antwerp')).toBe(false);
      expect(page.action('Delete').enabled).toBe(false);
    });

    it('offers the leagues by name and only the teams of the chosen league', () => {
      const page = open();
      expect(page.options(LEAGUE_1)).toEqual(['Empty', 'Antwerp Roller Derby', 'Gent Derby']);
      expect(page.options(TEAM_1)).toEqual(['Empty']);

      page.choose(LEAGUE_1, 'Gent Derby');

      expect(page.options(TEAM_1)).toEqual(['Empty', 'Gent A', 'Gent B']);
      expect(page.shown(TEAM_1)).toBe('');
    });

    it('picks the team when the league has only one', () => {
      const page = open();
      page.choose(LEAGUE_2, 'Antwerp Roller Derby');
      expect(page.shown(TEAM_2)).toBe('Antwerp All Stars');
    });

    it('drops the team when another league is chosen', () => {
      const page = open();
      page.choose(LEAGUE_1, 'Gent Derby');
      page.choose(TEAM_1, 'Gent B');
      page.choose(LEAGUE_1, 'Antwerp Roller Derby');
      expect(page.shown(TEAM_1)).toBe('Antwerp All Stars');
      page.choose(LEAGUE_1, 'Empty');
      expect(page.shown(TEAM_1)).toBe('');
    });

    it('saves the game with its teams, colors and tenants, and opens it', () => {
      const page = open();
      page.choose(LEAGUE_1, 'Gent Derby');
      page.choose(TEAM_1, 'Gent A');
      page.choose(LEAGUE_2, 'Antwerp Roller Derby');
      page.choose(COLOR_1, 'Pink');
      page.choose(COLOR_2, 'Black');
      page.type('Location', 'Sporthal');
      page.toggle('Live');
      page.toggle('Antwerp');

      page.run('Save');

      expect(gameService.create).toHaveBeenCalledTimes(1);
      expect(page.saved()).toEqual(expect.objectContaining({
        location: 'Sporthal',
        teamId1: 11,
        teamId2: 21,
        teamColor1: 'pink', teamColorName1: 'Pink', teamColorHex1: '#ff77cc',
        teamColor2: 'black', teamColorName2: 'Black', teamColorHex2: '#000000',
        isLive: true,
        isFinished: false,
        tenantIds: [1, 2],
      }));
      expect(router.navigate).toHaveBeenCalledWith(['/games', 51]);
    });

    it('says so when the game cannot be created', () => {
      gameService.create.mockReturnValue(throwError(() => new Error('bad request')));
      const page = open();
      page.type('Location', 'Sporthal');
      page.run('Save');
      expect(page.notification()).toBe('Failed to create game');
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('an existing game', () => {

    it('shows the teams, colors and tenants of the game', () => {
      const page = open(50);
      expect(page.title()).toBe('Gent B vs Antwerp All Stars');
      expect(page.tabs()).toEqual(['Info', 'Jams', 'Jams 🆕', 'Stats']);
      expect(page.shown(LEAGUE_1)).toBe('Gent Derby');
      expect(page.shown(TEAM_1)).toBe('Gent B');
      expect(page.shown(LEAGUE_2)).toBe('Antwerp Roller Derby');
      expect(page.shown(TEAM_2)).toBe('Antwerp All Stars');
      expect(page.shown(COLOR_1)).toBe('Pink');
      expect(page.shown(COLOR_2)).toBe('Black');
      expect(page.value('Location')).toBe('Sporthal');
      expect(page.isChecked('Gent')).toBe(true);
      expect(page.isChecked('Antwerp')).toBe(true);
      expect(page.action('Save').enabled).toBe(false);
    });

    it('can only be saved after a change', () => {
      const page = open(50);
      page.toggle('Antwerp');
      expect(page.action('Save').enabled).toBe(true);
      page.toggle('Antwerp');
      expect(page.action('Save').enabled).toBe(false);
    });

    it('saves a finished game and reloads it', () => {
      const page = open(50);
      page.toggle('Finished');
      page.choose(TEAM_1, 'Gent A');

      page.run('Save');

      expect(gameService.update).toHaveBeenCalledWith(50, expect.objectContaining({
        id: 50, teamId1: 11, teamId2: 21, isFinished: true,
      }));
      expect(page.title()).toBe('Gent A vs Antwerp All Stars');
      expect(page.isChecked('Finished')).toBe(true);
      expect(page.action('Save').enabled).toBe(false);
    });

    it('keeps its colors when they were renamed in the color list', () => {
      gameService.oneById.mockReturnValue(of({...savedGame(), teamColorName1: 'Hot pink'}));
      const page = open(50);
      expect(page.shown(COLOR_1)).toBe('Hot pink');
      page.type('Location', 'Elsewhere');
      page.run('Save');
      expect(page.saved()).toEqual(expect.objectContaining({teamColor1: 'pink', teamColorName1: 'Hot pink'}));
    });

    it('is deleted after confirming', () => {
      const page = open(50);
      page.run('Delete');
      expect(gameService.delete).not.toHaveBeenCalled();
      page.dialog()!.onConfirm();
      expect(gameService.delete).toHaveBeenCalledWith(50);
      expect(router.navigate).toHaveBeenCalledWith(['/games']);
      expect(page.notification()).toBe('Game deleted');
    });

    it('is read-only without edit rights', () => {
      actions = [Action.READ];
      const page = open(50);
      expect(page.action('Save').visible).toBe(false);
      expect(page.action('Delete').visible).toBe(false);
      expect(page.isDisabled('Location')).toBe(true);
      expect(page.options(TEAM_1)).toEqual([]);
    });
  });

  describe('the live stream link', () => {

    it.each([
      ['http://example.com/live', 'Live Stream URL must start with https://'],
      ['https://localhost', 'Live Stream URL must contain a domain'],
      ['https://example.com/my live', 'Live Stream URL must not contain spaces'],
      ['https://example.com/' + 'x'.repeat(240), 'Live Stream URL must be 255 characters or less'],
    ])('rejects %s', (url, error) => {
      const page = open(50);
      page.type('Live Stream URL', url);
      expect(page.errors()).toEqual([error]);
      expect(page.action('Save').enabled).toBe(false);
    });

    it('accepts a https link and opens it in a new tab', () => {
      const open$ = vi.spyOn(window, 'open').mockReturnValue(null);
      const page = open(50);
      page.type('Live Stream URL', 'https://youtube.com/live/abc');
      expect(page.errors()).toEqual([]);
      expect(page.action('Save').enabled).toBe(true);

      (document.querySelector('.field-text-with-actions button') as HTMLElement).click();

      expect(open$).toHaveBeenCalledWith('https://youtube.com/live/abc', '_blank');
    });
  });

  it('rejects a location over 128 characters', () => {
    const page = open(50);
    page.type('Location', 'x'.repeat(129));
    expect(page.errors()).toEqual(['Location must be 128 characters or less']);
    expect(page.action('Save').enabled).toBe(false);
  });

  it('says so when the game cannot be loaded', () => {
    gameService.oneById.mockReturnValue(throwError(() => new Error('gone')));
    open(50);
    expect(TestBed.inject(NotificationService).notifications$.getValue()?.text).toBe('Failed to load game');
  });
});
