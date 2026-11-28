import {Objects} from "../tools/objects";

export abstract class AbstractStorageService {

  private prefix = 'rollerderbypro';

  public set<A>(key: string, value: A | undefined): void {
    const fullKey = this.prefix + '.' + key;
    if (Objects.isNull(value)) {
      console.debug("Removing key from localStorage (null): " + fullKey);
      localStorage.removeItem(fullKey);
      return;
    }
    console.debug("Setting key in localStorage: " + fullKey);
    localStorage.setItem(fullKey, JSON.stringify(value));
  }

  public get<A>(key: string): A | undefined {
    const item = localStorage.getItem(this.prefix + '.' + key);
    return !item ? undefined : JSON.parse(item);
  }

  public remove(key: string): void {
    const fullKey = this.prefix + '.' + key;
    console.debug("Removing key from localStorage: " + fullKey);
    localStorage.removeItem(fullKey);
  }
}
