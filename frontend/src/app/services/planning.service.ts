import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {environment} from '../../environment';
import {Action} from '../models/action';
import {
  Charter,
  ImportKind,
  ImportPreview,
  CharterSkater,
  CrewAssignment,
  CrewChange,
  CrewFeed,
  CrewTotal,
  EventCrew,
  EventCrewMember,
  EventRole,
  GameCrewLink,
  Proposal,
  ProposalOptions,
  ProposalResult,
  Official,
  OfficialApplication,
  PlannedGame,
  PlanningEvent,
  PlanningPosition,
  Roster,
  SheetImportResult
} from '../models/planning/planning';

@Injectable({
  providedIn: 'root'
})
export class PlanningService {
  private http = inject(HttpClient);
  private base = environment.backendUrl + '/planning';

  public getEvents(): Observable<PlanningEvent[]> {
    return this.http.get<PlanningEvent[]>(`${this.base}/events/`);
  }

  public getEvent(id: number): Observable<PlanningEvent> {
    return this.http.get<PlanningEvent>(`${this.base}/events/?id=${id}`);
  }

  public createEvent(event: Partial<PlanningEvent>): Observable<PlanningEvent> {
    return this.http.post<PlanningEvent>(`${this.base}/events/`, event);
  }

  public updateEvent(id: number, event: Partial<PlanningEvent>): Observable<PlanningEvent> {
    return this.http.put<PlanningEvent>(`${this.base}/events/?id=${id}`, event);
  }

