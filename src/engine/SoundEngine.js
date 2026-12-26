/**
 * Lightweight zero-asset procedural Web Audio engine for COSTA BAY.
 * Handles engine RPM hum, dual-tone car horn, footsteps, cash chime, and mission fanfare.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.stepTimer = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
  }

  setMuted(m) {
    this.muted = m;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  updateEngine(driving, speedRatio) {
    if (!this.ctx || this.muted) return;
    if (driving && !this.engineOsc) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 54;
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      gain.gain.value = 0.001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      this.engineOsc = osc;
      this.engineGain = gain;
      this.engineFilter = filter;
    }
    if (this.engineOsc && this.engineGain) {
      const now = this.ctx.currentTime;
      if (driving) {
        const rpm = 52 + Math.min(1.4, Math.abs(speedRatio)) * 96;
        this.engineOsc.frequency.setTargetAtTime(rpm, now, 0.06);
        this.engineFilter.frequency.setTargetAtTime(200 + Math.abs(speedRatio) * 340, now, 0.08);
        this.engineGain.gain.setTargetAtTime(0.035 + Math.abs(speedRatio) * 0.03, now, 0.08);
      } else {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    }
  }

  playHorn() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  updateFootsteps(dt, speed, airborne) {
    if (!this.ctx || this.muted || airborne || speed < 1.2) {
      this.stepTimer = 0.15;
      return;
    }
    this.stepTimer -= dt * (speed > 6.5 ? 1.5 : 1.0);
    if (this.stepTimer <= 0) {
      this.stepTimer = 0.36;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.05);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  }

  playTone(freq, duration = 0.12, vol = 0.07, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCash() {
    this.playTone(880, 0.09, 0.06, 'triangle');
    setTimeout(() => this.playTone(1318.5, 0.22, 0.07, 'triangle'), 75);
  }

  playMissionComplete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.26, 0.065, 'triangle'), i * 90);
    });
  }

  playDoor() {
    this.playTone(320, 0.08, 0.05, 'sine');
    setTimeout(() => this.playTone(460, 0.14, 0.05, 'sine'), 65);
  }
}
