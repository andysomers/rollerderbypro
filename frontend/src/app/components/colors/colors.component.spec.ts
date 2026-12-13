import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ColorsComponent } from './colors.component';
import { ColorDialogComponent } from '../color-dialog/color-dialog.component';
import { ColorService } from '../../services/color.service';
import { DialogService } from '../../services/dialog.service';
import { NotificationService } from '../../services/notification.service';
import { PageService } from '../../services/page.service';
import { DialogOptions } from '../../models/dialog-options';
import { Message } from '../../models/message';

const PINK = { id: 1, code: 'pink', name: 'Pink', hex: '#ff77cc' };
const BLACK = { id: 2, code: 'black', name: 'Black', hex: '#000000' };

describe('ColorsComponent', () => {
  let fixture: ComponentFixture<ColorsComponent>;
  let colorService: any, dialogService: any, notificationService: any;

  function all(selector: string): any[] {
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll(selector));
  }

  function row(name: string): any {
    return all('.color-row').find(
      (candidate) => candidate.textContent.trim() === name,
    );
  }

  function button(text: string): any {
    return all('button').find(
      (candidate) => candidate.textContent.trim() === text,
    );
  }

  function rename(name: string): void {
    const input = all('input[type=text]')[0];
    input.value = name;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    colorService = {
      getColors: vi.fn().mockName('ColorService.getColors'),
      create: vi.fn().mockName('ColorService.create'),
      update: vi.fn().mockName('ColorService.update'),
      delete: vi.fn().mockName('ColorService.delete'),
    };
    colorService.getColors.mockReturnValue(of([PINK, BLACK]));
    colorService.update.mockReturnValue(of(PINK));
    colorService.create.mockReturnValue(of(PINK));
    colorService.delete.mockReturnValue(of(undefined));
    dialogService = {
      show: vi.fn().mockName('DialogService.show'),
    };
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    TestBed.configureTestingModule({
      imports: [CommonModule, ColorsComponent, ColorDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(), // icons request their SVGs; never answered here
        { provide: ColorService, useValue: colorService },
        { provide: DialogService, useValue: dialogService },
        { provide: NotificationService, useValue: notificationService },
        {
          provide: PageService,
          useValue: {
            invoke: vi.fn().mockName('PageService.invoke'),
          },
        },
        { provide: Router, useValue: {} },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(ColorsComponent);
  });

  it('lists the colors by name and filters them', () => {
    expect(all('.color-row').map((row) => row.textContent.trim())).toEqual([
      'Black',
      'Pink',
    ]);
    fixture.componentInstance.search('pin');
    expect(all('.color-row').map((row) => row.textContent.trim())).toEqual([
      'Pink',
    ]);
  });

  it('edits a color', () => {
    row('Pink').click();
    rename('Hot pink');
    button('Save').click();
    expect(colorService.update).toHaveBeenCalledTimes(1);
    expect(colorService.update).toHaveBeenCalledWith(1, {
      name: 'Hot pink',
      hex: '#ff77cc',
    });
    expect(colorService.getColors).toHaveBeenCalledTimes(2);
    expect(all('form').length).toBe(0);
  });

  it('can save a color under its own name, but not under that of another', () => {
    row('Pink').click();
    rename('black');
    button('Save').click();
    expect(colorService.update).not.toHaveBeenCalled();
    rename('PINK');
    button('Save').click();
    expect(colorService.update).toHaveBeenCalledTimes(1);
    expect(colorService.update).toHaveBeenCalledWith(1, {
      name: 'PINK',
      hex: '#ff77cc',
    });
  });

  it('adds a color', () => {
    fixture.detectChanges();
    fixture.componentInstance.showDialog();
    expect(button('Delete')).toBeUndefined();
    rename('Teal');
    button('Add').click();
    expect(colorService.create).toHaveBeenCalledTimes(1);
    expect(colorService.create).toHaveBeenCalledWith({
      name: 'Teal',
      hex: '#00aaaa',
    });
  });

  it('only deletes a color after confirmation', () => {
    row('Pink').click();
    button('Delete').click();
    expect(colorService.delete).not.toHaveBeenCalled();
    const options = vi.mocked(dialogService.show).mock
      .lastCall[0] as DialogOptions;
    expect(options.message).toContain('Games that use it keep their color');
    options.onConfirm();
    expect(colorService.delete).toHaveBeenCalledTimes(1);
    expect(colorService.delete).toHaveBeenCalledWith(1);
    expect(colorService.getColors).toHaveBeenCalledTimes(2);
    expect(notificationService.show).toHaveBeenCalledWith(
      Message.success('Color deleted'),
    );
  });

  it('reports a failed delete', () => {
    colorService.delete.mockReturnValue(throwError(() => new Error()));
    row('Pink').click();
    button('Delete').click();
    (
      vi.mocked(dialogService.show).mock.lastCall[0] as DialogOptions
    ).onConfirm();
    expect(notificationService.show).toHaveBeenCalledTimes(1);
    expect(notificationService.show).toHaveBeenCalledWith(
      Message.error('Failed to delete color'),
    );
    expect(colorService.getColors).toHaveBeenCalledTimes(1); // list not reloaded
  });
});
