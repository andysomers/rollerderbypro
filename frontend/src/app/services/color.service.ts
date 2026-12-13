import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environment';
import { Color } from '../models/color';
import { Url } from '../models/url';

@Injectable({
  providedIn: 'root',
})
export class ColorService {
  private http = inject(HttpClient);

  private colors = Url.create(environment.backendUrl + '/stats/colors');

  public getColors(): Observable<Color[]> {
    return this.http.get<Color[]>(this.colors.path);
  }

  public create(color: Pick<Color, 'name' | 'hex'>): Observable<Color> {
    return this.http.post<Color>(this.colors.path, color);
  }

  public update(
    id: number,
    color: Pick<Color, 'name' | 'hex'>,
  ): Observable<Color> {
    return this.http.put<Color>(`${this.colors.path}?id=${id}`, color);
  }

  public delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.colors.path}?id=${id}`);
  }
}
