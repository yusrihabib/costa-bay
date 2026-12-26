import * as THREE from 'three';
import { CharacterRig } from './CharacterRig.js';

/**
 * Unified skeletal animation controller:
 * - Primary: THREE.AnimationMixer for PandhuWibowo/asia-3d-assets GLBs (idle, walk, run, talk, sit)
 * - Fallback: CharacterRig procedural animator for legacy Quaternius GLBs
 * Enforces cloth/kain safety (never plays 'run' on hasKain characters) and matches timeScale to ground speed.
 */
export class CharacterAnimator {
  constructor(root, animations = [], { hasKain = false } = {}) {
    this.root = root;
    this.hasKain = hasKain;
    this.mixer = null;
    this.actions = {};
    this.currentName = null;
    this.fallbackRig = null;

    if (animations && animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(root);
      for (let i = 0; i < animations.length; i++) {
        const clip = animations[i];
        const key = clip.name.toLowerCase();
        const act = this.mixer.clipAction(clip);
        this.actions[key] = act;
      }
      this.play('idle', 0);
    } else {
      this.fallbackRig = new CharacterRig(root);
    }
  }

  play(name, fadeSec = 0.22) {
    if (!this.mixer) return;
    let target = name;
    if (this.hasKain && target === 'run') target = 'walk';
    if (!this.actions[target]) {
      target = this.actions.idle ? 'idle' : Object.keys(this.actions)[0];
    }
    if (!target || target === this.currentName) return;
    const next = this.actions[target];
    const prev = this.currentName ? this.actions[this.currentName] : null;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prev) prev.crossFadeTo(next, fadeSec, true);
    this.currentName = target;
  }

  update(dt, { speed = 0, maxSpeed = 7.5, movedDist = null, airborne = false, talking = false, seated = false } = {}) {
    if (!this.mixer) {
      if (this.fallbackRig) {
        this.fallbackRig.update(dt, { speed, maxSpeed, movedDist, airborne, talking });
      }
      return;
    }

    if (seated) {
      this.play(this.actions.sit ? 'sit' : 'idle', 0.15);
    } else if (talking) {
      this.play(this.actions.talk ? 'talk' : 'idle', 0.2);
    } else if (speed > 4.6 && !this.hasKain && this.actions.run) {
      this.play('run', 0.2);
      const act = this.actions.run;
      act.timeScale = Math.max(0.75, Math.min(1.5, speed / 5.2));
    } else if (speed > 0.35 && this.actions.walk) {
      this.play('walk', 0.18);
      const act = this.actions.walk;
      act.timeScale = Math.max(0.55, Math.min(1.65, speed / 1.8));
    } else {
      this.play('idle', 0.22);
    }

    this.mixer.update(dt);
  }
}
