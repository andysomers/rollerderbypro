import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LiveComponent } from './live.component';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { ColorService } from '../../services/color.service';
import { JamService } from '../../services/jam.service';
import { TeamLineService } from '../../services/team-line.service';
import { PageService } from '../../services/page.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Game } from '../../models/game';
import { Jam } from '../../models/jam';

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
});
