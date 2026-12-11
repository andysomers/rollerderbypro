import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {catchError, forkJoin, map, Observable, of, tap} from "rxjs";
import {environment} from "../../environment";
import {Color} from "../models/color";
import {Url} from "../models/url";
import {ColorTools} from "../tools/color.tools";

@Injectable({
  providedIn: 'root'
})
export class ColorService {

  private colors = Url.create(environment.backendUrl + '/stats/colors');

  constructor(private http: HttpClient) {
  }

  /**
   * Loads the colors users added. Without them the built-in colors still work, so this never fails.
   */
  public load(): Observable<Color[]> {
    return this.http.get<Color[]>(this.colors.path).pipe(
      tap(colors => ColorTools.setCustomColors(colors)),
      catchError(() => of([]))
    );
  }

  /**
   * Loads the colors along with something that is displayed in them, such as a game.
   */
  public loadWith<T>(source: Observable<T>): Observable<T> {
    return forkJoin([source, this.load()]).pipe(map(([value]) => value));
  }

  public create(color: Pick<Color, 'name' | 'hex'>): Observable<Color> {
    return this.http.post<Color>(this.colors.path, color).pipe(
      tap(created => ColorTools.addCustomColor(created))
    );
  }
}
