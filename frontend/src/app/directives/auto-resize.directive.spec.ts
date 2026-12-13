import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AutoResizeDirective } from './auto-resize.directive';

@Component({
  template: '<textarea appAutoResize></textarea>',
  imports: [AutoResizeDirective],
})
class HostComponent {}

describe('AutoResizeDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let textarea: HTMLTextAreaElement;
  let scrollHeight: number;

  beforeEach(() => {
    vi.useFakeTimers();
    scrollHeight = 40;
    vi.spyOn(
      HTMLTextAreaElement.prototype,
      'scrollHeight',
      'get',
    ).mockImplementation(() => scrollHeight);
    TestBed.configureTestingModule({
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    textarea = fixture.nativeElement.querySelector('textarea');
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sizes the textarea to its content and disables manual resizing', () => {
    expect(textarea.style.height).toBe('40px');
    expect(textarea.style.overflow).toBe('hidden');
    expect(textarea.style.resize).toBe('none');
  });

  it('grows when the user types more lines', () => {
    scrollHeight = 90;
    textarea.value = 'a\nb\nc';
    textarea.dispatchEvent(new Event('input'));
    expect(textarea.style.height).toBe('90px');
  });

  it('follows a value set from code at the next change detection', () => {
    scrollHeight = 120;
    textarea.value = 'set by the app';
    // Change detection hook, called directly: the host view is not re-checked here.
    fixture.debugElement.children[0].injector
      .get(AutoResizeDirective)
      .ngDoCheck();
    expect(textarea.style.height).toBe('120px');
  });

  it('measures again after layout settles (100 ms and 500 ms)', () => {
    scrollHeight = 75;
    vi.advanceTimersByTime(100);
    expect(textarea.style.height).toBe('75px');
    scrollHeight = 80;
    vi.advanceTimersByTime(400);
    expect(textarea.style.height).toBe('80px');
  });
});
