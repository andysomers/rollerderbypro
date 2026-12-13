import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environment';
import { Skater } from '../models/skater';
import { Observable } from 'rxjs';
import { Url } from '../models/url';
import { Action } from '../models/action';

@Injectable({
  providedIn: 'root',
})
export class SkaterService {
  private http = inject(HttpClient);

  private skaters = Url.create(environment.backendUrl + '/stats/skaters');

  public getSkaters(): Observable<Skater[]> {
    return this.http.get<Skater[]>(this.skaters.path);
  }

  public getSkatersByTeamId(teamId: number): Observable<Skater[]> {
    return this.http.get<Skater[]>(`${this.skaters.path}?teamId=${teamId}`);
  }

  public getSkater(id: number): Observable<Skater> {
    return this.http.get<Skater>(`${this.skaters.path}?id=${id}`);
  }

  public createSkater(skater: Partial<Skater>): Observable<Skater> {
    return this.http.post<Skater>(this.skaters.path, skater);
  }

  public updateSkater(id: number, skater: Skater): Observable<Skater> {
    return this.http.put<Skater>(`${this.skaters.path}?id=${id}`, skater);
  }

  public deleteSkater(id: number): Observable<Skater> {
    return this.http.delete<Skater>(`${this.skaters.path}?id=${id}`);
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.skaters.actions.path + query);
  }
}
