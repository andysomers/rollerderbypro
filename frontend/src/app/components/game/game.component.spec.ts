import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { GameComponent } from './game.component';
import { LeagueService } from '../../services/league.service';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { ColorService } from '../../services/color.service';
import { JamService } from '../../services/jam.service';
import { TenantService } from '../../services/tenant.service';
import { SessionService } from '../../services/session.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { PageState } from '../../models/page.state';
import { Action } from '../../models/action';
import { Game } from '../../models/game';

const colors = [
  { code: 'bl', name: 'Black', hex: '#000000' },
  { code: 'pk', name: 'Pink', hex: '#ff00ff' },
];
const leagues = [{ id: 1, displayName: 'League A' }];
const teams = [
  { id: 1, leagueId: 1, displayName: 'Alpha' },
  { id: 2, leagueId: 1, displayName: 'Beta' },
];
const start = new Date('2026-03-01T18:00:00Z');

function storedGame(): Game {
  return {
    id: 7,
    startDate: start,
    location: 'Rink',
    teamId1: 1,
    teamId2: 2,
    teamColor1: 'pk',
    teamColorName1: 'Pink',
    teamColorHex1: '#ff00ff',
    teamColor2: 'bl',
    teamColorName2: 'Black',
    teamColorHex2: '#000000',
    isLive: true,
    isFinished: false,
    liveStreamUrl: 'https://stream.example.com',
    tenantIds: [3],
  } as unknown as Game;
}

