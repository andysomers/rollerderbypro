import equal from "fast-deep-equal";

export class Objects {

  public static isEqual(current: unknown, next: unknown): boolean {
    return equal(current, next);
  }

  public static isNull(obj: unknown): boolean {
    return obj === null || obj === undefined;
  }

  public static isNotNull(obj: unknown): boolean {
    return !Objects.isNull(obj);
  }

  public static ifNull<T, D = T>(obj: T | null | undefined, defaultValue: D): T | D {
    return obj === null || obj === undefined ? defaultValue : obj;
  }

  public static toNumber(value: unknown): number | undefined {
    try {
      return Objects.isNull(value) || isNaN(Number(value)) ? undefined : Number(value);
    } catch {
      return undefined;
    }
  }

  public static shuffle<A>(numbers: A[]): A[] {
    const randoms: {sort: number, value: A}[] = [];
    for (let i = 0; i < numbers.length; i++) {
      const number = Objects.random();
      randoms.push({sort: number, value: numbers[i]});
    }
    return randoms.sort((a, b) => a.sort - b.sort).map(random => random.value);
  }

  public static random(): number {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] / 2 ** 32;
  }

  static isEmpty(search: string | undefined): boolean {
    return Objects.isNull(search) || search!.trim().length === 0;
  }

  /**
   * Strip the prefix that is between square brackets from the string (+ trailing space)
   * Example:
   * - "[1] Sort by name" => "Sort by name"
   */
  public static stripSortPrefix(value?: string): string {
    if (!value) {
      return '';
    }
    const index = value.indexOf("] ");
    if (value.startsWith("[") && index > -1) {
      return value.substring(index + 2);
    }
    return value;
  }
}
