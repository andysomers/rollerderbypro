export interface UserSession {
  userId: number;
  displayName: string;
  pronouns?: string;
  administrator: boolean;
  skater: boolean;
  contactSafe: boolean;
  trainer: boolean;
  bench: boolean;
  scopes: string[];
  tenantIds: number[];
  currentTenantId: number | null;
  derbyNumbers: Record<number, string>; // By tenant id
}

// Response from GET /api/auth/session/
export interface SessionResponse {
  userId: number;
  username: string;
  displayName: string;
  pronouns: string;
  administrator: boolean;
  skater: boolean;
  trainer: boolean;
  bench: boolean;
  contactSafe: boolean;
  scopes: string[];
  tenantIds: number[];
  currentTenantId: number | null;
  derbyNumbers: Record<number, string>; // By tenant id
}
