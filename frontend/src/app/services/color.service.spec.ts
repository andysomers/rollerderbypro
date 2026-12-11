import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {of} from 'rxjs';
import {ColorService} from './color.service';
import {ColorTools} from '../tools/color.tools';

const TEAL = {code: 'custom-1', name: 'Teal', hex: '#008080'};

describe('ColorService', () => {
  let service: ColorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(ColorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    ColorTools.setCustomColors([]);
  });

  it('makes the loaded colors available by name and by code', () => {
    const builtIn = ColorTools.getColors().length;
    service.load().subscribe();
    http.expectOne(request => request.url.endsWith('/stats/colors/')).flush([TEAL]);

    const names = ColorTools.getColors().map(color => color.name);
    expect(names.length).toBe(builtIn + 1);
    expect(names.indexOf('Teal')).toBe(names.indexOf('Red') + 1);
    expect(ColorTools.find('custom-1')).toEqual(TEAL);
    expect(ColorTools.toHex('custom-1')).toBe('#008080');
    expect(ColorTools.getBuiltInColors().length).toBe(builtIn);
  });

  it('replaces the colors loaded before, such as those of another tenant', () => {
    ColorTools.setCustomColors([TEAL]);
    service.load().subscribe();
    http.expectOne(request => request.url.endsWith('/stats/colors/')).flush([]);
    expect(ColorTools.find('custom-1')).toBeUndefined();
  });

  it('still delivers what is displayed when the colors cannot be loaded', () => {
    let result: string | undefined;
    service.loadWith(of('game')).subscribe(value => result = value);
    http.expectOne(request => request.url.endsWith('/stats/colors/')).flush('', {status: 500, statusText: 'Error'});
    expect(result).toBe('game');
    expect(ColorTools.toHex('red')).toBe('#cc0000');
  });

  it('makes a created color available at once', () => {
    service.create({name: 'Teal', hex: '#008080'}).subscribe();
    const request = http.expectOne({method: 'POST'});
    expect(request.request.body).toEqual({name: 'Teal', hex: '#008080'});
    request.flush(TEAL);
    expect(ColorTools.getColors()).toContain(TEAL);
  });
});
