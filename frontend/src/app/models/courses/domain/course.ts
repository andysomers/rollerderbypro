export interface Course {
  id: number;
  displayName: string;
  description: string;
  category: string;
  isContactSafe: boolean;
  isActive: boolean;
  tenantIds: number[];
}
