import { type PCM } from '../music';
import { useLayoutEffect } from 'react';
// Shared while navigating the two workspaces, reset on a fresh page load.
// A suspended browser audio context does not mean the user chose mute.
let soundEnabled = true;

// A single transport follows AudioContext.currentTime whenever the source is active.
// New takes crossfade at the same simulated time. PCM comes from the worker.
export class Transport {
  private ctx?: AudioContext;
  private live?: { source: AudioBufferSourceNode; gain: GainNode };
  private cache = new WeakMap<PCM, AudioBuffer>();
  private start = performance.now() / 1000;
  private at = 0;
  private score?: PCM;
  playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  finite = false;
  speed = 1;
  private notify?: () => void;
  private failed = false;
  get sound() {
    return soundEnabled;
  }
  get audioState() {
    if (!soundEnabled) return 'muted';
    if (this.ctx?.state === 'running') return 'on';
    return this.failed ? 'unavailable' : 'waiting';
  }
  private get shouldPlay() {
    return this.audioState === 'on' && this.playing && !!this.score;
  }
  // A suspended context has a stopped clock. Keep using performance.now()
  // until audio starts, then fade in at the current simulation time.
  private audioChanged = () => {
    if (!this.notify) return;
    if (this.ctx?.state === 'running') this.failed = false;
    if (this.shouldPlay !== !!this.live) this.sync();
    this.notify();
  };
  private unlock() {
    if (!soundEnabled || this.ctx?.state === 'running') return;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioContext();
        this.ctx.onstatechange = this.audioChanged;
      }
      const ctx = this.ctx;
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {
          if (ctx !== this.ctx || ctx.state === 'running') return;
          this.failed = true;
          this.notify?.();
        });
      }
    } catch {
      this.failed = true;
    }
  }
  connect(notify: () => void) {
    this.notify = notify;
    if (this.ctx) this.ctx.onstatechange = this.audioChanged;
    const enable = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.ks-sound')) return;
      this.unlock();
    };
    this.unlock();
    this.audioChanged();
    const events = ['pointerdown', 'touchend', 'keydown', 'click'];
    events.forEach((type) => window.addEventListener(type, enable, true));
    return () => {
      events.forEach((type) => window.removeEventListener(type, enable, true));
      this.notify = undefined;
      if (this.ctx) this.ctx.onstatechange = null;
    };
  }
  private now() {
    return this.live ? this.ctx!.currentTime : performance.now() / 1000;
  }
  time() {
    const t = this.at + (this.playing ? (this.now() - this.start) * this.speed : 0);
    return this.finite ? Math.min(16, Math.max(0, t)) : (t + 16) % 16;
  }
  private sync(t?: number) {
    const ctx = this.ctx;
    let next: AudioBuffer | undefined;
    if (this.shouldPlay && ctx && this.score) {
      next = this.cache.get(this.score);
      if (!next) {
        const pcm = this.score;
        next = ctx.createBuffer(2, pcm.left.length, pcm.rate);
        next.copyToChannel(pcm.left, 0);
        next.copyToChannel(pcm.right, 1);
        this.cache.set(this.score, next);
      }
    }
    this.at = t ?? this.time();
    if (this.live && ctx) {
      const { gain, source } = this.live;
      if (ctx.state === 'running') {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
        source.stop(ctx.currentTime + 0.055);
      } else {
        // A fade scheduled on a stopped clock would leak into the next resume.
        gain.disconnect();
        source.stop();
      }
      this.live = undefined;
    }
    if (next && ctx) {
      const source = ctx.createBufferSource(),
        gain = ctx.createGain();
      source.buffer = next;
      source.loop = !this.finite;
      source.playbackRate.value = this.speed;
      source.connect(gain).connect(ctx.destination);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.75, ctx.currentTime + 0.022);
      source.start(0, this.at);
      this.live = { source, gain };
    }
    this.start = this.now();
  }
  use(s?: PCM) {
    if (s !== this.score) {
      this.score = s;
      this.sync();
    }
  }
  toggle() {
    const t = this.time();
    this.playing = !this.playing;
    this.sync(this.playing && t >= 16 ? 0 : t);
  }
  seek(t: number) {
    this.sync(this.finite ? Math.min(16, t) : t % 16);
  }
  rate() {
    const t = this.time();
    this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 0.5 : 1;
    this.sync(t);
  }
  setSound(enabled: boolean) {
    soundEnabled = enabled;
    if (enabled) this.unlock();
    this.audioChanged();
  }
}

export function useAudio(player: Transport, refresh: () => void) {
  useLayoutEffect(() => player.connect(refresh), [player]);
}
