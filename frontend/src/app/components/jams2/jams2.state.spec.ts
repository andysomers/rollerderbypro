import { Jams2State } from './jams2.state';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';
import { TeamLine } from '../../models/team-line';
import { Jam } from '../../models/jam';
import { Action } from '../../models/action';
import { Game } from '../../models/game';

function team(id: number, displayName: string): Team {
  return { id, leagueId: 1, displayName };
}

function skater(
  id: number,
  teamId: number,
  derbyName: string,
  opts: Partial<Skater> = {},
): Skater {
  return {
    id,
    teamId,
    derbyName,
    derbyNumber: String(id),
    isActive: true,
    isJammer: false,
    isCaptain: false,
    isPivot: false,
    ...opts,
  };
}

function line(id: number, teamId: number, displayName: string): TeamLine {
  return { id, teamId, displayName, isActive: true };
}

function game(overrides: Partial<Game> = {}): Game {
  return {
    id: 71,
    location: 'Test',
    teamId1: 1,
    teamColor1: 'pink',
    teamId2: 2,
    teamColor2: 'black',
    isLive: true,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [],
    ...overrides,
  };
}

interface JamOpts {
  id?: number;
  period?: number;
  team1JammerId?: number;
  team2JammerId?: number;
  team1PivotId?: number;
  team2PivotId?: number;
  team1Blocker1Id?: number;
  team2Blocker1Id?: number;
  team1LineId?: number;
  team2LineId?: number;
  team1Score?: number;
  team2Score?: number;
  lead?: number;
  extraData?: string;
}

function jam(jamNumber: number, opts: JamOpts = {}): Jam {
  return {
    id: opts.id ?? jamNumber,
    gameId: 71,
    period: opts.period ?? 1,
    jamNumber,
    team1JammerId: opts.team1JammerId,
    team2JammerId: opts.team2JammerId,
    team1PivotId: opts.team1PivotId,
    team2PivotId: opts.team2PivotId,
    team1Blocker1Id: opts.team1Blocker1Id,
    team2Blocker1Id: opts.team2Blocker1Id,
    team1LineId: opts.team1LineId,
    team2LineId: opts.team2LineId,
    team1Score: opts.team1Score ?? 0,
    team2Score: opts.team2Score ?? 0,
    lead: opts.lead,
    extraData: opts.extraData,
  };
}

function buildState(
  opts: {
    game?: Game;
    skaters1?: Skater[];
    skaters2?: Skater[];
    lines1?: TeamLine[];
    lines2?: TeamLine[];
    jams?: Jam[];
    actions?: Action[];
  } = {},
): Jams2State {
  return Jams2State.create().refresh(
    team(1, 'Team Alpha'),
    team(2, 'Team Bravo'),
    opts.skaters1 ?? [],
    opts.skaters2 ?? [],
    opts.lines1 ?? [],
    opts.lines2 ?? [],
    opts.game ?? game(),
    opts.jams ?? [],
    opts.actions ?? [Action.EDIT],
  );
}

