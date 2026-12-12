import {NameCue} from "./name-cue";

export interface Team {
  id: number;
  leagueId: number;
  displayName: string;
  nameCues?: NameCue[] | null;
}
