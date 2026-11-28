import {Url} from "../models/url";
import {HttpClient} from "@angular/common/http";
import {SessionService} from "./session.service";
import {map, Observable} from "rxjs";
import {Action} from "../models/action";
import {environment} from "../../environment";

export abstract class AbstractService<D, T> {

  protected readonly url: Url;
  protected readonly toDto: (e: Partial<D>) => Partial<T>;
  protected readonly fromDto: (e: T) => D;

  protected constructor(protected http: HttpClient,
                        protected sessionService: SessionService,
                        endpoint: string,
                        toDto: (e: Partial<D>) => Partial<T>,
                        fromDto: (e: T) => D) {
    this.url = Url.create(environment.backendUrl + endpoint)
    this.toDto = toDto;
    this.fromDto = fromDto;
  }

  public all(): Observable<D[]> {
    // Auth token is added by the interceptor
    return this.http.get<T[]>(this.url.path).pipe(map(es => es.map(this.fromDto)));
  }

  public oneById(id: number): Observable<D> {
    return this.http.get<T>(`${this.url.path}?id=${id}`).pipe(map(this.fromDto));
  }

  public create(object: Partial<D>): Observable<D> {
    const serialized = this.toDto(object);
    return this.http.post<T>(this.url.path, serialized).pipe(map(this.fromDto));
  }

  public update(id: number, object: Partial<D>): Observable<D> {
    const serialized = this.toDto(object);
    return this.http.put<T>(`${this.url.path}?id=${id}`, serialized).pipe(map(this.fromDto));
  }

  public delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url.path}?id=${id}`);
  }

  public getActions(id?: number): Observable<Action[]> {
    const query = id === undefined ? '' : `?id=${id}`;
    return this.http.get<Action[]>(this.url.actions.path + query);
  }

  protected mapDtos() {
    return map((dtos: T[]) => dtos.map(dto => this.fromDto(dto)));
  }

  protected mapDto() {
    return map((dto: T) => this.fromDto(dto));
  }
}