describe('Jams2State', () => {
  it('sorts jams, builds period rail items, and selects the latest jam by default', () => {
    const state = buildState({
      skaters1: [skater(10, 1, 'Alpha', { derbyNumber: '010' })],
      skaters2: [skater(20, 2, 'Beta', { derbyNumber: '020' })],
      jams: [
        jam(2, { period: 1, team1Score: 3, team2Score: 1 }),
        jam(1, {
          period: 2,
          team1JammerId: 10,
          team2JammerId: 20,
          team1Score: 5,
          team2Score: 4,
          lead: 2,
        }),
        jam(1, { period: 1, team1Score: 1, team2Score: 0 }),
      ],
    });

    expect(state.data.jams.map((j) => `${j.period}.${j.jamNumber}`)).toEqual([
      '1.1',
      '1.2',
      '2.1',
    ]);
    expect(state.railPeriod).toBe(2);
    expect(state.data.selectedPeriod).toBe(2);
    expect(state.data.selectedJamNumber).toBe(1);
    expect(state.railItems.length).toBe(1);
    expect(state.railItems[0]).toEqual(
      expect.objectContaining({
        period: 2,
        jamNumber: 1,
        team1JammerNumber: '010',
        team2JammerNumber: '020',
        team1Lead: false,
        team2Lead: true,
        selected: true,
      }),
    );
  });

  it('derives selected editor details, penalties, blockers, lines and laps', () => {
    const extraData = JSON.stringify({
      penalties: [{ skaterId: 10 }, { skaterId: 10 }, { skaterId: 21 }],
      laps: [
        { skaterId: 10, segment: 1, lane: 1 },
        { skaterId: 20, segment: 2, lane: 1 },
        { skaterId: 999, segment: 3, lane: 1 },
      ],
    });
    const state = buildState({
      skaters1: [
        skater(10, 1, 'Alpha', { isJammer: true }),
        skater(11, 1, 'Pivot One', { isPivot: true }),
      ],
      skaters2: [
        skater(20, 2, 'Beta', { isJammer: true }),
        skater(21, 2, 'Blocker Two'),
      ],
      lines1: [line(100, 1, 'Line A')],
      lines2: [line(200, 2, 'Line B')],
      jams: [
        jam(1, {
          team1JammerId: 10,
          team2JammerId: 20,
          team1PivotId: 11,
          team2Blocker1Id: 21,
          team1LineId: 100,
          team2LineId: 200,
          team1Score: 7,
          team2Score: 3,
          lead: 1,
          extraData,
        }),
      ],
    });

    const editor = state.selectedEditor!;
    expect(editor.jammer1?.id).toBe(10);
    expect(editor.jammer2?.id).toBe(20);
    expect(editor.team1Penalties).toBe(2);
    expect(editor.team2Penalties).toBe(0);
    expect(editor.team1Line?.displayName).toBe('Line A');
    expect(editor.team2Line?.displayName).toBe('Line B');
    expect(editor.team1Pivot?.id).toBe(11);
    expect(editor.blockers.find((b) => b.area === 'b1p')?.skater?.id).toBe(11);
    expect(editor.blockers.find((b) => b.area === 'b21')?.penalties).toBe(1);
    expect(state.selectedLaps(0).map((l) => l.skaterId)).toEqual([10]);
    expect(state.selectedLaps(1).map((l) => l.skaterId)).toEqual([20]);
  });

  it('keeps an existing selection across refreshes and falls back after deleting it', () => {
    const selected = buildState({
      jams: [
        jam(1, { period: 1 }),
        jam(2, { period: 1 }),
        jam(1, { period: 2 }),
      ],
    }).withSelection(1, 2);

    const refreshed = selected.refreshJam(jam(1, { period: 2, team1Score: 9 }));
    expect(refreshed.data.selectedPeriod).toBe(1);
    expect(refreshed.data.selectedJamNumber).toBe(2);
    expect(refreshed.selectedItem?.jamNumber).toBe(2);

    const deleted = refreshed.deleteJam(1, 2);
    expect(deleted.data.selectedPeriod).toBe(2);
    expect(deleted.data.selectedJamNumber).toBe(1);
    expect(deleted.selectedItem).toEqual(
      expect.objectContaining({ period: 2, jamNumber: 1 }),
    );
  });

  it('adds new jams to the rail and calculates the next jam number for the visible period', () => {
    const state = buildState({
      jams: [jam(1, { period: 1 }), jam(1, { period: 2 })],
    })
      .withRailPeriod(1)
      .refreshJam(jam(2, { period: 1, team1Score: 4 }));

    expect(state.railPeriod).toBe(1);
    expect(state.railItems.map((item) => item.jamNumber)).toEqual([1, 2]);
    expect(state.nextJamNumber(1)).toBe(3);
  });

  it('disables jam editing without edit action or after the game is finished', () => {
    expect(buildState({ actions: [] }).canEditJams).toBe(false);
    expect(
      buildState({ game: game({ isFinished: true }), actions: [Action.EDIT] })
        .canEditJams,
    ).toBe(false);
    expect(
      buildState({ game: game({ isFinished: false }), actions: [Action.EDIT] })
        .canEditJams,
    ).toBe(true);
  });

  describe('team names', () => {
    it('falls back to Team 1 and Team 2 before the teams are loaded', () => {
      const state = Jams2State.create();
      expect(state.team1Name).toBe('Team 1');
      expect(state.team2Name).toBe('Team 2');
    });

    it('uses the display names once loaded', () => {
      const state = buildState();
      expect(state.team1Name).toBe('Team Alpha');
      expect(state.team2Name).toBe('Team Bravo');
    });
  });

  describe('without a selected jam', () => {
    it('has no editor, no jam and no laps when the game has no jams', () => {
      const state = buildState({ jams: [] });
      expect(state.selectedJam).toBeUndefined();
      expect(state.selectedEditor).toBeUndefined();
      expect(state.selectedItem).toBeUndefined();
      expect(state.selectedLaps(0)).toEqual([]);
      expect(state.selectedLaps(1)).toEqual([]);
    });

    it('starts the rail on period 1 and numbers the first jam 1', () => {
      const state = buildState({ jams: [] });
      expect(state.railPeriod).toBe(1);
      expect(state.railItems).toEqual([]);
      expect(state.nextJamNumber(1)).toBe(1);
      expect(state.nextJamNumber(2)).toBe(1);
    });

    it('has no editor when the selection points at a jam that does not exist', () => {
      const state = buildState({ jams: [jam(1)] }).withSelection(2, 7);
      expect(state.selectedEditor).toBeUndefined();
      expect(state.selectedItem).toBeUndefined();
    });
  });

  describe('editing permission without a game', () => {
    it('needs the edit action even before the game is loaded', () => {
      const noGame = (actions: Action[]) =>
        Jams2State.create().refresh(
          team(1, 'A'),
          team(2, 'B'),
          [],
          [],
          [],
          [],
          undefined,
          [],
          actions,
        );
      expect(noGame([]).canEditJams).toBe(false);
      expect(noGame([Action.READ]).canEditJams).toBe(false);
    });
  });

  describe('rail periods', () => {
    it('keeps jams of period 0 and 3 off the rail', () => {
      const state = buildState({
        jams: [
          jam(1, { period: 0 }),
          jam(1, { period: 1 }),
          jam(1, { period: 2 }),
          jam(1, { period: 3 }),
        ],
      });
      expect(state.data.jams.length).toBe(4);
      expect(state.data.periodRailItems.map((items) => items.length)).toEqual([
        1, 1,
      ]);
      expect(state.nextJamNumber(1)).toBe(2);
      expect(state.nextJamNumber(3)).toBe(1); // no rail for period 3
    });

    it('shows period 1 until the second period has a jam', () => {
      expect(buildState({ jams: [jam(1), jam(2)] }).railPeriod).toBe(1);
      expect(
        buildState({ jams: [jam(1), jam(1, { period: 2 })] }).railPeriod,
      ).toBe(2);
    });

    it('lets the user switch the shown period', () => {
      const state = buildState({
        jams: [jam(1), jam(1, { period: 2 })],
      }).withRailPeriod(1);
      expect(state.railPeriod).toBe(1);
      expect(state.railItems.map((item) => item.period)).toEqual([1]);
    });
  });

  describe('jam numbering and the last jam', () => {
    it('numbers the next jam after the highest one, even with a gap', () => {
      const state = buildState({ jams: [jam(1), jam(4)] });
      expect(state.nextJamNumber(1)).toBe(5);
    });

    it('knows the last jam of each period separately', () => {
      const state = buildState({
        jams: [jam(1), jam(2), jam(1, { period: 2 })],
      });
      expect(state.isLastJamInPeriod(1, 2)).toBe(true);
      expect(state.isLastJamInPeriod(1, 1)).toBe(false);
      expect(state.isLastJamInPeriod(2, 1)).toBe(true);
    });
  });

  describe('rail item fallbacks', () => {
    it('shows no jammer number when the jammer is unknown or not on the roster', () => {
      const state = buildState({
        skaters1: [skater(10, 1, 'Alpha', { derbyNumber: '010' })],
        jams: [jam(1, { team1JammerId: 99, team2JammerId: undefined })],
      });
      expect(state.railItems[0].team1JammerNumber).toBe('');
      expect(state.railItems[0].team2JammerNumber).toBe('');
    });

    it('shows no lead when the lead is unset', () => {
      const item = buildState({ jams: [jam(1)] }).railItems[0];
      expect(item.team1Lead).toBe(false);
      expect(item.team2Lead).toBe(false);
    });
  });
});
