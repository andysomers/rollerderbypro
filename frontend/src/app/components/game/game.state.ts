import {Game} from "../../models/game";
import {League} from "../../models/league";
import {Team} from "../../models/team";
import {Skater} from "../../models/skater";
import {Color} from "../../models/color";
import {Jam} from "../../models/jam";
import {Action} from "../../models/action";
import {Tenant} from "../../models/tenant";
import {NameCueTools} from "../../tools/name-cue.tools";

export interface GameData {
  gameId?: number;
  game?: Game;
  leagues: League[];
  teams: Team[];
  skaters: Skater[];
  jams: Jam[];
  actions: Action[];
  colors: Color[];
  startDate?: Date;
  startDateError: string;
  location: string;
  locationError: string;
  league1?: League;
  league2?: League;
  team1?: Team;
  team2?: Team;
  teams1: Team[];
  teams2: Team[];
  color1?: Color;
  color2?: Color;
  nameCue1: string;
  nameCue2: string;
  nameCueErrors: string[];
  isLive: boolean;
  isFinished: boolean;
  liveStreamUrl: string;
  liveStreamUrlError: string;
  dirty: boolean;
  valid: boolean;
  loading: boolean;
  allTenants: Tenant[];
  selectedTenantIds: number[];
  defaultTenantId: number | null;
}

export class GameState {
  readonly data: GameData;

  constructor(data: GameData) {
    this.data = data;
  }

  public static create(): GameState {
    return new GameState({
      gameId: undefined,
      game: undefined,
      leagues: [],
      teams: [],
      skaters: [],
      jams: [],
      actions: [],
      colors: [],
      startDate: undefined,
      startDateError: '',
      location: '',
      locationError: '',
      league1: undefined,
      league2: undefined,
      team1: undefined,
      team2: undefined,
      teams1: [],
      teams2: [],
      color1: undefined,
      color2: undefined,
      nameCue1: '',
      nameCue2: '',
      nameCueErrors: ['', ''],
      isLive: false,
      isFinished: false,
      liveStreamUrl: '',
      liveStreamUrlError: '',
      dirty: false,
      valid: true,
      loading: true,
      allTenants: [],
      selectedTenantIds: [],
      defaultTenantId: null,
    });
  }

  public refresh(leagues: League[], teams: Team[], skaters: Skater[], game: Game | undefined, jams: Jam[], actions: Action[]): GameState {
    const team1 = teams.find(team => team.id === game?.teamId1);
    const team2 = teams.find(team => team.id === game?.teamId2);
    const league1 = !team1 ? undefined : leagues.find(league => league.id === team1.leagueId);
    const league2 = !team2 ? undefined : leagues.find(league => league.id === team2.leagueId);
    const color1 = this.gameColor(game?.teamColor1, game?.teamColorName1, game?.teamColorHex1);
    const color2 = this.gameColor(game?.teamColor2, game?.teamColorName2, game?.teamColorHex2);
    const hasDefaultTenant = this.data.defaultTenantId !== null && this.data.defaultTenantId !== undefined;
    const defaultTenantIds = !game && hasDefaultTenant
      ? [this.data.defaultTenantId!]
      : [];
    return new GameState({
      ...this.data,
      game: game,
      leagues: leagues.sort((a, b) => a.displayName.localeCompare(b.displayName)),
      teams: teams,
      skaters: skaters,
      jams: jams,
      actions: actions,
      startDate: game?.startDate,
      startDateError: '',
      location: game?.location || '',
      locationError: '',
      league1: league1,
      league2: league2,
      team1: team1,
      team2: team2,
      teams1: !league1 ? [] : teams.filter(team => team.leagueId === league1.id),
      teams2: !league2 ? [] : teams.filter(team => team.leagueId === league2.id),
      color1: color1,
      color2: color2,
      nameCue1: game?.nameCue1 || '',
      nameCue2: game?.nameCue2 || '',
      isLive: game?.isLive || false,
      isFinished: game?.isFinished || false,
      liveStreamUrl: game?.liveStreamUrl || '',
      selectedTenantIds: game?.tenantIds || defaultTenantIds,
      dirty: false,
      loading: false,
    }).validate();
  }

  public withColors(colors: Color[]): GameState {
    return new GameState({
      ...this.data,
      colors: [...colors].sort((a, b) => a.name.localeCompare(b.name)),
    });
  }

