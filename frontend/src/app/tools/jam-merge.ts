import {Jam} from "../models/jam";

/**
 * Shape returned by the jams endpoint when polled incrementally
 * (GET /stats/jams?gameId=..&updatedAfter=..).
 */
export interface JamDelta {
  jams: Jam[];
  allIds: number[];
}

export class JamMerge {

  /**
   * Merge an incremental delta into the currently held jam list:
   *  - upsert each changed jam by id,
   *  - drop any held jam whose id is no longer present in allIds (deleted server-side),
   *  - keep the result sorted by period then jamNumber.
   */
  public static merge(current: Jam[], delta: JamDelta): Jam[] {
    const liveIds = new Set(delta.allIds);
    const byId = new Map<number, Jam>();

    for (const jam of current) {
      if (jam.id !== undefined && liveIds.has(jam.id)) {
        byId.set(jam.id, jam);
      }
    }
    for (const jam of delta.jams) {
      if (jam.id !== undefined) {
        byId.set(jam.id, jam);
      }
    }

    return Array.from(byId.values())
      .sort((a, b) => (a.period - b.period) || (a.jamNumber - b.jamNumber));
  }

  /**
   * The most recent server updatedOn across the held jams, returned verbatim as
   * the original server-provided ISO string so it can be echoed back as the next
   * ?updatedAfter cursor without losing sub-millisecond precision. Undefined when
   * there are no jams with timestamps yet.
   */
  public static latestUpdatedOn(jams: Jam[]): string | undefined {
    let latest: string | undefined;
    let latestTime = -Infinity;

    for (const jam of jams) {
      // updatedOn is typed as Date but arrives as a raw ISO string over HTTP.
      const raw = jam.updatedOn as unknown as string | undefined;
      if (!raw) {
        continue;
      }
      const time = new Date(raw).getTime();
      if (!isNaN(time) && time >= latestTime) {
        latestTime = time;
        latest = raw;
      }
    }

    return latest;
  }
}
