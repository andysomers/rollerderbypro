export interface TestDto {
  id: number;
  displayName: string;
  description: string;
  category?: string;
  difficulty?: number;
  type: string;
  isStudySession: boolean;
  deadline: string;
  isPublic: boolean;
  tenantIds: number[];
}
