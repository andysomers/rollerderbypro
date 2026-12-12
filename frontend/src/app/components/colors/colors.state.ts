import {Color} from "../../models/color";
import {SearchTools} from "../../tools/search.tools";

export interface ColorsData {
  colors: Color[];
  filteredColors: Color[];
  search?: string;
  loading: boolean;
}

export class ColorsState {
  readonly data: ColorsData;

  constructor(data: ColorsData) {
    this.data = data;
  }

  public static create(): ColorsState {
    return new ColorsState({
      colors: [],
      filteredColors: [],
      loading: true,
    });
  }

  public refresh(colors: Color[]): ColorsState {
    return new ColorsState({
      ...this.data,
      colors: [...colors].sort((a, b) => a.name.localeCompare(b.name)),
      loading: false,
    }).filterColors();
  }

  public withLoading(loading: boolean): ColorsState {
    return new ColorsState({
      ...this.data,
      loading: loading,
    });
  }

  public withSearch(value: string | undefined): ColorsState {
    return new ColorsState({
      ...this.data,
      search: value,
    }).filterColors();
  }

  private filterColors(): ColorsState {
    return new ColorsState({
      ...this.data,
      filteredColors: SearchTools.filter(this.data.colors, color => color.name, this.data.search),
    });
  }
}
