import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { GameComponent } from './game.component';
import { LeagueService } from '../../services/league.service';
import { TeamService } from '../../services/team.service';
import { SkaterService } from '../../services/skater.service';
import { GameService } from '../../services/game.service';
import { JamService } from '../../services/jam.service';
import { StatsBookService } from '../../services/statsbook.service';
import { TenantService } from '../../services/tenant.service';
import { SessionService } from '../../services/session.service';
import { NotificationService } from '../../services/notification.service';
import { DialogService } from '../../services/dialog.service';
import { PageService } from '../../services/page.service';
import { Action } from '../../models/action';
import { DialogOptions } from '../../models/dialog-options';
import { StatsBook } from '../../models/statsbook';

const STATSBOOK: StatsBook = {
  id: 1,
  gameId: 71,
  fileName: 'statsbook.xlsx',
  uploadedOn: '2024-01-01T10:00:00Z',
  jamCount: 49,
  score1: 138,
  score2: 101,
  penalties1: 22,
  penalties2: 28,
  warnings: [],
};

describe('GameComponent StatsBook', () => {
  const file = new File(['x'], 'statsbook.xlsx');
  let comp: GameComponent;
  let statsBookService: any, notificationService: any, dialogService: any;

  function load(
    statsBook?: StatsBook,
    game = {},
    actions = [Action.EDIT],
  ): void {
    comp.state$.invoke((state) =>
      state.withQueryId(71).refresh(
        [{ id: 1, displayName: 'League' } as any],
        [
          { id: 1, leagueId: 1, displayName: 'One' },
          { id: 2, leagueId: 1, displayName: 'Two' },
        ],
        [],
        { id: 71, teamId1: 1, teamId2: 2, isFinished: true, ...game } as any,
        [],
        actions,
        statsBook,
      ),
    );
  }

  function choose(): any {
    const event = { target: { files: [file], value: 'statsbook.xlsx' } };
    comp.withStatsBookFile(event);
    return event;
  }

  function confirmDialog(): void {
    (
      vi.mocked(dialogService.show).mock.lastCall[0] as DialogOptions
    ).onConfirm();
  }

  beforeEach(() => {
    statsBookService = {
      oneByGameId: vi.fn().mockName('StatsBookService.oneByGameId'),
      upload: vi.fn().mockName('StatsBookService.upload'),
      delete: vi.fn().mockName('StatsBookService.delete'),
    };
    statsBookService.upload.mockReturnValue(of(STATSBOOK));
    statsBookService.delete.mockReturnValue(of(undefined));
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    dialogService = {
      show: vi.fn().mockName('DialogService.show'),
    };

    TestBed.configureTestingModule({
      providers: [
        GameComponent,
        { provide: StatsBookService, useValue: statsBookService },
        { provide: NotificationService, useValue: notificationService },
        { provide: DialogService, useValue: dialogService },
        {
          provide: PageService,
          useValue: {
            invoke: vi.fn().mockName('PageService.invoke'),
          },
        },
        ...[
          LeagueService,
          TeamService,
          SkaterService,
          GameService,
          JamService,
          TenantService,
          SessionService,
          ActivatedRoute,
          Router,
        ].map((service) => ({ provide: service, useValue: {} })),
      ],
    });
    comp = TestBed.inject(GameComponent);
  });

  it('can only be uploaded by editors, for a finished game with two teams', () => {
    load();
    expect(comp.state$.getValue().canUploadStatsBook).toBe(true);
    load(undefined, { isFinished: false });
    expect(comp.state$.getValue().canUploadStatsBook).toBe(false);
    load(undefined, { teamId2: null });
    expect(comp.state$.getValue().canUploadStatsBook).toBe(false);
    load(undefined, {}, []);
    expect(comp.state$.getValue().canUploadStatsBook).toBe(false);
  });

  it('shows the uploaded StatsBook and keeps unsaved changes to the game', () => {
    load();
    comp.withLocation({ target: { value: 'Nantes' } });
    const event = choose();

    expect(statsBookService.upload).toHaveBeenCalledTimes(1);

    expect(statsBookService.upload).toHaveBeenCalledWith(71, file, undefined);
    expect(event.target.value).toBe('');
    const state = comp.state$.getValue();
    expect(state.statsBookSummary).toBe(
      '49 jams, score 138 - 101, penalties 22 - 28',
    );
    expect(state.data.statsBookLoading).toBe(false);
    expect(state.data.location).toBe('Nantes');
  });

  it('asks before replacing a StatsBook', () => {
    load(STATSBOOK);
    choose();
    expect(statsBookService.upload).not.toHaveBeenCalled();
    confirmDialog();
    expect(statsBookService.upload).toHaveBeenCalledTimes(1);
  });

  it('asks which team is which when the API cannot tell', () => {
    load();
    statsBookService.upload.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: { homeTeam: 'Home', awayTeam: 'Away' },
      })),
    );
    choose();
    expect(comp.state$.getValue().data.statsBookTeams?.homeTeam).toBe('Home');
    expect(comp.state$.getValue().statsBookTeamNames).toEqual([
      'League / One',
      'League / Two',
    ]);
    expect(notificationService.show).not.toHaveBeenCalled();

    statsBookService.upload.mockReturnValue(of(STATSBOOK));
    comp.withStatsBookHomeTeam(2);
    expect(vi.mocked(statsBookService.upload).mock.lastCall).toEqual([
      71,
      file,
      2,
    ]);
    expect(comp.state$.getValue().data.statsBookTeams).toBeUndefined();
    expect(comp.state$.getValue().data.statsBook).toEqual(STATSBOOK);
  });

  it('does not upload after cancelling the question', () => {
    load();
    statsBookService.upload.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: { homeTeam: 'Home', awayTeam: 'Away' },
      })),
    );
    choose();
    comp.cancelStatsBook();
    comp.withStatsBookHomeTeam(1);
    expect(statsBookService.upload).toHaveBeenCalledTimes(1);
    expect(comp.state$.getValue().data.statsBookTeams).toBeUndefined();
  });

  it('shows why an upload failed and keeps the earlier StatsBook', () => {
    load(STATSBOOK);
    statsBookService.upload.mockReturnValue(
      throwError(() => ({ status: 400, error: { error: 'No jams found' } })),
    );
    choose();
    confirmDialog();
    expect(vi.mocked(notificationService.show).mock.lastCall[0].text).toBe(
      'No jams found',
    );
    expect(comp.state$.getValue().data.statsBook).toEqual(STATSBOOK);
    expect(comp.state$.getValue().data.statsBookLoading).toBe(false);
  });

  it('deletes the StatsBook after confirmation', () => {
    load(STATSBOOK);
    comp.deleteStatsBook();
    expect(statsBookService.delete).not.toHaveBeenCalled();
    confirmDialog();
    expect(statsBookService.delete).toHaveBeenCalledTimes(1);
    expect(statsBookService.delete).toHaveBeenCalledWith(71);
    expect(comp.state$.getValue().data.statsBook).toBeUndefined();
  });
});
