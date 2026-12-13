import { Injectable, inject } from '@angular/core';
import { environment } from '../../environment';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { TeamLine } from '../models/team-line';
import { Action } from '../models/action';
import { Url } from '../models/url';

@Injectable({
  providedIn: 'root',
})
export class TeamLineService {
  private http = inject(HttpClient);

  private teamLines = Url.create(environment.backendUrl + '/stats/team-lines');

  public getTeamLines(): Observable<TeamLine[]> {
    return this.http.get<TeamLine[]>(this.teamLines.path);
  }

  public getTeamLine(id: number): Observable<TeamLine> {
    return this.http.get<TeamLine>(`${this.teamLines.path}?id=${id}`);
  }

  public getTeamLinesByTeamId(teamId: number): Observable<TeamLine[]> {
    return this.http.get<TeamLine[]>(`${this.teamLines.path}?teamId=${teamId}`);
  }

  public createTeamLine(teamLine: Partial<TeamLine>): Observable<TeamLine> {
    return this.http.post<TeamLine>(this.teamLines.path, teamLine);
  }

  public updateTeamLine(
    id: number,
    teamLine: Partial<TeamLine>,
  ): Observable<TeamLine> {
    return this.http.put<TeamLine>(`${this.teamLines.path}?id=${id}`, teamLine);
  }

  public deleteTeamLine(id: number): Observable<TeamLine> {
    return this.http.delete<TeamLine>(`${this.teamLines.path}?id=${id}`);
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.teamLines.actions.path + query);
  }
}
