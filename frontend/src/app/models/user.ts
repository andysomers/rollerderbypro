export interface User {
  id: number,
  username: string;
  displayName: string;
  pronouns: string;
  administrator: boolean;
  skater: boolean;
  contactSafe: boolean;
  trainer: boolean;
  bench: boolean;
  tenantIds?: number[];
  currentTenantId?: number | null;
  derbyNumbers?: Record<number, string>; // By tenant id; only for the current user
}
