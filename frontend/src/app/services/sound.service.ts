import {Injectable} from "@angular/core";

/**
 * Synthesises referee-whistle sounds with the Web Audio API (no audio assets).
 * A whistle is a high, warbling tone; the "pea" trill is a fast frequency
 * vibrato. The AudioContext is created/resumed lazily on the first sound so it
 * unlocks from a user gesture (starting the game).
 */
@Injectable({
  providedIn: 'root'
})
export class SoundService {

  private context?: AudioContext;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  /** Create/resume the AudioContext from a user gesture so later sounds play. */
  public unlock(): void {
    this.ensureContext();
  }

  /** One whistle blast — starts a jam. */
  public whistleStart(): void {
    const context = this.ensureContext();
    if (!context) {
      return;
    }
    this.blast(context, context.currentTime + 0.01, 0.5);
  }

  /** Four short blasts — ends a jam. */
  public whistleStop(): void {
    const context = this.ensureContext();
    if (!context) {
      return;
    }
    let start = context.currentTime + 0.01;
    for (let i = 0; i < 4; i++) {
      this.blast(context, start, 0.14);
      start += 0.22;
    }
  }

  private ensureContext(): AudioContext | undefined {
    if (!this.enabled) {
      return undefined;
    }
    try {
      if (!this.context) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) {
          return undefined;
        }
        this.context = new Ctor();
      }
      if (this.context.state === 'suspended') {
        void this.context.resume();
      }
      return this.context;
    } catch {
      return undefined;
    }
  }

  private blast(context: AudioContext, start: number, duration: number): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const vibrato = context.createOscillator();
    const vibratoGain = context.createGain();

    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(2300, start);

    // Fast warble — the whistle's "pea".
    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(28, start);
    vibratoGain.gain.setValueAtTime(130, start);
    vibrato.connect(vibratoGain);
    vibratoGain.connect(oscillator.frequency);

    // Sharp attack, short sustain, quick release.
    const peak = 0.4;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.setValueAtTime(peak, Math.max(start + 0.02, start + duration - 0.05));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(start);
    vibrato.start(start);
    oscillator.stop(start + duration + 0.02);
    vibrato.stop(start + duration + 0.02);
  }
}
