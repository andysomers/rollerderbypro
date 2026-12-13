import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogComponent } from './dialog.component';
import { DialogService } from '../../services/dialog.service';
import { DialogOptions } from '../../models/dialog-options';

describe('DialogComponent', () => {
  let fixture: ComponentFixture<DialogComponent>;
  let service: DialogService;
  let onConfirm: ReturnType<typeof vi.fn<() => void>>;
  let onCancel: ReturnType<typeof vi.fn<() => void>>;

  const el = (selector: string) =>
    fixture.nativeElement.querySelector(selector) as HTMLElement | null;

  function show(confirmText = 'Delete', cancelText = 'Keep') {
    service.show(
      DialogOptions.create('Remove user', 'Really remove?')
        .withConfirm(onConfirm, confirmText)
        .withCancel(onCancel, cancelText),
    );
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    onConfirm = vi.fn();
    onCancel = vi.fn();
    TestBed.configureTestingModule({
      imports: [CommonModule, DialogComponent],
      schemas: [NO_ERRORS_SCHEMA],
    })
      // children are stubbed out by NO_ERRORS_SCHEMA before; keep the component's own imports out
      .overrideComponent(DialogComponent, { set: { imports: [CommonModule], schemas: [NO_ERRORS_SCHEMA] } });
    service = TestBed.inject(DialogService);
    fixture = TestBed.createComponent(DialogComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('renders nothing while no dialog is requested', () => {
    expect(el('.dialog')).toBeNull();
  });

  it('shows title, message and button texts', () => {
    show();
    expect(el('.dialog-header')!.textContent).toContain('Remove user');
    expect(el('.dialog-message')!.textContent!.trim()).toBe('Really remove?');
    expect(el('.button-primary')!.textContent!.trim()).toBe('Delete');
    expect(el('.button-secondary')!.textContent!.trim()).toBe('Keep');
  });

  it('focuses the confirm button after opening', () => {
    show();
    vi.runAllTimers();
    expect(document.activeElement).toBe(el('.button-primary'));
  });

  it('confirm button calls onConfirm once and closes the dialog', () => {
    show();
    el('.button-primary')!.click();
    fixture.detectChanges();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(el('.dialog')).toBeNull();
  });

  it('cancel button calls onCancel once and closes the dialog', () => {
    show();
    el('.button-secondary')!.click();
    fixture.detectChanges();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(el('.dialog')).toBeNull();
  });

  it('close icon cancels', () => {
    show();
    el('.dialog-close button')!.click();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Escape cancels an open dialog', () => {
    show();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Enter confirms an open dialog', () => {
    show();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('clicking the dark area outside the dialog cancels', () => {
    show();
    el('.dialog-glass-pane')!.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('clicking inside the dialog does not cancel', () => {
    show();
    el('.dialog-message')!.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true }),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(el('.dialog')).not.toBeNull();
  });

  it('stops listening to the service once destroyed', () => {
    fixture.destroy();
    service.show(DialogOptions.create('A', 'B'));
    expect(() => vi.runAllTimers()).not.toThrow();
  });
});
