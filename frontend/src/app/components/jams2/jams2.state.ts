import {Game} from "../../models/game";
import {NameCueTools} from "../../tools/name-cue.tools";
import {Team} from "../../models/team";
import {Skater} from "../../models/skater";
import {Jam} from "../../models/jam";
import {Action} from "../../models/action";
import {JamExtraData} from "../../models/jam-extra-data";
import {TeamLine} from "../../models/team-line";
import {LapInfo} from "../../models/lapInfo";

// Minimal per-jam view data rendered in the rail. The rail only shows the
// score and the jammer number for each team, kept as strings so an empty
// selection renders cleanly.
export interface Jams2RailItem {
  period: number;
  jamNumber: number;
  team1Score: number;
  team2Score: number;
  team1JammerNumber: string;
  team2JammerNumber: string;
  team1Lead: boolean;
  team2Lead: boolean;
  selected: boolean;
}

// One blocker slot in the editor (pivot or numbered blocker).
export interface Jams2Blocker {
  teamIndex: number;
  blockerIndex: number; // 0 = pivot, 1..3 = blockers
  isPivot: boolean;
  area: string;         // CSS grid-area name
  skater?: Skater;
  penalties: number;
}

// View data for the single-jam editor (header + jammer bar + track + blockers).
export interface Jams2Editor {
  period: number;
  jamNumber: number;
  isLastJamInPeriod: boolean;
  jammer1?: Skater;
  jammer2?: Skater;
  team1Score: number;
  team2Score: number;
  team1Penalties: number;
  team2Penalties: number;
  team1StarPass: boolean;
  team2StarPass: boolean;
  // 1 = team1 lead, 0 = explicit no lead, 2 = team2 lead, undefined/-1 = unset.
  lead?: number;
  team1Line?: TeamLine;
  team2Line?: TeamLine;
  team1Pivot?: Skater;
  team2Pivot?: Skater;
  blockers: Jams2Blocker[];
}

export interface Jams2Data {
  gameId?: number;
  game?: Game;
  team1?: Team;
  team2?: Team;
  skaters1: Skater[];
  skaters2: Skater[];
  lines1: TeamLine[];
  lines2: TeamLine[];
  jams: Jam[];
  actions: Action[];
  autoRefresh: boolean;
  selectedPeriod?: number;
  selectedJamNumber?: number;
  // Which period (1 or 2) the rail is currently showing.
  railPeriod?: number;
  // Pre-computed rail items indexed by [periodIndex].
  periodRailItems: Jams2RailItem[][];
}

export class Jams2State {
  readonly data: Jams2Data;

  constructor(data: Jams2Data) {
    this.data = data;
  }

