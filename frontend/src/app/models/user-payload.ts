export interface UserPayload {
  displayName: string;
  pronouns: string;
  currentTenantId?: number | null;
  derbyNumbers?: Record<number, string>;
}
