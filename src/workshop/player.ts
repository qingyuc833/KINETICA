import { type PCM } from '../music';
import { useLayoutEffect } from 'react';
const preferenceKey = 'kinetica.sound';
let wantsAudio = true;
try {
  wantsAudio = localStorage.getItem(preferenceKey) !== 'muted';
} catch {}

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
  get sound() {
    return wantsAudio && this.ctx?.state === 'running';
  }
  get waitingForAudio() {
    return wantsAudio && !this.sound;
  }
  // A suspended context has a stopped clock. Keep using performance.now()
  // until audio starts, then fade in at the current simulation time.
  private audioChanged = () => {
    if (!this.notify) return;
    this.sync();
    this.notify();
  };
  private unlock() {
    if (!wantsAudio || this.sound || typeof AudioContext === 'undefined') return;
    this.ctx ??= new AudioContext();
    this.ctx.onstatechange = this.audioChanged;
    if (this.ctx.state === 'running') this.audioChanged();
    else void this.ctx.resume().catch(() => this.notify?.());
  }
  connect(notify: () => void) {
    this.notify = notify;
    if (this.ctx) this.ctx.onstatechange = this.audioChanged;
    const enable = (event?: Event) => {
      if (event?.target instanceof Element && event.target.closest('.ks-sound')) return;
      try {
        this.unlock();
      } catch {
        /* Explicit retry is available on the sound control. */
      }
    };
    enable();
    notify();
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
    if (this.sound && this.playing && ctx && this.score) {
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
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      source.stop(ctx.currentTime + 0.055);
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
  mute() {
    const t = this.time();
    wantsAudio = !this.sound;
    try {
      localStorage.setItem(preferenceKey, wantsAudio ? 'on' : 'muted');
    } catch {}
    if (wantsAudio) {
      if (typeof AudioContext === 'undefined') throw Error('Web Audio unavailable');
      this.unlock();
      this.playing = true;
    }
    this.sync(this.playing && t >= 16 ? 0 : t);
  }
}

export function useAudio(player: Transport, refresh: () => void) {
  useLayoutEffect(() => player.connect(refresh), [player]);
}
