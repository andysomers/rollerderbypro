import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, map} from 'rxjs';
import {environment} from '../../environment';
import {SkillCategory} from '../models/courses/domain/skill-category';
import {SkillCategoryDto} from '../models/courses/dto/skill-category-dto';
import {Url} from '../models/url';

/** The course categories, which all leagues share. */
@Injectable({
  providedIn: 'root'
})
export class SkillCategoryService {
  private http = inject(HttpClient);

  private categories = Url.create(environment.backendUrl + '/courses/skill-category');

  public getCategories(): Observable<SkillCategory[]> {
    return this.http.get<SkillCategoryDto[]>(this.categories.path).pipe(map(dtos => dtos.map(SkillCategoryService.fromDto)));
  }

  public create(name: string): Observable<SkillCategory> {
    return this.http.post<SkillCategoryDto>(this.categories.path, {name}).pipe(map(SkillCategoryService.fromDto));
  }

  public update(id: number, name: string): Observable<SkillCategory> {
    return this.http.put<SkillCategoryDto>(`${this.categories.path}?id=${id}`, {name}).pipe(map(SkillCategoryService.fromDto));
  }

  public delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.categories.path}?id=${id}`);
  }

  private static fromDto(dto: SkillCategoryDto): SkillCategory {
    return new SkillCategory(dto.code, dto.name, dto.id);
  }
}
