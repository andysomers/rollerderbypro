import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import type { Mock } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of, throwError } from 'rxjs';
import { ColorSelectComponent } from './color-select.component';
import { ColorDialogComponent } from '../color-dialog/color-dialog.component';
import { SelectComponent } from '../select/select.component';
import { ColorService } from '../../services/color.service';
import { NotificationService } from '../../services/notification.service';
import { Message } from '../../models/message';

const PINK = { id: 1, code: 'pink', name: 'Pink', hex: '#ff77cc' };
const TEAL = { id: 2, code: 'custom-1', name: 'Teal', hex: '#008080' };

describe('ColorSelectComponent', () => {
  let fixture: ComponentFixture<ColorSelectComponent>;
  let colorService: any, notificationService: any;
  let selected: Mock;

  function element(selector: string): any {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector(selector);
  }

  function options(): HTMLElement[] {
    fixture.detectChanges();
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '.list-text-secondary, .list-text-primary',
      ),
    );
  }

  function openForm(): void {
    element('.select').click();
    options()
      .find((option) => option.textContent!.trim() === 'Add new color...')!
      .click();
    fixture.detectChanges();
  }

  function fill(selector: string, value: string): void {
    const input = element(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    colorService = {
      create: vi.fn().mockName('ColorService.create'),
    };
    colorService.create.mockReturnValue(of(TEAL));
    notificationService = {
      show: vi.fn().mockName('NotificationService.show'),
    };
    TestBed.configureTestingModule({
      imports: [
        CommonModule,
        ColorSelectComponent,
        ColorDialogComponent,
        SelectComponent,
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(), // icons request their SVGs; never answered here
        { provide: ColorService, useValue: colorService },
        { provide: NotificationService, useValue: notificationService },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(ColorSelectComponent);
    fixture.componentRef.setInput('colors', [PINK]);
    selected = vi.fn().mockName('selected');
    fixture.componentInstance.selectEvent.subscribe(selected);
  });

  it('offers the colors, ending with the option to add one', () => {
    element('.select').click();
    const texts = options().map((option) => option.textContent!.trim());
    expect(texts).toEqual(['Pink', 'Add new color...']);
  });

  it('still selects an existing color', () => {
    element('.select').click();
    options()
      .find((option) => option.textContent!.trim() === 'Pink')!
      .click();
    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith(PINK);
    expect(colorService.create).not.toHaveBeenCalled();
  });

  it('adds a color and selects it', () => {
    openForm();
    expect(element('button[type=submit]').disabled).toBe(true);
    fill('input[type=text]', ' Teal ');
    fill('input[type=color]', '#008080');
    element('button[type=submit]').click();

    expect(colorService.create).toHaveBeenCalledTimes(1);

    expect(colorService.create).toHaveBeenCalledWith({
      name: 'Teal',
      hex: '#008080',
    });
    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith(TEAL);
    expect(element('form')).toBeNull();
  });

  it('refuses a name that is already in the list', () => {
    openForm();
    fill('input[type=text]', 'PINK');
    element('button[type=submit]').click();
    expect(colorService.create).not.toHaveBeenCalled();
    expect(element('.field-error').textContent).toContain('already a color');
  });

  it('keeps the form open when adding fails', () => {
    colorService.create.mockReturnValue(throwError(() => new Error()));
    openForm();
    fill('input[type=text]', 'Teal');
    element('button[type=submit]').click();
    expect(notificationService.show).toHaveBeenCalledTimes(1);
    expect(notificationService.show).toHaveBeenCalledWith(
      Message.error('Failed to save color'),
    );
    expect(selected).not.toHaveBeenCalled();
    expect(element('form')).not.toBeNull();
  });

  it('cannot be opened when disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    element('.select').click();
    expect(options()).toEqual([]);
  });
});
