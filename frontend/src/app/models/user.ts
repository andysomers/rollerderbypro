export interface User {
  id: number,
  username: string;
  displayName: string;
  pronouns: string;
  administrator: boolean;
  active?: boolean; // false when the account is disabled; only in the user administration
  keycloak?: 'updated' | 'not-configured' | 'no-account'; // after a disable/enable/delete: what happened to the Keycloak account
  skater: boolean;
  contactSafe: boolean;
  trainer: boolean;
  bench: boolean;
  tenantIds?: number[];
  currentTenantId?: number | null;
  derbyNumbers?: Record<number, string>; // By tenant id; only for the current user
}
