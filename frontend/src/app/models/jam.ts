export interface Jam {
  id?: number;
  gameId: number;
  period: number;
  jamNumber: number;

  lead?: number;
  team1JammerId?: number;
  team1PivotId?: number;
  team1Blocker1Id?: number;
  team1Blocker2Id?: number;
  team1Blocker3Id?: number;
  team1LineId?: number;
  team1StarPass?: boolean;
  team1Score?: number;
  team2JammerId?: number;
  team2PivotId?: number;
  team2Blocker1Id?: number;
  team2Blocker2Id?: number;
  team2Blocker3Id?: number;
  team2LineId?: number;
  team2StarPass?: boolean;
  team2Score?: number;
  extraData?: string;
  // Write-only: add to the stored score on the server (atomic, never below 0) instead of replacing it.
  // Write-only, with extraData: only these skaters' penalties and laps are taken from extraData, the rest stays as stored.
  extraDataSkaterIds?: number[];
  team1ScoreDelta?: number;
  team2ScoreDelta?: number;

  createdOn?: Date;
  updatedOn?: Date;
}
