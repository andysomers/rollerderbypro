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
