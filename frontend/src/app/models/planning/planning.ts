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

/** How a charter is shown in lists and dropdowns: "<league>: <charter>", or just the charter when it has no league. */
export function charterLabel(charter: {teamName: string; leagueName?: string}): string {
  return charter.leagueName ? `${charter.leagueName}: ${charter.teamName}` : charter.teamName;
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
  status: ApplicationStatus;
  statusNote: string;
  /** In how many crew places the official is planned in this event. */
  crewCount: number;
}

export type ApplicationStatus = 'active' | 'withdrawn' | 'not-considered';

export const APPLICATION_STATUS_TEXT: Record<ApplicationStatus, string> = {
  active: 'Active',
  withdrawn: 'Withdrawn',
  'not-considered': 'Not considered'
};

export interface CrewAssignment {
  id: number;
  gameId: number;
  position: string;
  positionName: string;
  officialId?: number | null;
  officialName: string;
  pronouns: string;
  slot: number;
  /** Changes with every edit; an edit made on an older version is refused. */
  version: number;
  updatedBy: string;
  updatedAt: string;
}

export interface CrewChange {
  id: number;
  by: string;
  text: string;
  at: string;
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

export type ImportKind = 'officials' | 'rosters' | 'igrf';

/** One tab of the sheet that was recognised as importable. */
export interface ImportPreviewItem {
  tab: string;
  kind: ImportKind;
  summary: string;
  warnings: string[];
}

export interface ImportPreview {
  status: 'ok' | 'needs-review';
  message?: string;
  items?: ImportPreviewItem[];
  proposal?: {venue: string; startDate: string; endDate: string};
  warnings?: string[];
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
  applicationsKept?: string[];
  conflicts?: ImportConflict[];
  chartersCreated?: number;
  skatersAdded?: number;
  skatersSkipped?: string[];
  gameCreated?: boolean;
  rosterSkaters?: number;
  rosterTeams?: number;
  rosterKept?: boolean;
}