  public deleteEvent(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/events/?id=${id}`);
  }

  public getEventActions(): Observable<Action[]> {
    return this.http.get<Action[]>(`${this.base}/events/actions/`);
  }

  public getGames(eventId: number): Observable<PlannedGame[]> {
    return this.http.get<PlannedGame[]>(`${this.base}/games/?eventId=${eventId}`);
  }

  public getGame(id: number): Observable<PlannedGame> {
    return this.http.get<PlannedGame>(`${this.base}/games/?id=${id}`);
  }

  public createGame(game: Partial<PlannedGame>): Observable<PlannedGame> {
    return this.http.post<PlannedGame>(`${this.base}/games/`, game);
  }

  public updateGame(id: number, game: Partial<PlannedGame>): Observable<PlannedGame> {
    return this.http.put<PlannedGame>(`${this.base}/games/?id=${id}`, game);
  }

  public deleteGame(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/games/?id=${id}`);
  }

  public getCharters(eventId: number): Observable<Charter[]> {
    return this.http.get<Charter[]>(`${this.base}/charters/?eventId=${eventId}`);
  }

  public getCharter(id: number): Observable<Charter> {
    return this.http.get<Charter>(`${this.base}/charters/?id=${id}`);
  }

  public createCharter(charter: Partial<Charter>): Observable<Charter> {
    return this.http.post<Charter>(`${this.base}/charters/`, charter);
  }

  public updateCharter(id: number, charter: Partial<Charter>): Observable<Charter> {
    return this.http.put<Charter>(`${this.base}/charters/?id=${id}`, charter);
  }

  public deleteCharter(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/charters/?id=${id}`);
  }

  public createCharterSkater(skater: Partial<CharterSkater>): Observable<CharterSkater> {
    return this.http.post<CharterSkater>(`${this.base}/charter-skaters/`, skater);
  }

  public updateCharterSkater(id: number, skater: Partial<CharterSkater>): Observable<CharterSkater> {
    return this.http.put<CharterSkater>(`${this.base}/charter-skaters/?id=${id}`, skater);
  }

  public deleteCharterSkater(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/charter-skaters/?id=${id}`);
  }

  public getRoster(gameId: number): Observable<Roster> {
    return this.http.get<Roster>(`${this.base}/rosters/?gameId=${gameId}`);
  }

  public saveRoster(gameId: number, roster: Partial<Roster>): Observable<Roster> {
    return this.http.put<Roster>(`${this.base}/rosters/?gameId=${gameId}`, roster);
  }

  public getPositions(): Observable<PlanningPosition[]> {
    return this.http.get<PlanningPosition[]>(`${this.base}/positions/`);
  }

  public getOfficials(eventId: number): Observable<Official[]> {
    return this.http.get<Official[]>(`${this.base}/officials/?eventId=${eventId}`);
  }

  public getOfficial(id: number): Observable<Official> {
    return this.http.get<Official>(`${this.base}/officials/?id=${id}`);
  }

  /** Adds someone to the event by hand (a derby name is all it takes); they have no application, so they show as "did not apply". */
  public createOfficial(eventId: number, derbyName: string): Observable<Official> {
    return this.http.post<Official>(`${this.base}/officials/`, {eventId, derbyName});
  }

  public updateOfficial(id: number, official: Partial<Official>): Observable<Official> {
    return this.http.put<Official>(`${this.base}/officials/?id=${id}`, official);
  }

  public deleteOfficial(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/officials/?id=${id}`);
  }

  public getApplications(eventId: number): Observable<OfficialApplication[]> {
    return this.http.get<OfficialApplication[]>(`${this.base}/applications/?eventId=${eventId}`);
  }

  public updateApplication(id: number, application: Partial<OfficialApplication>): Observable<OfficialApplication> {
    return this.http.put<OfficialApplication>(`${this.base}/applications/?id=${id}`, application);
  }

  public deleteApplication(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/applications/?id=${id}`);
  }

  public getCrew(gameId: number): Observable<CrewAssignment[]> {
    return this.http.get<CrewAssignment[]>(`${this.base}/crew/?gameId=${gameId}`);
  }

  public createCrew(assignment: Partial<CrewAssignment>): Observable<CrewAssignment> {
    return this.http.post<CrewAssignment>(`${this.base}/crew/`, assignment);
  }

  public updateCrew(id: number, assignment: Partial<CrewAssignment> & {version: number}): Observable<CrewAssignment> {
    return this.http.put<CrewAssignment>(`${this.base}/crew/?id=${id}`, assignment);
  }

  public deleteCrew(id: number, version?: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/crew/?id=${id}${version === undefined ? '' : `&version=${version}`}`);
  }

  public getCrewChanges(gameId: number, after?: number): Observable<CrewChange[]> {
    return this.http.get<CrewChange[]>(`${this.base}/crew/changes/?gameId=${gameId}${after === undefined ? '' : `&after=${after}`}`);
  }

  /** Every crew place of the event's games. */
  public getEventCrew(eventId: number): Observable<CrewAssignment[]> {
    return this.http.get<CrewAssignment[]>(`${this.base}/crew/?eventId=${eventId}`);
  }

  /** The latest changes of the event (no `after`), or the ones after a cursor; the cursor to send next comes with them. */
  public getEventChanges(eventId: number, after?: number): Observable<CrewFeed> {
    return this.http.get<CrewFeed>(`${this.base}/changes/?eventId=${eventId}${after === undefined ? '' : `&after=${after}`}`);
  }

  public revertChange(changeId: number): Observable<CrewChange> {
    return this.http.post<CrewChange>(`${this.base}/crew/revert/`, {changeId});
  }

  public getCrewTotals(eventId: number): Observable<CrewTotal[]> {
    return this.http.get<CrewTotal[]>(`${this.base}/crew/totals/?eventId=${eventId}`);
  }

  public getEventCrews(eventId: number): Observable<EventCrew[]> {
    return this.http.get<EventCrew[]>(`${this.base}/event-crews/?eventId=${eventId}`);
  }

  public createEventCrew(eventId: number, name: string): Observable<EventCrew> {
    return this.http.post<EventCrew>(`${this.base}/event-crews/`, {eventId, name});
  }

  public updateEventCrew(id: number, body: Partial<EventCrew>): Observable<EventCrew> {
    return this.http.put<EventCrew>(`${this.base}/event-crews/?id=${id}`, body);
  }

  public deleteEventCrew(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/event-crews/?id=${id}`);
  }

  public createCrewMember(member: Partial<EventCrewMember>): Observable<EventCrewMember> {
    return this.http.post<EventCrewMember>(`${this.base}/event-crew-members/`, member);
  }

  public updateCrewMember(id: number, member: Partial<EventCrewMember>): Observable<EventCrewMember> {
    return this.http.put<EventCrewMember>(`${this.base}/event-crew-members/?id=${id}`, member);
  }

  public deleteCrewMember(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/event-crew-members/?id=${id}`);
  }

  public getEventRoles(eventId: number): Observable<EventRole[]> {
    return this.http.get<EventRole[]>(`${this.base}/event-roles/?eventId=${eventId}`);
  }

  public createEventRole(eventId: number, role: string, officialId: number): Observable<EventRole> {
    return this.http.post<EventRole>(`${this.base}/event-roles/`, {eventId, role, officialId});
  }

  public deleteEventRole(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/event-roles/?id=${id}`);
  }

  public getGameCrews(eventId: number): Observable<GameCrewLink[]> {
    return this.http.get<GameCrewLink[]>(`${this.base}/game-crews/?eventId=${eventId}`);
  }

  public setGameCrew(gameId: number, crewId: number | null): Observable<GameCrewLink> {
    return this.http.put<GameCrewLink>(`${this.base}/game-crews/?gameId=${gameId}`, {crewId});
  }

  public getCrewProposal(eventId: number, options: ProposalOptions = {}): Observable<Proposal> {
    const flags = `${options.replace ? '&replace=1' : ''}${options.assignCrews ? '&assignCrews=1' : ''}`;
    const crews = options.crews
      ? `&crews=${options.crews}${options.share ? '&share=1' : ''}&extra=${options.extra ?? 0}&heads=${encodeURIComponent(JSON.stringify(options.heads ?? {}))}`
      : '';
    return this.http.get<Proposal>(`${this.base}/crew-proposal/?eventId=${eventId}${flags}${crews}`);
  }

  public acceptCrewProposal(eventId: number, gameIds: number[], options: ProposalOptions = {}): Observable<ProposalResult> {
    return this.http.post<ProposalResult>(`${this.base}/crew-proposal/accept/`, {eventId, gameIds, ...options});
  }

  public previewImport(body: {eventId?: number; sheetUrl: string}): Observable<ImportPreview> {
    return this.http.post<ImportPreview>(`${this.base}/import/preview/`, body);
  }

  public importSheet(
    kind: ImportKind,
    body: {eventId: number; sheetUrl: string; tab?: string; applyFor?: number[]; timeZone?: string}
  ): Observable<SheetImportResult> {
    return this.http.post<SheetImportResult>(`${this.base}/import/${kind}/`, body);
  }
}
