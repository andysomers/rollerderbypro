import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { JamsComponent } from './jams.component';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { JamService } from '../../services/jam.service';
import { TeamLineService } from '../../services/team-line.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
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

describe('JamsComponent polling', () => {
  let teamService: any,
    skaterService: any,
    gameService: any,
    jamService: any,
    teamLineService: any,
    notificationService: any,
    dialogService: any,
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
    };
    gameService.oneById.mockReturnValue(of(game()));
    jamService = {
      getActions: vi.fn().mockName('JamService.getActions'),
      getJamByGameId: vi.fn().mockName('JamService.getJamByGameId'),
      getJamDelta: vi.fn().mockName('JamService.getJamDelta'),
    };
    jamService.getActions.mockReturnValue(of([]));
    jamService.getJamByGameId.mockReturnValue(
      of([jam(1, '2024-01-01T10:00:00.000000Z')]),
    );
    jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [1] }));
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    dialogService = {
      show: vi.fn().mockName('DialogService.show'),
    };
    pageService = {
      invoke: vi.fn().mockName('PageService.invoke'),
    };

    TestBed.configureTestingModule({
      providers: [
        JamsComponent,
        { provide: TeamService, useValue: teamService },
        { provide: SkaterService, useValue: skaterService },
        { provide: TeamLineService, useValue: teamLineService },
        { provide: GameService, useValue: gameService },
        { provide: JamService, useValue: jamService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        { provide: PageService, useValue: pageService },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Runs even when an assertion failed: cancel the scheduled auto-refresh
    // and give the next test real timers again.
    TestBed.inject(JamsComponent).ngOnDestroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  function load(jams: Jam[] = [jam(1, '2024-01-01T10:00:00.000000Z')]) {
    jamService.getJamByGameId.mockReturnValue(of(jams));
    const comp = TestBed.inject(JamsComponent);
    comp.state$.invoke((state) => state.withQueryId(71).withAutoRefresh(true));
    comp.refresh();
    return comp;
  }

  it('loads static data once, then auto-refreshes only the game + jam delta', () => {
    load();

    // One-off static load: teams/skaters/lines + actions + one full jam fetch.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000); // one auto-refresh tick

    // Static services are not called again; the tick fetches only game + delta.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledWith(
      71,
      '2024-01-01T10:00:00.000000Z',
    );
  });

  it('merges the delta into the jams and asks for newer changes next time', () => {
    const comp = load([
      { ...jam(1, '2024-01-01T10:00:00.000000Z'), team1Score: 1 },
      { ...jam(2, '2024-01-01T10:01:00.000000Z'), team1Score: 2 },
    ]);
    jamService.getJamDelta.mockReturnValue(
      of({
        jams: [
          { ...jam(2, '2024-01-01T10:05:00.000000Z'), team1Score: 8 }, // rescored
          { ...jam(3, '2024-01-01T10:06:00.000000Z'), team1Score: 4 }, // new
        ],
        allIds: [1, 2, 3],
      }),
    );

    vi.advanceTimersByTime(3000);

    expect(
      comp.state$.getValue().data.jams.map((j) => [j.id, j.team1Score]),
    ).toEqual([
      [1, 1],
      [2, 8],
      [3, 4],
    ]);

    vi.advanceTimersByTime(3000);
    expect(jamService.getJamDelta).toHaveBeenLastCalledWith(
      71,
      '2024-01-01T10:06:00.000000Z',
    );
  });

  it('drops a jam the server no longer lists', () => {
    const comp = load([
      jam(1, '2024-01-01T10:00:00.000000Z'),
      jam(2, '2024-01-01T10:01:00.000000Z'),
    ]);
    jamService.getJamDelta.mockReturnValue(of({ jams: [], allIds: [2] }));

    vi.advanceTimersByTime(3000);

    expect(comp.state$.getValue().data.jams.map((j) => j.id)).toEqual([2]);
  });
});
