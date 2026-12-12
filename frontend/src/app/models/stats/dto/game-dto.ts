export interface GameDto {
  id: number;
  startDate?: string;
  location: string;
  teamId1: number;
  teamColor1: string;
  teamColorName1?: string;
  teamColorHex1?: string;
  nameCue1?: string;
  teamId2: number;
  teamColor2: string;
  teamColorName2?: string;
  teamColorHex2?: string;
  nameCue2?: string;
  isLive: boolean;
  isFinished: boolean;
  liveStreamUrl: string;
  score1?: number;
  score2?: number;
  tenantIds: number[];
}
