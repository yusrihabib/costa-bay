import { ROAD_COORDS, ROAD_WIDTH } from '../world/CityBuilder.js';

/**
 * Handcrafted GTA Mobile Landscape HUD, Radar Minimap, Touch Controls,
 * Dialogue Drawer, and Pause/Quality Settings controller.
 */
export class HudController {
  constructor(callbacks) {
    this.cb = callbacks;

    // Input state polled each frame
    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this.jumpPressed = false;
    this.driveThrottle = 0;
    this.driveBrake = 0;
    this.driveSteer = 0;
    this.driveHandbrake = false;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;

    this.keys = new Set();
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.camTouchId = null;
    this.camLast = { x: 0, y: 0 };
    this.mouseDrag = false;
    this.toastTimer = null;

    this.el = {
      radar: document.getElementById('radar-canvas'),
      cash: document.getElementById('hud-cash'),
      district: document.getElementById('hud-district'),
      hpBar: document.getElementById('bar-hp'),
      staminaBar: document.getElementById('bar-stamina'),
      missionBanner: document.getElementById('mission-banner'),
      missionTitle: document.getElementById('mission-title'),
      missionSub: document.getElementById('mission-sub'),
      missionDist: document.getElementById('mission-dist'),
      toast: document.getElementById('hud-toast'),
      toastTitle: document.getElementById('toast-title'),
      toastSub: document.getElementById('toast-sub'),
      footControls: document.getElementById('controls-foot'),
      driveControls: document.getElementById('controls-drive'),
      speedo: document.getElementById('speedo-val'),
      carName: document.getElementById('speedo-car'),
      joyZone: document.getElementById('joy-zone'),
      joyBase: document.getElementById('joy-base'),
      joyKnob: document.getElementById('joy-knob'),
      camZone: document.getElementById('cam-zone'),
      btnAction: document.getElementById('btn-action'),
      actionLabel: document.getElementById('btn-action-label'),
      actionIcon: document.getElementById('btn-action-icon'),
      btnJump: document.getElementById('btn-jump'),
      btnSprint: document.getElementById('btn-sprint'),
      btnSteerL: document.getElementById('btn-steer-l'),
      btnSteerR: document.getElementById('btn-steer-r'),
      btnGas: document.getElementById('btn-gas'),
      btnBrake: document.getElementById('btn-brake'),
      btnHandbrake: document.getElementById('btn-handbrake'),
      btnHorn: document.getElementById('btn-horn'),
      btnLights: document.getElementById('btn-lights'),
      btnExitCar: document.getElementById('btn-exit-car'),
      btnPause: document.getElementById('btn-pause'),
      btnMissionQuick: document.getElementById('btn-mission-quick'),
      pauseModal: document.getElementById('pause-modal'),
      btnResume: document.getElementById('btn-resume'),
      btnMute: document.getElementById('btn-mute'),
      fpsVal: document.getElementById('fps-val'),
      dialogPanel: document.getElementById('dialog-panel'),
      dialogName: document.getElementById('dialog-name'),
      dialogRole: document.getElementById('dialog-role'),
      dialogBody: document.getElementById('dialog-body'),
      dialogReplies: document.getElementById('dialog-replies'),
      dialogInput: document.getElementById('dialog-input'),
      dialogSend: document.getElementById('dialog-send'),
      dialogClose: document.getElementById('dialog-close'),
      fadeOverlay: document.getElementById('fade-overlay'),
      rotateBanner: document.getElementById('rotate-banner'),
      btnDismissRotate: document.getElementById('btn-dismiss-rotate'),
    };

    this.radarCtx = this.el.radar.getContext('2d');
    this.steerL = false;
    this.steerR = false;
    this.gasDown = false;
    this.brakeDown = false;
    this.handbrakeDown = false;
    this.dialogueOpen = false;
    this.paused = false;

    // Dirty-check cache to prevent redundant DOM mutations per frame
    this._cache = {
      cash: null,
      district: null,
      hp: null,
      stamina: null,
      speed: null,
      fps: null,
      missionKey: null,
      missionDist: null,
      actionKey: null,
    };

    this.bindControls();
  }