  private findColor(code?: string): Color | undefined {
    return this.data.colors.find(color => color.code === code);
  }

  // Games keep a copy of their colors, which may have been changed in or deleted from the list.
  private gameColor(code?: string, name?: string, hex?: string): Color | undefined {
    if (!code) {
      return undefined;
    }
    const color = this.findColor(code);
    return color && color.name === name && color.hex === hex
      ? color
      : {code: code, name: name || code, hex: hex || '#ffffff'};
  }

  // A color that was just added in one select becomes available in the other one too.
  private withAddedColor(color?: Color): GameState {
    return !color || this.findColor(color.code) ? this : this.withColors([...this.data.colors, color]);
  }

  public withLoading(loading: boolean): GameState {
    return new GameState({
      ...this.data,
      loading: loading,
    });
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public get tenantsDirty(): boolean {
    const original = this.data.game?.tenantIds || [];
    const selected = this.data.selectedTenantIds;
    if (original.length !== selected.length) {
      return true;
    }
    return !original.every(id => selected.includes(id));
  }

  public get canSave(): boolean {
    return (this.data.dirty || this.tenantsDirty) && this.data.valid;
  }

  public get gameTitle(): string {
    const teamId1 = this.data.game?.teamId1;
    const teamId2 = this.data.game?.teamId2;
    if (teamId1 != null && teamId2 != null) {
      const team1 = this.data.teams.find(team => team.id === teamId1);
      const team2 = this.data.teams.find(team => team.id === teamId2);
      if (team1 != null && team2 != null) {
        const name1 = NameCueTools.teamName(team1.displayName, this.data.game?.nameCue1);
        const name2 = NameCueTools.teamName(team2.displayName, this.data.game?.nameCue2);
        return `${name1} vs ${name2}`;
      }
    }
    return "New Game";
  }

  withQueryId(gameId: number | undefined): GameState {
    return new GameState({
      ...this.data,
      gameId: gameId,
    });
  }

  withStartDate(startDate?: Date): GameState {
    return new GameState({
      ...this.data,
      startDate: startDate,
      dirty: true,
    }).validate();
  }

  withLocation(location?: string): GameState {
    return new GameState({
      ...this.data,
      location: location || '',
      dirty: true,
    }).validate();
  }

  withLeague1(league1?: League): GameState {
    const id = league1?.id;
    const teams1 = !id ? [] : this.data.teams.filter(team => team.leagueId === id);
    const team1 = this.data.team1 && teams1.find(team => team.id === this.data.team1!.id) ? this.data.team1 : teams1.length === 1 ? teams1[0] : undefined;
    return new GameState({
      ...this.data,
      league1: league1,
      teams1: teams1,
      team1: team1,
      nameCue1: this.nameCueOf(this.data.team1, team1, this.data.nameCue1),
      dirty: true,
    }).validate();
  }

  withLeague2(league2?: League): GameState {
    const id = league2?.id;
    const teams2 = !id ? [] : this.data.teams.filter(team => team.leagueId === id);
    const team2 = this.data.team2 && teams2.find(team => team.id === this.data.team2!.id) ? this.data.team2 : teams2.length === 1 ? teams2[0] : undefined;
    return new GameState({
      ...this.data,
      league2: league2,
      teams2: teams2,
      team2: team2,
      nameCue2: this.nameCueOf(this.data.team2, team2, this.data.nameCue2),
      dirty: true,
    }).validate();
  }

  withTeam1(team1?: Team): GameState {
    return new GameState({
      ...this.data,
      team1: team1,
      nameCue1: this.nameCueOf(this.data.team1, team1, this.data.nameCue1),
      dirty: true,
    }).validate();
  }

  withTeam2(team2?: Team): GameState {
    return new GameState({
      ...this.data,
      team2: team2,
      nameCue2: this.nameCueOf(this.data.team2, team2, this.data.nameCue2),
      dirty: true,
    }).validate();
  }

  withColor1(color?: Color): GameState {
    return new GameState({
      ...this.withAddedColor(color).data,
      color1: color,
      dirty: true,
    }).validate();
  }

  withColor2(color?: Color): GameState {
    return new GameState({
      ...this.withAddedColor(color).data,
      color2: color,
      dirty: true,
    }).validate();
  }

  withNameCue1(nameCue: string): GameState {
    return new GameState({
      ...this.data,
      nameCue1: nameCue,
      dirty: true,
    }).validate();
  }

  withNameCue2(nameCue: string): GameState {
    return new GameState({
      ...this.data,
      nameCue2: nameCue,
      dirty: true,
    }).validate();
  }

  // Another team doesn't take over the name cue of the previous one.
  private nameCueOf(previousTeam: Team | undefined, team: Team | undefined, nameCue: string): string {
    return previousTeam?.id === team?.id ? nameCue : '';
  }

  /** A remark about a name cue that can be used, but shouldn't. */
  public nameCueWarning(nameCue: string): string {
    const color = NameCueTools.colorIn(nameCue, this.data.colors.map(color => color.name));
    return color ? `WFTDA advises against colors in name cues (${color})` : '';
  }

  public pronunciation(team: Team | undefined, nameCue: string): string | undefined {
    return team?.nameCues?.find(cue => NameCueTools.isSame(cue.name, nameCue))?.pronunciation;
  }

  withIsLive(isLive: boolean): GameState {
    return new GameState({
      ...this.data,
      isLive: isLive,
      dirty: true,
    });
  }

  withIsFinished(isFinished: boolean): GameState {
    return new GameState({
      ...this.data,
      isFinished: isFinished,
      dirty: true,
    });
  }

  withLiveStreamUrl(liveStreamUrl?: string): GameState {
    return new GameState({
      ...this.data,
      liveStreamUrl: liveStreamUrl || '',
      dirty: true,
    }).validate();
  }

  public withAllTenants(tenants: Tenant[], defaultTenantId: number | null): GameState {
    const hasDefaultTenant = defaultTenantId !== null && defaultTenantId !== undefined;
    const shouldApplyDefaultTenant = !this.data.game
      && hasDefaultTenant
      && this.data.selectedTenantIds.length === 0;
    return new GameState({
      ...this.data,
      allTenants: tenants,
      defaultTenantId: defaultTenantId,
      selectedTenantIds: shouldApplyDefaultTenant ? [defaultTenantId!] : this.data.selectedTenantIds,
    });
  }

  public withTenantToggle(tenantId: number, checked: boolean): GameState {
    let selectedTenantIds = [...this.data.selectedTenantIds];
    if (checked && !selectedTenantIds.includes(tenantId)) {
      selectedTenantIds.push(tenantId);
    } else if (!checked) {
      selectedTenantIds = selectedTenantIds.filter(id => id !== tenantId);
    }
    return new GameState({
      ...this.data,
      selectedTenantIds: selectedTenantIds,
    });
  }

  public isTenantSelected(tenantId: number): boolean {
    return this.data.selectedTenantIds.includes(tenantId);
  }

  public get selectedTenantObjects(): Tenant[] {
    return this.data.allTenants.filter(t => this.data.selectedTenantIds.includes(t.id));
  }

  private validate(): GameState {
    let locationError = '';
    if (this.data.location && this.data.location.length > 128) {
      locationError = 'Location must be 128 characters or less';
    }

    let liveStreamUrlError = '';
    if (this.data.liveStreamUrl) {
      if (this.data.liveStreamUrl.length > 255) {
        liveStreamUrlError = 'Live Stream URL must be 255 characters or less';
      } else if (!this.data.liveStreamUrl.startsWith('https://')) {
        liveStreamUrlError = 'Live Stream URL must start with https://';
      } else if (!this.data.liveStreamUrl.includes('.')) {
        liveStreamUrlError = 'Live Stream URL must contain a domain';
      } else if (this.data.liveStreamUrl.includes(' ')) {
        liveStreamUrlError = 'Live Stream URL must not contain spaces';
      }
    }

    const nameCueErrors = [NameCueTools.error(this.data.nameCue1), NameCueTools.error(this.data.nameCue2)];
    if (NameCueTools.isSame(this.data.nameCue1, this.data.nameCue2)) {
      nameCueErrors[1] = 'Both teams have the same name cue';
    }

    return new GameState({
      ...this.data,
      nameCueErrors: nameCueErrors,
      locationError: locationError,
      liveStreamUrlError: liveStreamUrlError,
      valid: !locationError && !liveStreamUrlError && !nameCueErrors.some(error => error),
    });
  }
}
