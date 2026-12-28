export class FeedbackAudio {
  private context: AudioContext | null = null;

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
  }

  play(kind: 'park' | 'paid'): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(kind === 'park' ? 0.14 : 0.17, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    gain.connect(context.destination);

    const strike = context.createOscillator();
    strike.type = kind === 'park' ? 'sine' : 'triangle';
    strike.frequency.setValueAtTime(kind === 'park' ? 1030 : 1580, start);
    strike.frequency.exponentialRampToValueAtTime(kind === 'park' ? 720 : 1110, start + 0.095);
    strike.connect(gain);
    strike.start(start);
    strike.stop(start + 0.23);
    strike.addEventListener('ended', () => { strike.disconnect(); gain.disconnect(); }, { once: true });
  }
}
