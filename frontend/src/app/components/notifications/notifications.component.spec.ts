import {TestBed, ComponentFixture} from '@angular/core/testing';
import {AsyncPipe, CommonModule} from '@angular/common';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {Router} from '@angular/router';
import {NotificationsComponent} from './notifications.component';
import {NotificationService} from '../../services/notification.service';
import {PageService} from '../../services/page.service';
import {Message} from '../../models/message';

describe('NotificationsComponent', () => {
  let fixture: ComponentFixture<NotificationsComponent>;
  let service: NotificationService;
  let pageService: PageService;

  const text = () => (fixture.nativeElement.querySelector('[data-testid="notification-message"]') as HTMLElement).textContent!.trim();

  const closeButton = () => fixture.nativeElement.querySelector('[data-testid="notification-close"]') as HTMLButtonElement | null;
  const container = () => fixture.nativeElement.querySelector('.notification-container') as HTMLElement;

  function show(message: Message) {
    service.show(message);
    fixture.detectChanges();
  }

  function wait(ms: number) {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [CommonModule, NotificationsComponent],
      providers: [{provide: Router, useValue: {}}],
      schemas: [NO_ERRORS_SCHEMA]
    }).overrideComponent(NotificationsComponent, {set: {imports: [AsyncPipe], schemas: [NO_ERRORS_SCHEMA]}});
    service = TestBed.inject(NotificationService);
    pageService = TestBed.inject(PageService);
    fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('shows a notification and hides it again after 5 seconds', () => {
    show(Message.success('Score updated'));
    expect(text()).toBe('Score updated');

    wait(4999);
    expect(text()).toBe('Score updated');

    wait(1);
    expect(text()).toBe('');
    expect(closeButton()).toBeNull();
  });

  it('keeps a newer notification for its own full time when it replaces an older one', () => {
    show(Message.success('First'));
    wait(3000);
    show(Message.error('Second'));

    wait(2000);
    expect(text()).toBe('Second');

    wait(3000);
    expect(text()).toBe('');
  });

  it('still hides when the timer fires slightly early', () => {
    show(Message.success('Score updated'));
    const realNow = Date.now;
    // The browser timer fires, but the clock reads 1 ms short of the full 5 seconds.
    vi.spyOn(Date, 'now').mockReturnValue(realNow() + 4999);
    wait(5000);
    vi.mocked(Date.now).mockRestore();

    wait(5000);
    expect(text()).toBe('');
  });

  it('can be dismissed with the close button before the 5 seconds are over', () => {
    show(Message.success('Score updated'));
    expect(closeButton()).not.toBeNull();

    closeButton()!.click();
    fixture.detectChanges();

    expect(text()).toBe('');
    expect(closeButton()).toBeNull();
  });

  it('shows no close button while there is no notification', () => {
    expect(closeButton()).toBeNull();
  });

  it('a dismissed notification does not cut a newer one short', () => {
    show(Message.success('First'));
    wait(3000);
    closeButton()!.click();
    show(Message.error('Second'));

    wait(4000);
    expect(text()).toBe('Second');

    wait(1000);
    expect(text()).toBe('');
  });

  it('moves to the top of the screen while the page is maximised and back when restored', () => {
    show(Message.success('Score updated'));
    expect(container().classList).not.toContain('notification-container-maximised');

    pageService.invoke(page => page.withChromeHidden(true));
    fixture.detectChanges();
    expect(container().classList).toContain('notification-container-maximised');

    pageService.invoke(page => page.withChromeHidden(false));
    fixture.detectChanges();
    expect(container().classList).not.toContain('notification-container-maximised');
  });
});