  public static create(): Jams2State {
    return new Jams2State({
      gameId: undefined,
      game: undefined,
      team1: undefined,
      team2: undefined,
      skaters1: [],
      skaters2: [],
      lines1: [],
      lines2: [],
      jams: [],
      actions: [],
      autoRefresh: true,
      selectedPeriod: undefined,
      selectedJamNumber: undefined,
      railPeriod: undefined,
      periodRailItems: [[], []],
    });
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canEditJams(): boolean {
    return this.canEdit && !this.data.game?.isFinished;
  }

  public get team1Name(): string {
    return NameCueTools.teamName(this.data.team1?.displayName ?? 'Team 1', this.data.game?.nameCue1);
  }

  public get team2Name(): string {
    return NameCueTools.teamName(this.data.team2?.displayName ?? 'Team 2', this.data.game?.nameCue2);
  }

  public get selectedItem(): Jams2RailItem | undefined {
    for (const items of this.data.periodRailItems) {
      const found = items.find(item => item.selected);
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  // The period (1 or 2) currently shown in the rail. Defaults to the last
  // period that has jams.
  public get railPeriod(): number {
    if (this.data.railPeriod) {
      return this.data.railPeriod;
    }
    return this.data.periodRailItems[1].length > 0 ? 2 : 1;
  }

  // Rail items for the currently shown period.
  public get railItems(): Jams2RailItem[] {
    return this.data.periodRailItems[this.railPeriod - 1] ?? [];
  }

  // The number a newly added jam would get within the given period.
  public nextJamNumber(period: number): number {
    const items = this.data.periodRailItems[period - 1] ?? [];
    return items.reduce((max, item) => Math.max(max, item.jamNumber), 0) + 1;
  }

  public isLastJamInPeriod(period: number, jamNumber: number): boolean {
    const max = this.data.jams
      .filter(jam => jam.period === period)
      .reduce((m, jam) => Math.max(m, jam.jamNumber), 0);
    return jamNumber === max;
  }

  public get selectedJam(): Jam | undefined {
    return this.data.jams.find(jam =>
      jam.period === this.data.selectedPeriod && jam.jamNumber === this.data.selectedJamNumber);
  }

  public get selectedEditor(): Jams2Editor | undefined {
    const jam = this.selectedJam;
    if (!jam) {
      return undefined;
    }
    const extra = JamExtraData.fromJson(jam.extraData);
    const jammer1 = this.findSkater(0, jam.team1JammerId);
    const jammer2 = this.findSkater(1, jam.team2JammerId);
    const team1Pivot = this.findSkater(0, jam.team1PivotId);
    const team2Pivot = this.findSkater(1, jam.team2PivotId);
    const penalties = (skater?: Skater) => skater ? extra.penalties.filter(p => p.skaterId === skater.id).length : 0;
    const blocker = (teamIndex: number, blockerIndex: number, isPivot: boolean, skaterId: any): Jams2Blocker => {
      const skater = this.findSkater(teamIndex, skaterId);
      return {
        teamIndex,
        blockerIndex,
        isPivot,
        area: `b${teamIndex + 1}${isPivot ? 'p' : blockerIndex}`,
        skater,
        penalties: penalties(skater),
      };
    };
    return {
      period: jam.period,
      jamNumber: jam.jamNumber,
      isLastJamInPeriod: this.isLastJamInPeriod(jam.period, jam.jamNumber),
      jammer1: jammer1,
      jammer2: jammer2,
      team1Score: jam.team1Score || 0,
      team2Score: jam.team2Score || 0,
      team1Penalties: penalties(jammer1),
      team2Penalties: penalties(jammer2),
      team1StarPass: !!jam.team1StarPass,
      team2StarPass: !!jam.team2StarPass,
      lead: jam.lead,
      team1Line: jam.team1LineId != null ? this.data.lines1.find(l => l.id === jam.team1LineId) : undefined,
      team2Line: jam.team2LineId != null ? this.data.lines2.find(l => l.id === jam.team2LineId) : undefined,
      team1Pivot: team1Pivot,
      team2Pivot: team2Pivot,
      // Desktop order, left to right: team1 pivot + blockers, then team2 blockers + pivot.
      blockers: [
        blocker(0, 0, true, team1Pivot?.id),
        blocker(0, 1, false, jam.team1Blocker1Id),
        blocker(0, 2, false, jam.team1Blocker2Id),
        blocker(0, 3, false, jam.team1Blocker3Id),
        blocker(1, 1, false, jam.team2Blocker1Id),
        blocker(1, 2, false, jam.team2Blocker2Id),
        blocker(1, 3, false, jam.team2Blocker3Id),
        blocker(1, 0, true, team2Pivot?.id),
      ],
    };
  }

  private findSkater(teamIndex: number, skaterId: any): Skater | undefined {
    if (skaterId == null) {
      return undefined;
    }
    const skaters = teamIndex === 0 ? this.data.skaters1 : this.data.skaters2;
    return skaters.find(s => s.id === skaterId);
  }

  // Laps for the selected jam, filtered to one team's skaters (for the track).
  public selectedLaps(teamIndex: number): LapInfo[] {
    const jam = this.selectedJam;
    if (!jam) {
      return [];
    }
    const skaters = teamIndex === 0 ? this.data.skaters1 : this.data.skaters2;
    const ids = new Set(skaters.map(s => s.id));
    return JamExtraData.fromJson(jam.extraData).laps.filter(lap => ids.has(lap.skaterId));
  }

  public withRailPeriod(period: number): Jams2State {
    return new Jams2State({
      ...this.data,
      railPeriod: period,
    });
  }

  public withQueryId(gameId: number | undefined): Jams2State {
    return new Jams2State({
      ...this.data,
      gameId: gameId,
    });
  }

  public refreshGame(game?: Game): Jams2State {
    return new Jams2State({
      ...this.data,
      game: game,
    });
  }

  public refresh(team1: Team, team2: Team, skaters1: Skater[], skaters2: Skater[], lines1: TeamLine[], lines2: TeamLine[], game: Game | undefined, jams: Jam[], actions: Action[]): Jams2State {
    const sortedJams = jams.slice().sort((a, b) => (a.period * 1000 + a.jamNumber) - (b.period * 1000 + b.jamNumber));
    return new Jams2State({
      ...this.data,
      game: game,
      team1: team1,
      team2: team2,
      skaters1: skaters1,
      skaters2: skaters2,
      lines1: lines1,
      lines2: lines2,
      jams: sortedJams,
      actions: actions,
    }).rebuildRail();
  }

  public withAutoRefresh(autoRefresh: boolean): Jams2State {
    return new Jams2State({
      ...this.data,
      autoRefresh: autoRefresh,
    });
  }

  public refreshJam(updatedJam: Jam): Jams2State {
    const updatedJams = this.data.jams.map(j => {
      if (j.gameId === updatedJam.gameId && j.period === updatedJam.period && j.jamNumber === updatedJam.jamNumber) {
        return updatedJam;
      }
      return j;
    });
    if (updatedJams.find(j => j.gameId === updatedJam.gameId && j.period === updatedJam.period && j.jamNumber === updatedJam.jamNumber) == null) {
      updatedJams.push(updatedJam);
    }
    return new Jams2State({
      ...this.data,
      jams: updatedJams,
    }).rebuildRail();
  }

  public deleteJam(period: number, jamNumber: number): Jams2State {
    const jams = this.data.jams.filter(jam => jam.period !== period || jam.jamNumber !== jamNumber);
    return new Jams2State({
      ...this.data,
      jams: jams,
    }).rebuildRail();
  }

  // Select a jam by period + number. Recomputes the per-item selected flag so
  // the rail highlights the active jam and the editor reflects the selection.
  public withSelection(period: number, jamNumber: number): Jams2State {
    return new Jams2State({
      ...this.data,
      selectedPeriod: period,
      selectedJamNumber: jamNumber,
    }).applySelection();
  }

  // Rebuilds the rail items from the current jams + skaters and resolves the
  // selection: keep the current selection if it still exists, otherwise default
  // to the last jam (so a refresh lands on the most recent jam).
  private rebuildRail(): Jams2State {
    const skater1Map: Record<number, Skater> = {};
    const skater2Map: Record<number, Skater> = {};
    this.data.skaters1.forEach(s => skater1Map[s.id] = s);
    this.data.skaters2.forEach(s => skater2Map[s.id] = s);

    const periodRailItems: Jams2RailItem[][] = [[], []];
    for (const jam of this.data.jams) {
      const periodIndex = jam.period - 1;
      if (periodIndex < 0 || periodIndex > 1) {
        continue;
      }
      periodRailItems[periodIndex].push({
        period: jam.period,
        jamNumber: jam.jamNumber,
        team1Score: jam.team1Score || 0,
        team2Score: jam.team2Score || 0,
        team1JammerNumber: (jam.team1JammerId != null ? skater1Map[jam.team1JammerId] : undefined)?.derbyNumber ?? '',
        team2JammerNumber: (jam.team2JammerId != null ? skater2Map[jam.team2JammerId] : undefined)?.derbyNumber ?? '',
        team1Lead: jam.lead === 1,
        team2Lead: jam.lead === 2,
        selected: false,
      });
    }

    return new Jams2State({
      ...this.data,
      periodRailItems: periodRailItems,
      railPeriod: this.data.railPeriod ?? (periodRailItems[1].length > 0 ? 2 : 1),
    }).resolveSelection().applySelection();
  }

  private resolveSelection(): Jams2State {
    const exists = this.data.jams.some(j => j.period === this.data.selectedPeriod && j.jamNumber === this.data.selectedJamNumber);
    if (exists) {
      return this;
    }
    const lastJam = this.data.jams[this.data.jams.length - 1];
    return new Jams2State({
      ...this.data,
      selectedPeriod: lastJam?.period,
      selectedJamNumber: lastJam?.jamNumber,
    });
  }

  private applySelection(): Jams2State {
    const period = this.data.selectedPeriod;
    const jamNumber = this.data.selectedJamNumber;
    const periodRailItems = this.data.periodRailItems.map(items =>
      items.map(item => ({
        ...item,
        selected: item.period === period && item.jamNumber === jamNumber,
      })));
    return new Jams2State({
      ...this.data,
      periodRailItems: periodRailItems,
    });
  }
}
