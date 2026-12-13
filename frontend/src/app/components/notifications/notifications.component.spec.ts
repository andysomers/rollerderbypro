import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { NotificationsComponent } from './notifications.component';
import { NotificationService } from '../../services/notification.service';
import { Message } from '../../models/message';

describe('NotificationsComponent', () => {
  let fixture: ComponentFixture<NotificationsComponent>;
  let service: NotificationService;

  const text = () => (fixture.nativeElement.querySelector('[data-testid="notification-message"]') as HTMLElement).textContent!.trim();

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
    TestBed.configureTestingModule({imports: [CommonModule], declarations: [NotificationsComponent]});
    service = TestBed.inject(NotificationService);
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
});
