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

function jam(
  id: number,
  updatedOn: string | undefined,
  team1Score = 0,
  team2Score = 0,
): Jam {
  return {
    id,
    gameId: 71,
    period: 1,
    jamNumber: id,
    team1Score,
    team2Score,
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

  afterEach(() => {
    // Runs even when an assertion failed: stop the poll and restore real timers.
    TestBed.inject(LiveComponent).ngOnDestroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  function start(): LiveComponent {
    vi.useFakeTimers();
    const comp = TestBed.inject(LiveComponent);
    comp.state$.invoke((state) => state.withQueryParams(71, undefined));
    comp.refresh();
    return comp;
  }

  it('fetches static data once, then polls only the game + jam delta', () => {
    start();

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
  });

  it('merges the delta into the shown scores and moves the cursor forward', () => {
    jamService.getJamByGameId.mockReturnValue(
      of([jam(1, '2024-01-01T10:00:00.000000Z', 4, 1)]),
    );
    const comp = start();
    expect(comp.state$.getValue().data.totalScores).toEqual([4, 1]);

    // Jam 1 was rescored and jam 2 is new; both are in the delta.
    jamService.getJamDelta.mockReturnValue(
      of({
        jams: [
          jam(1, '2024-01-01T10:05:00.000000Z', 6, 1),
          jam(2, '2024-01-01T10:06:00.000000Z', 3, 5),
        ],
        allIds: [1, 2],
      }),
    );
    vi.advanceTimersByTime(1000);
    expect(comp.state$.getValue().data.totalScores).toEqual([9, 6]);
    expect(comp.state$.getValue().data.jams.map((j) => j.jamNumber)).toEqual([
      1, 2,
    ]);

    // The next poll asks for changes after the newest jam timestamp it holds.
    vi.advanceTimersByTime(1000);
    expect(jamService.getJamDelta).toHaveBeenLastCalledWith(
      71,
      '2024-01-01T10:06:00.000000Z',
    );
  });

  it('drops a jam the server no longer lists', () => {
    jamService.getJamByGameId.mockReturnValue(
      of([
        jam(1, '2024-01-01T10:00:00.000000Z', 4, 1),
        jam(2, '2024-01-01T10:01:00.000000Z', 3, 5),
      ]),
    );
    const comp = start();
    expect(comp.state$.getValue().data.totalScores).toEqual([7, 6]);

    jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [1] }));
    vi.advanceTimersByTime(1000);
    expect(comp.state$.getValue().data.totalScores).toEqual([4, 1]);
  });

  it('fetches the full jam list on every tick while no jam has a timestamp', () => {
    jamService.getJamByGameId.mockReturnValue(of([jam(1, undefined, 2, 0)]));
    const comp = start();
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(1);

    jamService.getJamByGameId.mockReturnValue(
      of([jam(1, undefined, 2, 0), jam(2, undefined, 0, 3)]),
    );
    vi.advanceTimersByTime(1000);

    expect(jamService.getJamDelta).not.toHaveBeenCalled();
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(2);
    expect(comp.state$.getValue().data.totalScores).toEqual([2, 3]);
  });
});