  resetAllInputs() {
    this.joyTouchId = null;
    this.camTouchId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this.jumpPressed = false;
    this.steerL = false;
    this.steerR = false;
    this.gasDown = false;
    this.brakeDown = false;
    this.handbrakeDown = false;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;
    this.keys.clear();

    // Snap joystick back to its resting CSS coordinates
    this.el.joyBase.classList.remove('active');
    this.el.joyBase.style.left = '';
    this.el.joyBase.style.top = '';
    this.el.joyKnob.style.transform = 'translate(-50%, -50%)';

    document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  bindControls() {
    // --- Virtual Floating Joystick (Left Zone) ---
    const jz = this.el.joyZone;
    const maxR = 44;

    jz.addEventListener('pointerdown', (e) => {
      if (this.joyTouchId !== null) return;
      this.cb.onFirstGesture?.();
      this.joyTouchId = e.pointerId;
      jz.setPointerCapture(e.pointerId);
      const rect = jz.getBoundingClientRect();
      this.joyOrigin = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.el.joyBase.style.left = `${this.joyOrigin.x}px`;
      this.el.joyBase.style.top = `${this.joyOrigin.y}px`;
      this.el.joyBase.classList.add('active');
      this.el.joyKnob.style.transform = 'translate(-50%, -50%)';
    });

    jz.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyTouchId) return;
      const rect = jz.getBoundingClientRect();
      const dx = (e.clientX - rect.left) - this.joyOrigin.x;
      const dy = (e.clientY - rect.top) - this.joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const nx = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
      const ny = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;
      this.moveX = nx;
      this.moveY = ny;
      this.el.joyKnob.style.transform = `translate(calc(-50% + ${nx * maxR}px), calc(-50% + ${ny * maxR}px))`;
    });

    const resetJoy = (e) => {
      if (e.pointerId !== this.joyTouchId) return;
      this.joyTouchId = null;
      this.moveX = 0;
      this.moveY = 0;
      this.el.joyBase.classList.remove('active');
      this.el.joyBase.style.left = '';
      this.el.joyBase.style.top = '';
      this.el.joyKnob.style.transform = 'translate(-50%, -50%)';
    };
    jz.addEventListener('pointerup', resetJoy);
    jz.addEventListener('pointercancel', resetJoy);

    // --- Camera Look Drag Zone ---
    const cz = this.el.camZone;
    cz.addEventListener('pointerdown', (e) => {
      this.cb.onFirstGesture?.();
      this.camTouchId = e.pointerId;
      this.camLast = { x: e.clientX, y: e.clientY };
      cz.setPointerCapture(e.pointerId);
    });
    cz.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.camTouchId) return;
      const dx = e.clientX - this.camLast.x;
      const dy = e.clientY - this.camLast.y;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.camDeltaYaw -= dx * 0.0062;
      this.camDeltaPitch += dy * 0.0042;
    });
    const endCam = (e) => { if (e.pointerId === this.camTouchId) this.camTouchId = null; };
    cz.addEventListener('pointerup', endCam);
    cz.addEventListener('pointercancel', endCam);

    // --- Holdable Mobile Buttons ---
    const bindHold = (el, onDown, onUp) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.cb.onFirstGesture?.();
        el.classList.add('pressed');
        onDown();
      });
      const up = (e) => {
        e.preventDefault();
        el.classList.remove('pressed');
        onUp();
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };

    bindHold(this.el.btnSprint, () => { this.sprint = true; }, () => { this.sprint = false; });
    bindHold(this.el.btnJump, () => { this.jumpPressed = true; }, () => {});
    bindHold(this.el.btnSteerL, () => { this.steerL = true; }, () => { this.steerL = false; });
    bindHold(this.el.btnSteerR, () => { this.steerR = true; }, () => { this.steerR = false; });
    bindHold(this.el.btnGas, () => { this.gasDown = true; }, () => { this.gasDown = false; });
    bindHold(this.el.btnBrake, () => { this.brakeDown = true; }, () => { this.brakeDown = false; });
    bindHold(this.el.btnHandbrake, () => { this.handbrakeDown = true; }, () => { this.handbrakeDown = false; });

    this.el.btnAction.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onFirstGesture?.();
      this.cb.onAction?.();
    });
    this.el.btnExitCar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onAction?.();
    });
    this.el.btnHorn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onHorn?.();
    });
    this.el.btnLights.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const on = this.cb.onLights?.();
      this.el.btnLights.classList.toggle('lit', Boolean(on));
    });

    this.el.btnMissionQuick.addEventListener('click', () => {
      this.cb.onFirstGesture?.();
      this.cb.onQuickMission?.();
    });

    this.el.btnPause.addEventListener('click', () => this.togglePause(true));
    this.el.btnResume.addEventListener('click', () => this.togglePause(false));
    this.el.btnMute.addEventListener('click', () => {
      const muted = this.cb.onToggleMute?.();
      this.el.btnMute.textContent = muted ? 'Suara: Mati' : 'Suara: Aktif';
    });

    document.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quality');
        document.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onQuality?.(q);
      });
    });

    document.querySelectorAll('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = Number(btn.getAttribute('data-time'));
        document.querySelectorAll('[data-time]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onTimeJump?.(h);
      });
    });

    this.el.dialogClose.addEventListener('click', () => this.closeDialogue());
    const sendChat = () => {
      const txt = this.el.dialogInput.value.trim();
      if (!txt) return;
      this.el.dialogInput.value = '';
      this.cb.onDialogueReply?.(txt);
    };
    this.el.dialogSend.addEventListener('click', sendChat);
    this.el.dialogInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') sendChat();
    });

    this.el.btnDismissRotate.addEventListener('click', () => {
      this.el.rotateBanner.classList.add('dismissed');
    });

    // Clear stuck inputs when tab loses focus
    window.addEventListener('blur', () => this.resetAllInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAllInputs();
    });

    // Desktop Keyboard fallback
    window.addEventListener('keydown', (e) => {
      if (document.activeElement === this.el.dialogInput) return;
      this.cb.onFirstGesture?.();
      const k = e.code;
      const ch = (e.key || '').toLowerCase();
      this.keys.add(k);
      if (k === 'Space' || ch === ' ') this.jumpPressed = true;
      if (k === 'KeyF' || k === 'KeyE' || ch === 'f' || ch === 'e') this.cb.onAction?.();
      if (k === 'KeyH' || ch === 'h') this.cb.onHorn?.();
      if (k === 'KeyL' || ch === 'l') {
        const on = this.cb.onLights?.();
        this.el.btnLights.classList.toggle('lit', Boolean(on));
      }
      if (k === 'KeyM' || ch === 'm') this.cb.onQuickMission?.();
      if (k === 'Escape' || ch === 'escape') {
        if (this.dialogueOpen) this.closeDialogue();
        else this.togglePause(!this.paused);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  togglePause(open) {
    this.paused = open;
    this.resetAllInputs();
    this.el.pauseModal.classList.toggle('hidden', !open);
    if (open) this.cb.onPauseChange?.(true);
    else this.cb.onPauseChange?.(false);
  }

  pollInputs() {
    // Combine touch + keyboard cleanly
    let fx = this.moveX;
    let fy = this.moveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fy += 1;
    const len = Math.hypot(fx, fy);
    if (len > 1) { fx /= len; fy /= len; }

    const throttle = (this.gasDown || this.keys.has('KeyW') || this.keys.has('ArrowUp')) ? 1 : 0;
    const brake = (this.brakeDown || this.keys.has('KeyS') || this.keys.has('ArrowDown')) ? 1 : 0;
    let steer = 0;
    if (this.steerL || this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.steerR || this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    if (Math.abs(this.moveX) > 0.15) steer = this.moveX;

    const jump = this.jumpPressed;
    this.jumpPressed = false;
    const dYaw = this.camDeltaYaw;
    const dPitch = this.camDeltaPitch;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;

    return {
      moveX: fx,
      moveY: fy,
      sprint: this.sprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jump,
      throttle,
      brake,
      steer,
      handbrake: this.handbrakeDown || this.keys.has('Space'),
      dYaw,
      dPitch,
    };
  }

  setDrivingMode(isDriving, carName = '') {
    this.resetAllInputs();
    this.el.footControls.classList.toggle('hidden', isDriving);
    this.el.driveControls.classList.toggle('hidden', !isDriving);
    if (isDriving) this.el.carName.textContent = carName.toUpperCase();
  }

  setContextAction(action) {
    const key = action ? `${action.kind}:${action.shortLabel}` : 'none';
    if (this._cache.actionKey === key) return;
    this._cache.actionKey = key;

    if (!action) {
      this.el.btnAction.classList.add('inactive');
      this.el.actionLabel.textContent = 'AKSI';
      return;
    }
    this.el.btnAction.classList.remove('inactive');
    this.el.actionLabel.textContent = action.shortLabel;
    const icons = {
      car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5zM7.5 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm9 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>',
      door: '<path d="M5 21V3h11v18H5zm9-9.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM19 21h2V7h-2v14z"/>',
      npc: '<path d="M4 5h16v10H8l-4 4V5z"/>',
      prop: '<path d="M12 2l3 7h7l-5.5 4.5 2 7-6.5-4.5L5.5 20.5l2-7L2 9h7l3-7z"/>',
    };
    this.el.actionIcon.innerHTML = icons[action.kind] || icons.prop;
  }

  updateStats({ cash, district, hp, stamina, speedKmh, fps }) {
    if (this._cache.cash !== cash) {
      this._cache.cash = cash;
      this.el.cash.textContent = `Rp${Math.round(cash).toLocaleString('id-ID')}`;
    }
    if (this._cache.district !== district) {
      this._cache.district = district;
      this.el.district.textContent = district;
    }
    const rHp = Math.round(Math.max(0, Math.min(100, hp)));
    if (this._cache.hp !== rHp) {
      this._cache.hp = rHp;
      this.el.hpBar.style.width = `${rHp}%`;
    }
    const rSt = Math.round(Math.max(0, Math.min(100, stamina)));
    if (this._cache.stamina !== rSt) {
      this._cache.stamina = rSt;
      this.el.staminaBar.style.width = `${rSt}%`;
    }
    const rSpd = Math.round(speedKmh);
    if (this._cache.speed !== rSpd) {
      this._cache.speed = rSpd;
      this.el.speedo.textContent = String(rSpd).padStart(2, '0');
    }
    if (fps !== undefined && this._cache.fps !== fps) {
      this._cache.fps = fps;
      this.el.fpsVal.textContent = `${fps} FPS`;
    }
  }

  updateMissionBanner(mission, step, distMeters, timeLeft) {
    if (!mission || !step) {
      if (this._cache.missionKey !== 'none') {
        this._cache.missionKey = 'none';
        this.el.missionBanner.classList.add('hidden');
        this.el.btnMissionQuick.classList.remove('hidden');
      }
      return;
    }
    const timerSec = timeLeft > 0 ? Math.ceil(timeLeft) : 0;
    const mKey = `${mission.id}:${step.label}:${timerSec}`;
    if (this._cache.missionKey !== mKey) {
      this._cache.missionKey = mKey;
      this.el.missionBanner.classList.remove('hidden');
      this.el.btnMissionQuick.classList.add('hidden');
      const timerTxt = timerSec > 0 ? ` · ${timerSec}d` : '';
      this.el.missionTitle.textContent = `${mission.title}${timerTxt}`;
      this.el.missionSub.textContent = step.label;
    }
    const rDist = Math.round(distMeters);
    if (this._cache.missionDist !== rDist) {
      this._cache.missionDist = rDist;
      this.el.missionDist.textContent = `${rDist}m`;
    }
  }

  showToast(title, sub) {
    this.el.toastTitle.textContent = title;
    this.el.toastSub.textContent = sub;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), 3600);
  }

  async playFade(midAction) {
    this.resetAllInputs();
    this.el.fadeOverlay.classList.add('active');
    await new Promise((r) => setTimeout(r, 240));
    try {
      await midAction();
    } finally {
      await new Promise((r) => setTimeout(r, 120));
      this.el.fadeOverlay.classList.remove('active');
    }
  }

  openDialogue(npc, text, replies) {
    this.dialogueOpen = true;
    this.resetAllInputs();
    this.el.dialogName.textContent = npc.name;
    this.el.dialogRole.textContent = npc.role;
    this.el.dialogBody.textContent = text;
    this.el.dialogReplies.innerHTML = '';
    for (const r of replies) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'reply-chip';
      b.textContent = r;
      b.onclick = () => this.cb.onDialogueReply?.(r);
      this.el.dialogReplies.appendChild(b);
    }
    this.el.dialogPanel.classList.remove('hidden');
  }

  updateDialogueText(text) {
    this.el.dialogBody.textContent = text;
  }

  closeDialogue() {
    this.dialogueOpen = false;
    this.el.dialogPanel.classList.add('hidden');
    this.cb.onDialogueClose?.();
  }

  /**
   * Renders crisp GTA-style rotating 2D radar minimap!
   */
  drawRadar({ playerX, playerZ, camYaw, mapBuildings, doors, vehicles, npcs, missionStep, isInside }) {
    const ctx = this.radarCtx;
    const w = this.el.radar.width;
    const h = this.el.radar.height;
    const cx = w / 2, cy = h / 2;
    const scale = 1.15; // px per meter

    ctx.clearRect(0, 0, w, h);

    if (isInside) {
      ctx.fillStyle = '#25211e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, w - 48, h - 48);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Grass base
    ctx.fillStyle = '#2e4a38';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // Rotate world so camera-forward always points UP on radar
    ctx.rotate(camYaw);

    const toLocal = (wx, wz) => [(wx - playerX) * scale, (wz - playerZ) * scale];

    // Ocean band south of z=108
    const [, beachY] = toLocal(0, 96);
    ctx.fillStyle = '#d4b47c';
    ctx.fillRect(-350, beachY, 700, 16 * scale);
    ctx.fillStyle = '#1b7ca6';
    ctx.fillRect(-350, beachY + 14 * scale, 700, 260);

    // Road avenues
    ctx.fillStyle = '#1d2229';
    for (const rx of ROAD_COORDS) {
      const [lx] = toLocal(rx, 0);
      ctx.fillRect(lx - (ROAD_WIDTH * scale) / 2, -260, ROAD_WIDTH * scale, 520);
    }
    for (const rz of ROAD_COORDS) {
      const [, lz] = toLocal(0, rz);
      ctx.fillRect(-260, lz - (ROAD_WIDTH * scale) / 2, 520, ROAD_WIDTH * scale);
    }

    // Building footprints
    for (const b of mapBuildings) {
      const [bx, bz] = toLocal(b.x, b.z);
      ctx.fillStyle = '#57606b';
      ctx.fillRect(bx - (b.w * scale) / 2, bz - (b.d * scale) / 2, b.w * scale, b.d * scale);
    }

    // Vehicles (subtle silver dots)
    ctx.fillStyle = '#cbd5e1';
    for (const v of vehicles) {
      const [vx, vz] = toLocal(v.x, v.z);
      ctx.fillRect(vx - 2.2, vz - 2.2, 4.4, 4.4);
    }

    // Named NPC blips (emerald dots)
    for (const n of npcs) {
      if (!n.isNamed) continue;
      const [nx, nz] = toLocal(n.x, n.z);
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(nx, nz, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enterable doors (sky blue / amber squares)
    for (const d of doors) {
      const [dx, dz] = toLocal(d.x, d.z);
      ctx.fillStyle = d.id === 'safehouse' ? '#38bdf8' : d.id === 'cafe' ? '#f59e0b' : '#34d399';
      ctx.beginPath();
      ctx.arc(dx, dz, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();

    // Mission blip (clamped to radar edge if far!)
    if (missionStep) {
      const dx = (missionStep.x - playerX) * scale;
      const dz = (missionStep.z - playerZ) * scale;
      const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
      let rx = dx * cos - dz * sin;
      let ry = dx * sin + dz * cos;
      const maxEdge = w * 0.44;
      const d = Math.hypot(rx, ry);
      if (d > maxEdge) { rx = (rx / d) * maxEdge; ry = (ry / d) * maxEdge; }
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx + rx, cy + ry, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // North indicator on rim
    const nAng = camYaw - Math.PI / 2;
    const nx = cx + Math.cos(nAng) * (w * 0.43);
    const ny = cy + Math.sin(nAng) * (h * 0.43);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    // Player chevron in center
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6.5);
    ctx.lineTo(cx + 5.2, cy + 5.2);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 5.2, cy + 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
