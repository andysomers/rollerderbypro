import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {catchError, Observable, of} from "rxjs";
import {environment} from "../../environment";
import {StatsBook, StatsBookJam} from "../models/statsbook";
import {Url} from "../models/url";

@Injectable({
  providedIn: 'root'
})
export class StatsBookService {

  private statsBooks = Url.create(environment.backendUrl + '/stats/statsbooks');

  constructor(private http: HttpClient) {
  }

  public oneByGameId(gameId: number): Observable<StatsBook | undefined> {
    return this.getIfExists<StatsBook>(this.path(gameId));
  }

  /** The jams in the StatsBook, or undefined when the game has no StatsBook. */
  public jamsByGameId(gameId: number): Observable<StatsBookJam[] | undefined> {
    return this.getIfExists<StatsBookJam[]>(`${this.statsBooks.path}jams/?gameId=${gameId}`);
  }

  /**
   * @param homeTeam which team of the game (1 or 2) is the StatsBook's home team; by default the API finds out
   */
  public upload(gameId: number, file: File, homeTeam?: number): Observable<StatsBook> {
    const data = new FormData();
    data.append('file', file);
    if (homeTeam) {
      data.append('homeTeam', '' + homeTeam);
    }
    return this.http.post<StatsBook>(this.path(gameId), data);
  }

  public delete(gameId: number): Observable<void> {
    return this.http.delete<void>(this.path(gameId));
  }

  private getIfExists<T>(path: string): Observable<T | undefined> {
    return this.http.get<T>(path)
      .pipe(
        catchError(err => {
          if (err.status === 404) {
            return of(undefined);
          }
          throw err;
        })
      );
  }

  private path(gameId: number): string {
    return `${this.statsBooks.path}?gameId=${gameId}`;
  }
}
