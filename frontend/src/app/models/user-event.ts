export interface UserEvent {
  id: number;
  userId: number | null;
  userName: string;
  actorName: string; // empty when the system did it
  action: 'created' | 'updated' | 'disabled' | 'enabled' | 'deleted' | 'keycloak-sync';
  details: Record<string, unknown>;
  createdAt: string;
}
