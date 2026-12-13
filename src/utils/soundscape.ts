export type SoundscapePresetId = 'off' | 'rain' | 'brown' | 'pad';

export const SOUNDSCAPE_PRESETS: {
  id: SoundscapePresetId;
  label: string;
  detail: string;
}[] = [
  { id: 'off', label: 'Off', detail: 'Silent' },
  { id: 'rain', label: 'Soft Rain', detail: 'Filtered ambience' },
  { id: 'brown', label: 'Deep Focus', detail: 'Warm brown noise' },
  { id: 'pad', label: 'Calm Pad', detail: 'Harmonic drone' },
];

export class FocusSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stopNodes: Array<() => void> = [];
  private activePreset: SoundscapePresetId = 'off';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private clearActiveNodes() {
    for (const fn of this.stopNodes) {
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    }
    this.stopNodes = [];
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.masterGain = null;
    }
  }

  setPreset(preset: SoundscapePresetId, volume = 0.22) {
    this.activePreset = preset;
    this.clearActiveNodes();
    if (preset === 'off') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.02, Math.min(0.6, volume)), ctx.currentTime + 0.35);
    master.connect(ctx.destination);
    this.masterGain = master;

    if (preset === 'rain' || preset === 'brown') {
      const bufferSize = ctx.sampleRate * 3;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (preset === 'brown') {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.2;
        } else {
          // Pink-ish rain noise approximation
          lastOut = 0.94 * lastOut + 0.06 * white;
          data[i] = lastOut * 1.45 + white * 0.12;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = preset === 'rain' ? 'bandpass' : 'lowpass';
      filter.frequency.value = preset === 'rain' ? 950 : 320;
      filter.Q.value = preset === 'rain' ? 0.55 : 0.7;

      source.connect(filter);
      filter.connect(master);
      source.start();

      this.stopNodes.push(() => {
        source.stop();
        source.disconnect();
        filter.disconnect();
      });
    } else if (preset === 'pad') {
      const freqs = [174.61, 220, 261.63, 329.63]; // Soft Fmaj7 ambient chord
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        const voiceGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        voiceGain.gain.value = 0.14;
        osc.connect(voiceGain);
        voiceGain.connect(master);
        osc.start();
        this.stopNodes.push(() => {
          osc.stop();
          osc.disconnect();
          voiceGain.disconnect();
        });
      }
    }
  }

  getPreset(): SoundscapePresetId {
    return this.activePreset;
  }

  playSprintChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.11 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.85);
    });
  }

  dispose() {
    this.activePreset = 'off';
    this.clearActiveNodes();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
