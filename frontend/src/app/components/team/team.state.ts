import {League} from "../../models/league";
import {Team} from "../../models/team";
import {Action} from "../../models/action";
import {NameCue} from "../../models/name-cue";
import {NameCueTools} from "../../tools/name-cue.tools";

export interface TeamData {
  leagueId?: number;
  league?: League;
  teamId?: number;
  team?: Team;
  actions: Action[];
  displayName: string;
  displayNameError: string;
  nameCues: NameCue[];
  nameCueErrors: string[];
  dirty: boolean;
  valid: boolean;
  loading: boolean;
}

export class TeamState {
  readonly data: TeamData;

  constructor(data: TeamData) {
    this.data = data;
  }

  public static create(): TeamState {
    return new TeamState({
      leagueId: undefined,
      league: undefined,
      teamId: undefined,
      team: undefined,
      actions: [],
      displayName: '',
      displayNameError: '',
      nameCues: [],
      nameCueErrors: [],
      dirty: false,
      valid: true,
      loading: true,
    });
  }

  public get canDelete(): boolean {
    return this.data.actions.includes(Action.DELETE);
  }

  public get canEdit(): boolean {
    return this.data.actions.includes(Action.EDIT);
  }

  public get canSave(): boolean {
    return this.data.dirty && this.data.valid;
  }

  public refresh(league: League | undefined, team: Team | undefined, actions: Action[]): TeamState {
    return new TeamState({
      ...this.data,
      league: league,
      team: team,
      actions: actions,
      displayName: team?.displayName || '',
      nameCues: team?.nameCues || [],
      displayNameError: '',
      dirty: false,
      loading: false,
    }).validate();
  }

  public withLoading(loading: boolean): TeamState {
    return new TeamState({
      ...this.data,
      loading: loading,
    });
  }

  public withQueryIds(leagueId: number | undefined, teamId: number | undefined): TeamState {
    return new TeamState({
      ...this.data,
      leagueId: leagueId,
      teamId: teamId,
    });
  }

  public withDisplayName(displayName: string): TeamState {
    return new TeamState({
      ...this.data,
      displayName: displayName,
      dirty: true,
    }).validate();
  }

  public withNameCue(index: number, change: Partial<NameCue>): TeamState {
    return this.withNameCues(this.data.nameCues.map((cue, i) => i === index ? {...cue, ...change} : cue));
  }

  public withAddedNameCue(): TeamState {
    return this.withNameCues([...this.data.nameCues, {name: '', pronunciation: ''}]);
  }

  public withoutNameCue(index: number): TeamState {
    return this.withNameCues(this.data.nameCues.filter((cue, i) => i !== index));
  }

  private withNameCues(nameCues: NameCue[]): TeamState {
    return new TeamState({
      ...this.data,
      nameCues: nameCues,
      dirty: true,
    }).validate();
  }

  /** The name cues to save: rows that were left empty don't count. */
  public get filledNameCues(): NameCue[] {
    return this.data.nameCues
      .map(cue => ({name: cue.name.trim(), pronunciation: (cue.pronunciation ?? '').trim()}))
      .filter(cue => cue.name || cue.pronunciation);
  }

  private nameCueError(cue: NameCue, index: number): string {
    if (!cue.name.trim()) {
      return cue.pronunciation?.trim() ? 'Name cue is required' : '';
    }
    if (this.data.nameCues.some((other, i) => i < index && NameCueTools.isSame(other.name, cue.name))) {
      return 'This name cue is already in the list';
    }
    return NameCueTools.error(cue.name);
  }

  private validate(): TeamState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Team name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Team name must be at least 3 characters';
    }

    const nameCueErrors = this.data.nameCues.map((cue, index) => this.nameCueError(cue, index));

    return new TeamState({
      ...this.data,
      displayNameError: displayNameError,
      nameCueErrors: nameCueErrors,
      valid: !displayNameError && !nameCueErrors.some(error => error),
    });
  }
}
