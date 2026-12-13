import { Subscription } from "rxjs";

export class Subscriptions {

  private readonly subscriptions: Subscription[] = [];

  public add(subscription: Subscription): void {
    this.subscriptions.push(subscription);
  }

  public unsubscribe(): void {
    this.subscriptions.forEach(subscription => {
      if (subscription && subscription.unsubscribe) {
        subscription.unsubscribe();
      }
    });
    this.subscriptions.length = 0;
  }
}
