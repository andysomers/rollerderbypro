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
  eventId: number;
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
  /** 1 for the first choice and 2 for the second choice, per position code. */
  positionLevels?: Record<string, number>;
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
  choice?: CrewChoice;
  warnings?: string[];
}

/** How a planned position matches the official's application; null/undefined when there is no application. */
export type CrewChoice = 'first' | 'second' | 'applied' | 'not-applied' | null;

export interface CrewChange {
  id: number;
  gameId?: number | null;
  eventId?: number;
  by: string;
  text: string;
  at: string;
  action?: string;
  before?: CrewSnapshot | null;
  after?: CrewSnapshot | null;
  revertsId?: number | null;
  /** False for lines about crews and roles, lines that were undone already and old lines. */
  revertible?: boolean;
  reverted?: boolean;
}

/** A crew place as the history keeps it. */
export interface CrewSnapshot {
  officialId?: number | null;
  officialName: string;
  pronouns: string;
  position: string;
  slot: number;
}

export interface CrewFeed {
  changes: CrewChange[];
  cursor: number;
}

export interface PlanningPosition {
  code: string;
  name: string;
  kind: 'so' | 'nso';
  /** How many people fill this position in one game. */
  slots: number;
}

export interface CrewTotal {
  officialId?: number | null;
  name: string;
  pronouns: string;
  gamesWorked: number;
  distinctPositions: number;
  positions: string[];
  gamesPerDay: Record<string, number>;
  applied: {position: string; choice: CrewChoice}[];
  status?: ApplicationStatus | null;
  kinds: ('so' | 'nso')[];
}

export interface EventCrewMember {
  id: number;
  crewId: number;
  officialId: number;
  officialName: string;
  pronouns: string;
  position: string;
  positionName: string;
  isHead: boolean;
  pinSlot?: number | null;
  choice?: CrewChoice;
}

export interface EventCrew {
  id: number;
  eventId: number;
  name: string;
  sortOrder: number;
  members: EventCrewMember[];
  gameIds: number[];
}

export type EventRoleCode = 'THREF' | 'THNSO' | 'STATS';

export const EVENT_ROLES: {code: EventRoleCode; name: string}[] = [
  {code: 'THREF', name: 'Tournament head referee'},
  {code: 'THNSO', name: 'Tournament head NSO'},
  {code: 'STATS', name: 'Stats'}
];

export interface EventRole {
  id: number;
  eventId: number;
  role: EventRoleCode;
  roleName: string;
  slot: number;
  officialId: number;
  officialName: string;
  pronouns: string;
}

export interface GameCrewLink {
  gameId: number;
  crewId: number | null;
  pins: {position: string; slot: number; officialId: number | null}[];
}

export interface ProposalPlace {
  position: string;
  slot: number;
  officialId: number;
  officialName: string;
  pronouns: string;
  choice: CrewChoice;
  source: 'pin' | 'rotation';
  action: 'add' | 'replace';
  current: {id: number; version: number; officialName?: string} | null;
}

export interface ProposalGame {
  gameId: number;
  crewId: number;
  crewName: string;
  crewSuggested: boolean;
  places: ProposalPlace[];
}

export interface ProposalOptions {
  replace?: boolean;
  assignCrews?: boolean;
}

export interface ProposalResult {
  applied: number;
  skipped: {gameId: number; position: string | null; slot: number | null; reason: string}[];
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
