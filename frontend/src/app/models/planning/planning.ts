export interface PlanningEvent {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  venue: string;
  notes: string;
  contactRetentionWeeks: number;
}

export interface CharterSkater {
  id: number;
  charterId: number;
  derbyName: string;
  derbyNumber: string;
  pronouns: string;
  isCaptain: boolean;
  skaterId?: number | null;
}

export interface Charter {
  id: number;
  eventId: number;
  teamName: string;
  leagueName: string;
  teamId?: number | null;
  skaters: CharterSkater[];
}

export interface PlannedGame {
  id: number;
  eventId: number;
  sequence: number;
  startTime: string;
  venue: string;
  homeCharterId?: number | null;
  awayCharterId?: number | null;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamId?: number | null;
  awayTeamId?: number | null;
}

/** The charter skaters playing for each side of one game. */
export interface Roster {
  home: number[];
  away: number[];
}

export const MAX_CHARTER_SKATERS = 20;
