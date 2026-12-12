import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { LiveComponent } from './live.component';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { ColorService } from '../../services/color.service';
import { JamService } from '../../services/jam.service';
import { TeamLineService } from '../../services/team-line.service';
import { StatsBookService } from '../../services/statsbook.service';
import { PageService } from '../../services/page.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Game } from '../../models/game';
import { Jam } from '../../models/jam';
import { StatsBookJam } from '../../models/statsbook';
import { PageState } from '../../models/page.state';
import { LiveMode } from './live.state';

function game(): Game {
  return {
    id: 71,
    location: '',
    teamId1: 1,
    teamColor1: 'pink',
    teamId2: 2,
    teamColor2: 'black',
    isLive: true,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [],
  } as Game;
}

function jam(id: number, updatedOn: string): Jam {
  return {
    id,
    gameId: 71,
    period: 1,
    jamNumber: id,
    updatedOn: updatedOn as unknown as Date,
  };
}

describe('LiveComponent polling', () => {
  let teamService: any,
    skaterService: any,
    gameService: any,
    jamService: any,
    teamLineService: any,
    statsBookService: any,
    pageService: any;

  beforeEach(() => {
    teamService = {
      getTeam: vi.fn().mockName('TeamService.getTeam'),
    };
    teamService.getTeam.mockImplementation((id: number) =>
      of({ id, leagueId: 1, displayName: 'T' + id }),
    );
    skaterService = {
      getSkatersByTeamId: vi.fn().mockName('SkaterService.getSkatersByTeamId'),
    };
    skaterService.getSkatersByTeamId.mockReturnValue(of([]));
    teamLineService = {
      getTeamLinesByTeamId: vi
        .fn()
        .mockName('TeamLineService.getTeamLinesByTeamId'),
    };
    teamLineService.getTeamLinesByTeamId.mockReturnValue(of([]));
    gameService = {
      oneById: vi.fn().mockName('GameService.oneById'),
      oneByLiveIsTrue: vi.fn().mockName('GameService.oneByLiveIsTrue'),
    };
    gameService.oneById.mockReturnValue(of(game()));
    gameService.oneByLiveIsTrue.mockReturnValue(of(game()));
    jamService = {
      getJamByGameId: vi.fn().mockName('JamService.getJamByGameId'),
      getJamDelta: vi.fn().mockName('JamService.getJamDelta'),
    };
    jamService.getJamByGameId.mockReturnValue(
      of([jam(1, '2024-01-01T10:00:00.000000Z')]),
    );
    jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [1] }));
    statsBookService = {
      jamsByGameId: vi.fn().mockName('StatsBookService.jamsByGameId'),
    };
    statsBookService.jamsByGameId.mockReturnValue(of(undefined));
    pageService = {
      invoke: vi.fn().mockName('PageService.invoke'),
    };

    TestBed.configureTestingModule({
      providers: [
        LiveComponent,
        { provide: TeamService, useValue: teamService },
        { provide: SkaterService, useValue: skaterService },
        { provide: TeamLineService, useValue: teamLineService },
        { provide: GameService, useValue: gameService },
        { provide: ColorService, useValue: { getColors: () => of([]) } },
        { provide: JamService, useValue: jamService },
        { provide: StatsBookService, useValue: statsBookService },
        { provide: PageService, useValue: pageService },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
  });

  it('fetches static data once, then polls only the game + jam delta', () => {

    vi.useFakeTimers();
    const comp = TestBed.inject(LiveComponent);
    comp.state$.invoke((state) => state.withQueryParams(71, undefined));
    comp.refresh();

    // One-off static load: teams/skaters/lines once each, plus one full jam fetch.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000); // one poll tick

    // Static data is reused, not refetched; the tick fetches only game + delta.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getJamDelta).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledWith(
      71,
      '2024-01-01T10:00:00.000000Z',
    );
    expect(gameService.oneById).toHaveBeenCalledTimes(2); // once on load, once per tick

    vi.clearAllTimers();

    vi.useRealTimers();
  });

  describe('StatsBook', () => {
    const statsBookJam = { period: 1, jamNumber: 1 } as StatsBookJam;

    function open(mode: string): LiveComponent {
      const comp = TestBed.inject(LiveComponent);
      comp.state$.invoke((state) => state.withQueryParams(71, mode));
      comp.refresh();
      return comp;
    }

    function page(): PageState {
      const update = vi.mocked(pageService.invoke).mock.lastCall[0];
      return update(PageState.create({} as Router));
    }

    function action(): any {
      return page().data.allActions.find(
        (button) => button.text === 'Statsbook',
      );
    }

    it('comes after Escapes and is loaded once', () => {

      vi.useFakeTimers();
      statsBookService.jamsByGameId.mockReturnValue(of([statsBookJam]));
      const comp = open('statsbook');
      vi.advanceTimersByTime(2000);

      expect(page().data.allActions.map((button) => button.text)).toEqual([
        'Performance',
        'Jams',
        'Escapes',
        'Statsbook',
      ]);
      expect([action().enabled, action().active]).toEqual([true, true]);
      expect(page().data.contentFill).toBe(true);
      const state = comp.state$.getValue();
      expect([state.showStatsBook, state.showNoData, state.showData]).toEqual([
        true,
        false,
        false,
      ]);
      expect(state.data.statsBookJams).toEqual([statsBookJam]);
      expect(statsBookService.jamsByGameId).toHaveBeenCalledTimes(1);
      expect(statsBookService.jamsByGameId).toHaveBeenCalledWith(71);
      vi.clearAllTimers();
      vi.useRealTimers();
    });

    it('leaves the other modes as they are', () => {

      vi.useFakeTimers();
      statsBookService.jamsByGameId.mockReturnValue(of([statsBookJam]));
      const comp = open('jams');
      expect([
        action().enabled,
        action().active,
        page().data.contentFill,
      ]).toEqual([true, false, false]);
      expect(comp.state$.getValue().showData).toBe(true);
      vi.clearAllTimers();
      vi.useRealTimers();
    });

    it('is disabled for a game without one', () => {

      vi.useFakeTimers();
      const comp = open('statsbook');
      expect(comp.state$.getValue().data.mode).toBe(LiveMode.STATSBOOK);
      expect(action().enabled).toBe(false);
      expect(comp.state$.getValue().showNoData).toBe(true);
      vi.clearAllTimers();
      vi.useRealTimers();
    });

    it('does not break the other stats when it fails to load', () => {

      vi.useFakeTimers();
      vi.spyOn(console, 'error').mockReturnValue(undefined);
      statsBookService.jamsByGameId.mockReturnValue(
        throwError(() => new Error()),
      );
      const comp = open('performance');
      expect(action().enabled).toBe(false);
      expect(comp.state$.getValue().data.jams.length).toBe(1);
      vi.clearAllTimers();
      vi.useRealTimers();
    });
  });
});
