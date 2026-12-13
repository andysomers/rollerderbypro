import { Injectable, inject } from '@angular/core';
import { environment } from '../../environment';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Team } from '../models/team';
import { Action } from '../models/action';
import { Url } from '../models/url';

@Injectable({
  providedIn: 'root',
})
export class TeamService {
  private http = inject(HttpClient);

  private teams = Url.create(environment.backendUrl + '/stats/teams');

  public getTeams(): Observable<Team[]> {
    return this.http.get<Team[]>(this.teams.path);
  }

  public getTeamsByLeagueId(leagueId: number): Observable<Team[]> {
    return this.http.get<Team[]>(`${this.teams.path}?leagueId=${leagueId}`);
  }

  public getTeam(id: number): Observable<Team> {
    return this.http.get<Team>(`${this.teams.path}?id=${id}`);
  }

  public createTeam(team: Partial<Team>): Observable<Team> {
    return this.http.post<Team>(this.teams.path, team);
  }

  public updateTeam(id: number, team: Partial<Team>): Observable<Team> {
    return this.http.put<Team>(`${this.teams.path}?id=${id}`, team);
  }

  public deleteTeam(id: number): Observable<Team> {
    return this.http.delete<Team>(`${this.teams.path}?id=${id}`);
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.teams.actions.path + query);
  }
}
