import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { League } from '../models/league';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environment';
import { Action } from '../models/action';
import { Url } from '../models/url';

@Injectable({
  providedIn: 'root',
})
export class LeagueService {
  private http = inject(HttpClient);

  private leagues = Url.create(environment.backendUrl + '/stats/leagues');

  public getLeagues(): Observable<League[]> {
    return this.http.get<League[]>(this.leagues.path);
  }

  public getLeague(id: number): Observable<League> {
    return this.http.get<League>(`${this.leagues.path}?id=${id}`);
  }

  public createLeague(league: Partial<League>): Observable<League> {
    return this.http.post<League>(this.leagues.path, league);
  }

  public updateLeague(id: number, league: Partial<League>): Observable<League> {
    return this.http.put<League>(`${this.leagues.path}?id=${id}`, league);
  }

  public deleteLeague(id: number): Observable<void> {
    return this.http.delete<void>(`${this.leagues.path}?id=${id}`);
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.leagues.actions.path + query);
  }
}
