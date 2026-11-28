import {League} from "../../models/league";
import {Team} from "../../models/team";
import {Action} from "../../models/action";

export interface TeamData {
  leagueId?: number;
  league?: League;
  teamId?: number;
  team?: Team;
  actions: Action[];
  displayName: string;
  displayNameError: string;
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

  private validate(): TeamState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Team name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Team name must be at least 3 characters';
    }

    return new TeamState({
      ...this.data,
      displayNameError: displayNameError,
      valid: !displayNameError,
    });
  }
}
