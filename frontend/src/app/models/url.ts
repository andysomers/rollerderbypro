export class Url {

  readonly url: string;

  private constructor(url: string) {
    this.url = url
  }

  public static create(url: string): Url {
    return new Url(url)
  }

  /**
   * Returns the URL with trailing slash (Django style)
   */
  public get path(): string {
    return this.url + '/';
  }

  public slash(path: string): Url {
    return Url.create(this.url + '/' + path);
  }

  public get actions(): Url {
    return this.slash('actions');
  }
}