describe('GameComponent', () => {
  let leagueService: any,
    teamService: any,
    skaterService: any,
    gameService: any,
    colorService: any,
    jamService: any,
    tenantService: any,
    sessionService: any,
    notificationService: any,
    dialogService: any,
    router: any,
    pageService: any;
  let pageState: PageState;

  function configure(gameId?: number, actions: Action[] = [Action.READ, Action.EDIT, Action.DELETE]) {
    leagueService = { getLeagues: vi.fn().mockReturnValue(of(leagues.map((l) => ({ ...l })))) };
    teamService = { getTeams: vi.fn().mockReturnValue(of(teams)) };
    skaterService = { getSkaters: vi.fn().mockReturnValue(of([])) };
    gameService = {
      oneById: vi.fn().mockReturnValue(of(storedGame())),
      getActions: vi.fn().mockReturnValue(of(actions)),
      create: vi.fn().mockReturnValue(of({ id: 99 })),
      update: vi.fn().mockReturnValue(of(storedGame())),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    colorService = { getColors: vi.fn().mockReturnValue(of(colors)) };
    jamService = { getJamByGameId: vi.fn().mockReturnValue(of([])) };
    tenantService = {
      getTenants: vi.fn().mockReturnValue(
        of([
          { id: 3, name: 'Home', description: 'd' },
          { id: 4, name: 'Other', description: 'e' },
        ]),
      ),
    };
    sessionService = { session: { currentTenantId: 3 } };
    notificationService = { show: vi.fn() };
    dialogService = { show: vi.fn() };
    router = { navigate: vi.fn() };
    pageState = PageState.create({} as Router);
    pageService = {
      invoke: vi.fn().mockImplementation((fn: (p: PageState) => PageState) => {
        pageState = fn(pageState);
      }),
    };
    const params = convertToParamMap(gameId === undefined ? {} : { gameId: String(gameId) });

    TestBed.configureTestingModule({
      providers: [
        GameComponent,
        { provide: LeagueService, useValue: leagueService },
        { provide: TeamService, useValue: teamService },
        { provide: SkaterService, useValue: skaterService },
        { provide: GameService, useValue: gameService },
        { provide: ColorService, useValue: colorService },
        { provide: JamService, useValue: jamService },
        { provide: TenantService, useValue: tenantService },
        { provide: SessionService, useValue: sessionService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        { provide: PageService, useValue: pageService },
        { provide: ActivatedRoute, useValue: { paramMap: of(params), snapshot: { paramMap: params } } },
        { provide: Router, useValue: router },
      ],
    });
    const comp = TestBed.inject(GameComponent);
    comp.ngOnInit();
    return comp;
  }

  const action = (text: string) => pageState.data.allActions.find((a) => a.text === text)!;

  describe('loading', () => {
    it('an existing game loads the game, its jams and the actions for that id', () => {
      const comp = configure(7);
      expect(gameService.oneById).toHaveBeenCalledWith(7);
      expect(jamService.getJamByGameId).toHaveBeenCalledWith(7);
      expect(gameService.getActions).toHaveBeenCalledWith(7);
      const data = comp.state$.getValue().data;
      expect(data.loading).toBe(false);
      expect(data.location).toBe('Rink');
      expect(data.team1!.displayName).toBe('Alpha');
      expect(data.team2!.displayName).toBe('Beta');
      expect(data.color1!.code).toBe('pk');
      expect(data.liveStreamUrl).toBe('https://stream.example.com');
      expect(pageState.data.title).toBe('Alpha vs Beta');
    });

    it('a new game fetches no game or jams and is titled "New Game"', () => {
      configure(undefined);
      expect(gameService.oneById).not.toHaveBeenCalled();
      expect(jamService.getJamByGameId).not.toHaveBeenCalled();
      expect(gameService.getActions).toHaveBeenCalledWith(undefined);
      expect(pageState.data.title).toBe('New Game');
    });

    it('a failed load shows an error and stops the loading indicator', () => {
      configure(7);
      gameService.oneById.mockReturnValue(throwError(() => new Error('x')));
      const comp = TestBed.inject(GameComponent);
      comp.state$.invoke((s) => s.withLoading(true));
      comp.refresh();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to load game',
      });
      expect(comp.state$.getValue().data.loading).toBe(false);
    });
  });

  describe('page actions', () => {
    it('Save and Delete are visible per permission; Delete needs a saved game', () => {
      configure(7);
      expect(action('Save').visible).toBe(true);
      expect(action('Delete').visible).toBe(true);
      expect(action('Delete').enabled).toBe(true);
    });

    it('a read-only user sees neither Save nor Delete', () => {
      configure(7, [Action.READ]);
      expect(action('Save').visible).toBe(false);
      expect(action('Delete').visible).toBe(false);
    });

    it('an editor without delete permission sees Save but not Delete', () => {
      configure(7, [Action.READ, Action.EDIT]);
      expect(action('Save').visible).toBe(true);
      expect(action('Delete').visible).toBe(false);
    });

    it('a new game cannot be deleted', () => {
      configure(undefined);
      expect(action('Delete').enabled).toBe(false);
    });

    it('Save is disabled until something changed, and again when the input is invalid', () => {
      const comp = configure(7);
      expect(action('Save').enabled).toBe(false);

      comp.withLocation({ target: { value: 'New rink' } } as unknown as Event);
      expect(action('Save').enabled).toBe(true);

      comp.withLiveStreamUrl({ target: { value: 'http://insecure.example.com' } } as unknown as Event);
      expect(comp.state$.getValue().data.liveStreamUrlError).toBe(
        'Live Stream URL must start with https://',
      );
      expect(action('Save').enabled).toBe(false);

      comp.withLiveStreamUrl({ target: { value: 'https://ok.example.com' } } as unknown as Event);
      expect(action('Save').enabled).toBe(true);
    });

    it('changing the tenants alone enables Save', () => {
      const comp = configure(7);
      comp.withTenantToggle(4, true);
      expect(action('Save').enabled).toBe(true);
    });

    it('the Save and Delete buttons trigger save and the delete confirmation', () => {
      const comp = configure(7);
      action('Save').onClick!();
      expect(gameService.update).toHaveBeenCalledTimes(1);
      action('Delete').onClick!();
      expect(dialogService.show).toHaveBeenCalledTimes(1);
      expect(comp.state$.getValue().data.gameId).toBe(7);
    });

    it('the tabs go to jams, jams 2 and stats of this game (only for a saved game)', () => {
      configure(7);
      const tabs = pageState.data.tabs.tabs;
      expect(tabs.map((t) => [t.title, t.enabled])).toEqual([
        ['Info', true],
        ['Jams', true],
        ['Jams 🆕', true],
        ['Stats', true],
      ]);
      tabs[1].onClick!();
      expect(router.navigate).toHaveBeenLastCalledWith(['/games', 7, 'jams']);
      tabs[2].onClick!();
      expect(router.navigate).toHaveBeenLastCalledWith(['/games', 7, 'jams2']);
      tabs[3].onClick!();
      expect(router.navigate).toHaveBeenLastCalledWith(['/games', 7, 'stats', '']);
      pageState.data.backButton!.onClick();
      expect(router.navigate).toHaveBeenLastCalledWith(['/games']);
    });

    it('a new game has the jams and stats tabs disabled', () => {
      configure(undefined);
      expect(pageState.data.tabs.tabs.map((t) => t.enabled)).toEqual([true, false, false, false]);
    });
  });

  describe('save', () => {
    it('updating sends the full game with its id, then reloads', () => {
      const comp = configure(7);
      comp.withLocation({ target: { value: 'Arena' } } as unknown as Event);
      gameService.oneById.mockClear();

      comp.save();

      expect(gameService.update).toHaveBeenCalledTimes(1);
      expect(gameService.update).toHaveBeenCalledWith(7, {
        id: 7,
        startDate: start,
        location: 'Arena',
        teamId1: 1,
        teamId2: 2,
        teamColor1: 'pk',
        teamColorName1: 'Pink',
        teamColorHex1: '#ff00ff',
        teamColor2: 'bl',
        teamColorName2: 'Black',
        teamColorHex2: '#000000',
        isLive: true,
        isFinished: false,
        liveStreamUrl: 'https://stream.example.com',
        tenantIds: [3],
      });
      expect(gameService.create).not.toHaveBeenCalled();
      expect(gameService.oneById).toHaveBeenCalledWith(7);
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('a cleared location is sent as undefined, cleared colors as empty strings', () => {
      const comp = configure(7);
      comp.withLocation({ target: { value: '' } } as unknown as Event);
      comp.withColor2(undefined);
      comp.save();
      const payload = gameService.update.mock.calls[0][1];
      expect(payload.location).toBeUndefined();
      expect(payload.teamColor2).toBe('');
      expect(payload.teamColorName2).toBe('');
      expect(payload.teamColorHex2).toBe('');
    });

    it('edited flags, teams and tenants are part of the payload', () => {
      const comp = configure(7);
      comp.withIsLive(false);
      comp.withIsFinished(true);
      comp.withTeam2(teams[0] as any);
      comp.withColor1(colors[0]);
      comp.withTenantToggle(4, true);
      comp.save();
      expect(gameService.update.mock.calls[0][1]).toMatchObject({
        isLive: false,
        isFinished: true,
        teamId1: 1,
        teamId2: 1,
        teamColor1: 'bl',
        teamColorName1: 'Black',
        teamColorHex1: '#000000',
        tenantIds: [3, 4],
      });
    });

    it('creating a new game sends no id, defaults to the current tenant and opens the created game', () => {
      const comp = configure(undefined);
      comp.withLeague1(leagues[0]);
      comp.withTeam1(teams[0] as any);
      comp.withTeam2(teams[1] as any);
      comp.withColor1(colors[1]);
      comp.withLocation({ target: { value: 'Hall' } } as unknown as Event);
      comp.withStartDate(start);

      comp.save();

      expect(gameService.update).not.toHaveBeenCalled();
      expect(gameService.create).toHaveBeenCalledTimes(1);
      const payload = gameService.create.mock.calls[0][0];
      expect(payload).not.toHaveProperty('id');
      expect(payload).toEqual({
        startDate: start,
        location: 'Hall',
        teamId1: 1,
        teamId2: 2,
        teamColor1: 'pk',
        teamColorName1: 'Pink',
        teamColorHex1: '#ff00ff',
        teamColor2: '',
        teamColorName2: '',
        teamColorHex2: '',
        isLive: false,
        isFinished: false,
        liveStreamUrl: '',
        tenantIds: [3],
      });
      expect(router.navigate).toHaveBeenCalledWith(['/games', 99]);
    });

    it('a failed create shows an error and does not navigate', () => {
      const comp = configure(undefined);
      gameService.create.mockReturnValue(throwError(() => new Error('x')));
      comp.save();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to create game',
      });
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('a failed update shows an error and does not reload', () => {
      const comp = configure(7);
      gameService.update.mockReturnValue(throwError(() => new Error('x')));
      gameService.oneById.mockClear();
      comp.save();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to update game',
      });
      expect(gameService.oneById).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('asks for confirmation and deletes nothing before it is given', () => {
      const comp = configure(7);
      comp.delete();
      expect(dialogService.show).toHaveBeenCalledTimes(1);
      expect(dialogService.show.mock.calls[0][0].title).toBe('Delete Game');
      expect(gameService.delete).not.toHaveBeenCalled();
    });

    it('cancelling deletes nothing', () => {
      const comp = configure(7);
      comp.delete();
      dialogService.show.mock.calls[0][0].onCancel();
      expect(gameService.delete).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('confirming deletes that game, returns to the list and says so', () => {
      const comp = configure(7);
      comp.delete();
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(gameService.delete).toHaveBeenCalledWith(7);
      expect(router.navigate).toHaveBeenCalledWith(['/games']);
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'success',
        text: 'Game deleted',
      });
    });

    it('a failed delete shows an error and stays on the page', () => {
      const comp = configure(7);
      gameService.delete.mockReturnValue(throwError(() => new Error('x')));
      comp.delete();
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(notificationService.show.mock.calls[0][0]).toMatchObject({
        type: 'error',
        text: 'Failed to delete game',
      });
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('a game that was never saved cannot be deleted', () => {
      const comp = configure(undefined);
      comp.delete();
      dialogService.show.mock.calls[0][0].onConfirm();
      expect(gameService.delete).not.toHaveBeenCalled();
    });
  });

  describe('live stream link', () => {
    it('opens the stream url in a new tab, and does nothing without one', () => {
      const open = vi.spyOn(window, 'open').mockImplementation(() => null);
      try {
        const comp = configure(7);
        comp.goToLiveStream();
        expect(open).toHaveBeenCalledWith('https://stream.example.com', '_blank');

        open.mockClear();
        comp.withLiveStreamUrl({ target: { value: '' } } as unknown as Event);
        comp.goToLiveStream();
        expect(open).not.toHaveBeenCalled();
      } finally {
        open.mockRestore();
      }
    });
  });
});
