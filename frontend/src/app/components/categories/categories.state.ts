import {SkillCategory} from "../../models/courses/domain/skill-category";
import {SearchTools} from "../../tools/search.tools";

export interface CategoriesData {
  categories: SkillCategory[];
  filteredCategories: SkillCategory[];
  search?: string;
  loading: boolean;
}

export class CategoriesState {
  readonly data: CategoriesData;

  constructor(data: CategoriesData) {
    this.data = data;
  }

  public static create(): CategoriesState {
    return new CategoriesState({
      categories: [],
      filteredCategories: [],
      loading: true,
    });
  }

  public refresh(categories: SkillCategory[]): CategoriesState {
    return new CategoriesState({
      ...this.data,
      categories: categories,
      loading: false,
    }).filterCategories();
  }

  public withLoading(loading: boolean): CategoriesState {
    return new CategoriesState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined): CategoriesState {
    return new CategoriesState({
      ...this.data,
      search: value,
    }).filterCategories();
  }

  private filterCategories(): CategoriesState {
    return new CategoriesState({
      ...this.data,
      filteredCategories: SearchTools.filter(this.data.categories, category => category.displayName, this.data.search),
    });
  }
}
