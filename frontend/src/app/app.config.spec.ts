import {NgZone} from '@angular/core';
import {createApplication} from '@angular/platform-browser';
import {appConfig} from './app.config';
import {SessionService} from './services/session.service';

describe('appConfig', () => {
  // The app's own providers, outside TestBed (which sets up Zone.js for the specs by itself). Without
  // provideZoneChangeDetection() Angular runs zoneless, and a value set in a timer or an HTTP callback
  // (the loading spinner, the league name in the header) is not shown until the next click.
  it('runs change detection with Zone.js, so timers and HTTP callbacks refresh the view', async () => {
    const app = await createApplication({
      providers: [...appConfig.providers, {provide: SessionService, useValue: {init: () => Promise.resolve()}}]
    });

    const zone = app.injector.get(NgZone);

    expect(zone.run(() => NgZone.isInAngularZone())).toBe(true);
    app.destroy();
  });
});
