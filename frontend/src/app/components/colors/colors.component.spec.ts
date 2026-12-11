import {ComponentFixture, TestBed} from '@angular/core/testing';
import {CommonModule} from '@angular/common';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {ColorsComponent} from './colors.component';
import {ColorDialogComponent} from '../color-dialog/color-dialog.component';
import {ColorService} from '../../services/color.service';
import {DialogService} from '../../services/dialog.service';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {DialogOptions} from '../../models/dialog-options';

const PINK = {id: 1, code: 'pink', name: 'Pink', hex: '#ff77cc'};
const BLACK = {id: 2, code: 'black', name: 'Black', hex: '#000000'};

describe('ColorsComponent', () => {
  let fixture: ComponentFixture<ColorsComponent>;
  let colorService: any, dialogService: any, notificationService: any;

  function all(selector: string): any[] {
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll(selector));
  }

  function button(text: string): any {
    return all('button').find(candidate => candidate.textContent.trim() === text);
  }

  function rename(name: string): void {
    const input = all('input[type=text]')[0];
    input.value = name;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    colorService = jasmine.createSpyObj('ColorService', ['getColors', 'create', 'update', 'delete']);
    colorService.getColors.and.returnValue(of([PINK, BLACK]));
    colorService.update.and.returnValue(of(PINK));
    colorService.create.and.returnValue(of(PINK));
    colorService.delete.and.returnValue(of(undefined));
    dialogService = jasmine.createSpyObj('DialogService', ['show']);
    notificationService = jasmine.createSpyObj('NotificationService', ['show']);
    TestBed.configureTestingModule({
      imports: [CommonModule],
      declarations: [ColorsComponent, ColorDialogComponent],
      providers: [
        {provide: ColorService, useValue: colorService},
        {provide: DialogService, useValue: dialogService},
        {provide: NotificationService, useValue: notificationService},
        {provide: PageService, useValue: jasmine.createSpyObj('PageService', ['invoke'])},
        {provide: Router, useValue: {}},
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(ColorsComponent);
  });

  it('lists the colors by name and filters them', () => {
    expect(all('.color-row').map(row => row.textContent.trim())).toEqual(['Black', 'Pink']);
    fixture.componentInstance.search('pin');
    expect(all('.color-row').map(row => row.textContent.trim())).toEqual(['Pink']);
  });

  it('edits a color', () => {
    all('.color-row')[1].click();
    rename('Hot pink');
    button('Save').click();
    expect(colorService.update).toHaveBeenCalledOnceWith(1, {name: 'Hot pink', hex: '#ff77cc'});
    expect(colorService.getColors).toHaveBeenCalledTimes(2);
    expect(all('form').length).toBe(0);
  });

  it('can save a color under its own name, but not under that of another', () => {
    all('.color-row')[1].click();
    rename('black');
    button('Save').click();
    expect(colorService.update).not.toHaveBeenCalled();
    rename('PINK');
    button('Save').click();
    expect(colorService.update).toHaveBeenCalledOnceWith(1, {name: 'PINK', hex: '#ff77cc'});
  });

  it('adds a color', () => {
    fixture.detectChanges();
    fixture.componentInstance.showDialog();
    expect(button('Delete')).toBeUndefined();
    rename('Teal');
    button('Add').click();
    expect(colorService.create).toHaveBeenCalledOnceWith({name: 'Teal', hex: '#00aaaa'});
  });

  it('only deletes a color after confirmation', () => {
    all('.color-row')[1].click();
    button('Delete').click();
    expect(colorService.delete).not.toHaveBeenCalled();
    const options = dialogService.show.calls.mostRecent().args[0] as DialogOptions;
    expect(options.message).toContain('Games that use it keep their color');
    options.onConfirm();
    expect(colorService.delete).toHaveBeenCalledOnceWith(1);
    expect(colorService.getColors).toHaveBeenCalledTimes(2);
  });

  it('reports a failed delete', () => {
    colorService.delete.and.returnValue(throwError(() => new Error()));
    all('.color-row')[1].click();
    button('Delete').click();
    (dialogService.show.calls.mostRecent().args[0] as DialogOptions).onConfirm();
    expect(notificationService.show).toHaveBeenCalledTimes(1);
  });
});
