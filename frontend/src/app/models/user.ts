export interface User {
  id: number,
  username: string;
  displayName: string;
  pronouns: string;
  administrator: boolean;
  active?: boolean; // false when the account is disabled; only in the user administration
  keycloakUpdated?: boolean; // after a disable/enable/delete: whether the Keycloak account was changed too
  skater: boolean;
  contactSafe: boolean;
  trainer: boolean;
  bench: boolean;
  tenantIds?: number[];
  currentTenantId?: number | null;
  derbyNumbers?: Record<number, string>; // By tenant id; only for the current user
}
