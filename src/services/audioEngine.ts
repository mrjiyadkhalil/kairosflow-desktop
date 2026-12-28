import { AmbientSoundId, ChimeSoundId } from '../types';

// 100% Offline Procedural Web Audio Engine for Ambient Sounds & Synthesized Notification Chimes
class KairosAudioEngine {
  private ctx: AudioContext | null = null;
  private activeNodes: AudioNode[] = [];
  private activeTimers: number[] = [];
  private masterGain: GainNode | null = null;
  private currentSound: AmbientSoundId | null = null;
  private ambientVolume = 0.45;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'pink' | 'brown' | 'white', seconds = 4): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (type === 'white') {
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } else if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
        }
      } else {
        // brownian
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.8;
        }
      }
    }
    return buffer;
  }

  public stopAmbient(): void {
    for (const id of this.activeTimers) {
      window.clearInterval(id);
    }
    this.activeTimers = [];

    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore already stopped nodes
      }
    }
    this.activeNodes = [];
    this.masterGain = null;
    this.currentSound = null;
  }

  public setAmbientVolume(volume: number): void {
    this.ambientVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.ambientVolume, this.ctx.currentTime, 0.08);
    }
  }

  public playAmbient(sound: AmbientSoundId | null, volume?: number): void {
    if (typeof volume === 'number') {
      this.ambientVolume = Math.max(0, Math.min(1, volume));
    }
    if (!sound) {
      this.stopAmbient();
      return;
    }
    if (this.currentSound === sound && this.masterGain) {
      this.setAmbientVolume(this.ambientVolume);
      return;
    }

    this.stopAmbient();
    const ctx = this.ensureContext();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.001, this.ambientVolume), ctx.currentTime + 0.6);
    master.connect(ctx.destination);
    this.masterGain = master;
    this.activeNodes.push(master);
    this.currentSound = sound;

    if (sound === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 380;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.75;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(rainGain);
      rainGain.connect(master);
      src.start();
      this.activeNodes.push(src, hp, lp, rainGain);
    } else if (sound === 'ocean') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown', 6);
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 480;

      const waveGain = ctx.createGain();
      waveGain.gain.value = 0.5;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11; // ~9s calm wave period

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.32;

      const filterLfoGain = ctx.createGain();
      filterLfoGain.gain.value = 220;

      lfo.connect(lfoGain);
      lfoGain.connect(waveGain.gain);
      lfo.connect(filterLfoGain);
      filterLfoGain.connect(lp.frequency);

      src.connect(lp);
      lp.connect(waveGain);
      waveGain.connect(master);
      src.start();
      lfo.start();
      this.activeNodes.push(src, lp, waveGain, lfo, lfoGain, filterLfoGain);
    } else if (sound === 'forest') {
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.createNoiseBuffer(ctx, 'pink', 6);
      windSrc.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 620;
      bp.Q.value = 0.8;

      const windGain = ctx.createGain();
      windGain.gain.value = 0.35;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.16;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      windSrc.connect(bp);
      bp.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      lfo.start();
      this.activeNodes.push(windSrc, bp, windGain, lfo, lfoGain);

      // Gentle occasional distant bird chirps
      const timerId = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.currentSound !== 'forest') return;
        if (Math.random() > 0.45) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const baseFreq = 2200 + Math.random() * 1400;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.28, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, now + 0.18);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.04, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.22);
      }, 2800);
      this.activeTimers.push(timerId);
    } else if (sound === 'fireplace') {
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = this.createNoiseBuffer(ctx, 'brown', 5);
      rumbleSrc.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.7;

      rumbleSrc.connect(lp);
      lp.connect(rumbleGain);
      rumbleGain.connect(master);
      rumbleSrc.start();
      this.activeNodes.push(rumbleSrc, lp, rumbleGain);

      // Cozy crackles
      const crackleTimer = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.currentSound !== 'fireplace') return;
        if (Math.random() > 0.55) return;
        const now = this.ctx.currentTime;
        const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.035), this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.18));
        }
        const pop = this.ctx.createBufferSource();
        pop.buffer = buf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1200 + Math.random() * 2400;
        const g = this.ctx.createGain();
        g.gain.value = 0.12 + Math.random() * 0.16;
        pop.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);
        pop.start(now);
      }, 220);
      this.activeTimers.push(crackleTimer);
    } else if (sound === 'brownNoise') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown', 6);
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;

      const g = ctx.createGain();
      g.gain.value = 0.85;

      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      src.start();
      this.activeNodes.push(src, lp, g);
    } else if (sound === 'singingBowl') {
      const partials = [
        { freq: 216, gain: 0.28 },
        { freq: 218.2, gain: 0.22 },
        { freq: 432, gain: 0.12 },
        { freq: 649.5, gain: 0.06 },
      ];
      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = p.freq;
        const g = ctx.createGain();
        g.gain.value = p.gain;
        osc.connect(g);
        g.connect(master);
        osc.start();
        this.activeNodes.push(osc, g);
      });
    }
  }

  public playChime(chime: ChimeSoundId, volume = 0.7): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, volume));

    const playTone = (
      freq: number,
      startOffset: number,
      duration: number,
      peakGain: number,
      type: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peakGain * vol, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.05);
    };

    switch (chime) {
      case 'uplifting-bell':
        playTone(523.25, 0, 1.4, 0.35, 'sine'); // C5
        playTone(659.25, 0.12, 1.4, 0.3, 'sine'); // E5
        playTone(783.99, 0.24, 1.8, 0.32, 'sine'); // G5
        playTone(1046.5, 0.36, 2.0, 0.2, 'triangle'); // C6
        break;
      case 'gentle-chime':
        playTone(587.33, 0, 1.2, 0.26, 'sine');
        playTone(880, 0.16, 1.5, 0.22, 'sine');
        playTone(1174.66, 0.34, 1.8, 0.16, 'sine');
        break;
      case 'zen-bowl':
        playTone(216, 0, 3.2, 0.4, 'sine');
        playTone(218, 0, 3.2, 0.32, 'sine');
        playTone(432, 0, 2.4, 0.16, 'sine');
        playTone(648, 0, 1.6, 0.08, 'sine');
        break;
      case 'digital-alert':
        playTone(880, 0, 0.14, 0.28, 'triangle');
        playTone(880, 0.18, 0.14, 0.28, 'triangle');
        playTone(1174.66, 0.38, 0.32, 0.3, 'triangle');
        break;
      case 'forest-marimba':
        playTone(392.0, 0, 0.45, 0.35, 'triangle'); // G4
        playTone(493.88, 0.11, 0.45, 0.32, 'triangle'); // B4
        playTone(587.33, 0.22, 0.55, 0.32, 'triangle'); // D5
        playTone(783.99, 0.33, 0.85, 0.35, 'sine'); // G5
        break;
    }
  }
}

export const audioEngine = new KairosAudioEngine();
