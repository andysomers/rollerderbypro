import {TestBed, fakeAsync, tick} from '@angular/core/testing';
import {of} from 'rxjs';
import {JamsComponent} from './jams.component';
import {TeamService} from '../../services/team.service';
import {SkaterService} from '../../services/skater.service';
import {GameService} from '../../services/game.service';
import {ColorService} from '../../services/color.service';
import {JamService} from '../../services/jam.service';
import {TeamLineService} from '../../services/team-line.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {PageService} from '../../services/page.service';
import {ActivatedRoute, Router} from '@angular/router';
import {Game} from '../../models/game';
import {Jam} from '../../models/jam';

function game(): Game {
  return {
    id: 71, location: '', teamId1: 1, teamColor1: 'pink', teamId2: 2, teamColor2: 'black',
    isLive: true, isFinished: false, liveStreamUrl: '', tenantIds: [],
  } as Game;
}

function jam(id: number, updatedOn: string): Jam {
  return {id, gameId: 71, period: 1, jamNumber: id, updatedOn: updatedOn as unknown as Date};
}

describe('JamsComponent polling', () => {
  let teamService: any, skaterService: any, gameService: any, jamService: any,
    teamLineService: any, notificationService: any, dialogService: any, pageService: any;

  beforeEach(() => {
    teamService = jasmine.createSpyObj('TeamService', ['getTeam']);
    teamService.getTeam.and.callFake((id: number) => of({id, leagueId: 1, displayName: 'T' + id}));
    skaterService = jasmine.createSpyObj('SkaterService', ['getSkatersByTeamId']);
    skaterService.getSkatersByTeamId.and.returnValue(of([]));
    teamLineService = jasmine.createSpyObj('TeamLineService', ['getTeamLinesByTeamId']);
    teamLineService.getTeamLinesByTeamId.and.returnValue(of([]));
    gameService = jasmine.createSpyObj('GameService', ['oneById']);
    gameService.oneById.and.returnValue(of(game()));
    jamService = jasmine.createSpyObj('JamService', ['getActions', 'getJamByGameId', 'getJamDelta']);
    jamService.getActions.and.returnValue(of([]));
    jamService.getJamByGameId.and.returnValue(of([jam(1, '2024-01-01T10:00:00.000000Z')]));
    jamService.getJamDelta.and.returnValue(of({jams: [], allIds: [1]}));
    notificationService = jasmine.createSpyObj('NotificationService', ['show']);
    dialogService = jasmine.createSpyObj('DialogService', ['show']);
    pageService = jasmine.createSpyObj('PageService', ['invoke']);

    TestBed.configureTestingModule({
      providers: [
        JamsComponent,
        {provide: TeamService, useValue: teamService},
        {provide: SkaterService, useValue: skaterService},
        {provide: TeamLineService, useValue: teamLineService},
        {provide: GameService, useValue: gameService},
        {provide: ColorService, useValue: {loadWith: (source: unknown) => source}},
        {provide: JamService, useValue: jamService},
        {provide: NotificationService, useValue: notificationService},
        {provide: DialogService, useValue: dialogService},
        {provide: PageService, useValue: pageService},
        {provide: ActivatedRoute, useValue: {}},
        {provide: Router, useValue: {}},
      ],
    });
  });

  it('loads static data once, then auto-refreshes only the game + jam delta', fakeAsync(() => {
    const comp = TestBed.inject(JamsComponent);
    comp.state$.invoke(state => state.withQueryId(71).withAutoRefresh(true));
    comp.refresh();

    // One-off static load: teams/skaters/lines + actions + one full jam fetch.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamByGameId).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).not.toHaveBeenCalled();

    tick(3000); // one auto-refresh tick

    // Static services are not called again; the tick fetches only game + delta.
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(skaterService.getSkatersByTeamId).toHaveBeenCalledTimes(2);
    expect(teamLineService.getTeamLinesByTeamId).toHaveBeenCalledTimes(2);
    expect(jamService.getActions).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledTimes(1);
    expect(jamService.getJamDelta).toHaveBeenCalledWith(71, '2024-01-01T10:00:00.000000Z');

    comp.ngOnDestroy(); // cancel the scheduled next refresh
  }));
});
