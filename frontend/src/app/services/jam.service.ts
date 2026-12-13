import { Injectable, inject } from '@angular/core';
import { environment } from '../../environment';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Jam } from '../models/jam';
import { Action } from '../models/action';
import { Url } from '../models/url';
import { JamDelta } from '../tools/jam-merge';

@Injectable({
  providedIn: 'root',
})
export class JamService {
  private http = inject(HttpClient);

  private jams = Url.create(environment.backendUrl + '/stats/jams');

  public getJamByGameId(gameId: number): Observable<Jam[]> {
    return this.http.get<Jam[]>(`${this.jams.path}?gameId=${gameId}`);
  }

  /**
   * Incremental fetch: returns only jams changed since updatedAfter, plus the
   * full set of current jam ids so the caller can prune deletions.
   */
  public getJamDelta(
    gameId: number,
    updatedAfter: string,
  ): Observable<JamDelta> {
    return this.http.get<JamDelta>(
      `${this.jams.path}?gameId=${gameId}&updatedAfter=${encodeURIComponent(updatedAfter)}`,
    );
  }

  public createOrUpdateJam(jam: Partial<Jam>): Observable<Jam> {
    return this.http.post<Jam>(this.jams.path, jam);
  }

  public deleteJam(
    gameId: number,
    period: number,
    jamNumber: number,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.jams.path}?gameId=${gameId}&period=${period}&jamNumber=${jamNumber}`,
    );
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.jams.actions.path + query);
  }
}
