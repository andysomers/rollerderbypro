export class SearchTools {

  public static filter<A>(list: A[], textF: (item: A) => string, search?: string): A[] {
    search = search?.toLowerCase();
    return !search ? list : list.filter(item => !!item && textF(item).toLowerCase().includes(search!));
  }
}
