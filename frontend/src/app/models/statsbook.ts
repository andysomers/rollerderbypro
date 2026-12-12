/** Summary of the official StatsBook uploaded for a game. Teams 1 and 2 are those of the game. */
export interface StatsBook {
  id: number;
  gameId: number;
  fileName: string;
  uploadedOn: string;
  jamCount: number;
  score1: number;
  score2: number;
  penalties1: number;
  penalties2: number;
  warnings: string[];
}

/** The teams in a StatsBook, when the API can't tell which is which in the game. */
export interface StatsBookTeams {
  homeTeam: string;
  awayTeam: string;
}

/** A skater in a jam of a StatsBook, with the codes of the penalties they got in that jam. */
export interface StatsBookSkater {
  derbyNumber: string;
  derbyName: string;
  penalties: string[];
}

export interface StatsBookBlocker extends StatsBookSkater {
  isPivot: boolean;
}

export interface StatsBookJamTeam {
  score: number;
  isStarPass: boolean;
  jammer: StatsBookSkater | null;
  blockers: StatsBookBlocker[]; // The pivot first
  otherPenalties: StatsBookSkater[]; // Skaters with a penalty in this jam who are not in the line-up
}

/** A jam in a StatsBook. Teams 1 and 2 are those of the game. */
export interface StatsBookJam {
  period: number;
  jamNumber: number;
  lead: number | null; // 1 or 2 for the team with lead, 0 for no lead
  team1: StatsBookJamTeam;
  team2: StatsBookJamTeam;
}
