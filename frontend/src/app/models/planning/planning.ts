export interface PlanningEvent {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  venue: string;
  notes: string;
  sheetUrl: string;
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

export interface Official {
  id: number;
  derbyName: string;
  pronouns: string;
  leagueName: string;
  cvUrl: string;
  notes: string;
}

export interface OfficialApplication {
  id: number;
  eventId: number;
  officialId: number;
  appliesSo: boolean;
  appliesNso: boolean;
  positions: string[];
  remarks: string;
  email: string;
}

export interface CrewAssignment {
  id: number;
  gameId: number;
  position: string;
  positionName: string;
  officialId?: number | null;
  officialName: string;
  pronouns: string;
}

export interface PlanningPosition {
  code: string;
  name: string;
  kind: 'so' | 'nso';
}

export interface ImportConflict {
  applicationId: number;
  official: string;
  current: Partial<OfficialApplication>;
  incoming: Partial<OfficialApplication>;
}

export interface SheetImportResult {
  status: 'ok' | 'needs-review';
  message?: string;
  tab?: string;
  warnings?: string[];
  officialsCreated?: number;
  officialsUpdated?: number;
  applicationsCreated?: number;
  applicationsUpdated?: number;
  cvTextOnly?: string[];
  conflicts?: ImportConflict[];
  chartersCreated?: number;
  skatersAdded?: number;
  skatersSkipped?: string[];
}
