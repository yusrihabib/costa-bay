import { ROAD_COORDS, ROAD_WIDTH } from '../world/TerrainHeight.js';
import { formatRp, GARAGE_VEHICLES } from '../config/Economy.js';
import { computeRoadRoute } from '../world/RoadRouter.js';

const POI_COLORS = {
  rumah: '#38bdf8',
  masjid: '#22c55e',
  kuliner: '#f59e0b',
  spbu: '#ef4444',
  bengkel: '#a855f7',
  pelabuhan: '#0ea5e9',
  misi: '#fbbf24',
};

/**
 * Handcrafted Indonesian Mobile Landscape HUD:
 * - Top-Left 1:1 HiDPI rotating radar minimap (tap opens Peta Besar)
 * - Bottom-Left strictly Joystick / Steer
 * - Bottom-Right 1-2 dynamic contextual action buttons + pedals/handbrake
 * - Peta Besar with road-following GPS polyline
 * - Explicit action dialogue, Title/Save menu, Garage, Pause/Stats & Credits
 */
export class HudController {
  constructor(callbacks) {
    this.cb = callbacks;

    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this.jumpPressed = false;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;

    this.keys = new Set();
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.camTouchId = null;
    this.camLast = { x: 0, y: 0 };
    this.toastTimer = null;

    this.steerL = false;
    this.steerR = false;
    this.gasDown = false;
    this.brakeDown = false;
    this.handbrakeDown = false;
    this.dialogueOpen = false;
    this.paused = false;
    this.mapOpen = false;
    this.titleOpen = false;
    this.gpsTarget = null; // { x, z, label }
    this.gpsRoute = null;

    this.el = {
      titleScreen: document.getElementById('title-screen'),
      btnContinue: document.getElementById('btn-continue'),
      btnNewGame: document.getElementById('btn-new-game'),
      radarBtn: document.getElementById('radar-btn'),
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
      btnAction2: document.getElementById('btn-action-2'),
      action2Label: document.getElementById('btn-action-2-label'),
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
      btnOpenCredits: document.getElementById('btn-open-credits'),
      creditsModal: document.getElementById('credits-modal'),
      btnCloseCredits: document.getElementById('btn-close-credits'),
      fpsVal: document.getElementById('fps-val'),
      statsRow: document.getElementById('stats-row'),
      dialogPanel: document.getElementById('dialog-panel'),
      dialogName: document.getElementById('dialog-name'),
      dialogRole: document.getElementById('dialog-role'),
      dialogBody: document.getElementById('dialog-body'),
      dialogReplies: document.getElementById('dialog-replies'),
      dialogClose: document.getElementById('dialog-close'),
      bigmapModal: document.getElementById('bigmap-modal'),
      bigmapCanvas: document.getElementById('bigmap-canvas'),
      btnCloseMap: document.getElementById('btn-close-map'),
      garageModal: document.getElementById('garage-modal'),
      garageList: document.getElementById('garage-list'),
      btnCloseGarage: document.getElementById('btn-close-garage'),
      fadeOverlay: document.getElementById('fade-overlay'),
      rotateBanner: document.getElementById('rotate-banner'),
      btnDismissRotate: document.getElementById('btn-dismiss-rotate'),
    };

    this.radarCtx = this.el.radar.getContext('2d');
    this.bigmapCtx = this.el.bigmapCanvas.getContext('2d');
    this.lastMapState = null;

    this._cache = {
      cash: null, district: null, hp: null, stamina: null,
      speed: null, fps: null, stats: null,
      missionKey: null, missionDist: null, actionKey: null, action2Key: null,
    };

    this.syncRadarHiDPI();
    this.bindControls();
  }

  syncRadarHiDPI() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.round((this.el.radarBtn?.clientWidth || 104) * dpr);
    if (size > 0 && (this.el.radar.width !== size || this.el.radar.height !== size)) {
      this.el.radar.width = size;
      this.el.radar.height = size;
    }
  }

  showTitleScreen(hasSave) {
    this.titleOpen = true;
    this.resetAllInputs();
    this.el.titleScreen.classList.remove('hidden');
    this.el.btnContinue.classList.toggle('hidden', !hasSave);
  }

  hideTitleScreen() {
    this.titleOpen = false;
    this.el.titleScreen.classList.add('hidden');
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

    this.el.joyBase.classList.remove('active');
    this.el.joyBase.style.left = '';
    this.el.joyBase.style.top = '';
    this.el.joyKnob.style.transform = 'translate(-50%, -50%)';
    document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  bindControls() {
    this.el.btnContinue.addEventListener('click', () => {
      this.cb.onFirstGesture?.();
      this.cb.onStartGame?.(true);
    });
    this.el.btnNewGame.addEventListener('click', () => {
      this.cb.onFirstGesture?.();
      this.cb.onStartGame?.(false);
    });

    // Virtual floating joystick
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
      this.moveX = 0; this.moveY = 0;
      this.el.joyBase.classList.remove('active');
      this.el.joyBase.style.left = '';
      this.el.joyBase.style.top = '';
      this.el.joyKnob.style.transform = 'translate(-50%, -50%)';
    };
    jz.addEventListener('pointerup', resetJoy);
    jz.addEventListener('pointercancel', resetJoy);

    // Camera look zone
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

    // Holdable buttons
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
      this.cb.onAction?.(0);
    });
    this.el.btnAction2.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onFirstGesture?.();
      this.cb.onAction?.(1);
    });
    this.el.btnExitCar.addEventListener('pointerdown', (e) => { e.preventDefault(); this.cb.onAction?.(0); });
    this.el.btnHorn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.cb.onHorn?.(); });
    this.el.btnLights.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.el.btnLights.classList.toggle('lit', Boolean(this.cb.onLights?.()));
    });

    this.el.btnMissionQuick.addEventListener('click', () => {
      this.cb.onFirstGesture?.();
      this.cb.onQuickMission?.();
    });

    // Big Map GPS
    this.el.radarBtn.addEventListener('click', () => this.toggleBigMap(true));
    this.el.btnCloseMap.addEventListener('click', () => this.toggleBigMap(false));
    this.el.bigmapCanvas.addEventListener('click', (e) => {
      const rect = this.el.bigmapCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = (nx - 0.5) * 230;
      const wz = (ny - 0.5) * 224 + 8;
      this.gpsTarget = { x: wx, z: wz, label: 'Titik GPS' };
      if (this.lastMapState) {
        this.gpsRoute = computeRoadRoute(this.lastMapState.playerX, this.lastMapState.playerZ, wx, wz);
        this.drawBigMap(this.lastMapState);
      }
      this.showToast('GPS DIPASANG', 'Ikuti garis emas di peta & radar!');
    });

    // Garage
    this.el.btnCloseGarage.addEventListener('click', () => this.el.garageModal.classList.add('hidden'));

    // Pause, Settings & Credits
    this.el.btnPause.addEventListener('click', () => this.togglePause(true));
    this.el.btnResume.addEventListener('click', () => this.togglePause(false));
    this.el.btnOpenCredits.addEventListener('click', () => {
      this.el.creditsModal.classList.remove('hidden');
    });
    this.el.btnCloseCredits.addEventListener('click', () => {
      this.el.creditsModal.classList.add('hidden');
    });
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
    this.el.btnDismissRotate.addEventListener('click', () => this.el.rotateBanner.classList.add('dismissed'));

    window.addEventListener('blur', () => this.resetAllInputs());
    window.addEventListener('resize', () => this.syncRadarHiDPI());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetAllInputs(); });

    window.addEventListener('keydown', (e) => {
      if (this.titleOpen) return;
      this.cb.onFirstGesture?.();
      const k = e.code;
      const ch = (e.key || '').toLowerCase();
      this.keys.add(k);
      if (k === 'Space' || ch === ' ') this.jumpPressed = true;
      if (k === 'KeyF' || k === 'KeyE' || ch === 'f' || ch === 'e') this.cb.onAction?.(0);
      if (k === 'KeyG' || ch === 'g') this.cb.onAction?.(1);
      if (k === 'KeyH' || ch === 'h') this.cb.onHorn?.();
      if (k === 'KeyL' || ch === 'l') this.el.btnLights.classList.toggle('lit', Boolean(this.cb.onLights?.()));
      if (k === 'KeyM' || ch === 'm') this.cb.onQuickMission?.();
      if (k === 'KeyP' || k === 'Tab' || ch === 'p') {
        e.preventDefault();
        this.toggleBigMap(!this.mapOpen);
      }
      if (k === 'Escape' || ch === 'escape') {
        if (!this.el.creditsModal.classList.contains('hidden')) this.el.creditsModal.classList.add('hidden');
        else if (!this.el.garageModal.classList.contains('hidden')) this.el.garageModal.classList.add('hidden');
        else if (this.mapOpen) this.toggleBigMap(false);
        else if (this.dialogueOpen) this.closeDialogue();
        else this.togglePause(!this.paused);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  togglePause(open) {
    this.paused = open;
    this.resetAllInputs();
    this.el.pauseModal.classList.toggle('hidden', !open);
    this.cb.onPauseChange?.(open);
  }

  toggleBigMap(open) {
    this.mapOpen = open;
    this.resetAllInputs();
    this.el.bigmapModal.classList.toggle('hidden', !open);
    if (open && this.lastMapState) {
      this.drawBigMap(this.lastMapState);
    }
  }

  openGarage(cash, ownedVehicles, onBuyOrSpawn) {
    this.el.garageList.innerHTML = '';
    for (const v of GARAGE_VEHICLES) {
      const owned = ownedVehicles.includes(v.id);
      const row = document.createElement('div');
      row.className = 'garage-item';
      row.innerHTML = `
        <div>
          <div class="garage-item-title">${v.name}</div>
          <div class="garage-item-desc">${v.desc}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = owned ? 'btn-gold' : 'btn-flat';
      btn.style.flex = '0 0 auto';
      btn.textContent = owned ? 'PAKAI' : formatRp(v.price);
      btn.onclick = () => {
        onBuyOrSpawn(v, owned);
        this.el.garageModal.classList.add('hidden');
      };
      row.appendChild(btn);
      this.el.garageList.appendChild(row);
    }
    this.el.garageModal.classList.remove('hidden');
  }

  pollInputs() {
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
      moveX: fx, moveY: fy,
      sprint: this.sprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jump, throttle, brake, steer,
      handbrake: this.handbrakeDown || this.keys.has('Space'),
      dYaw, dPitch,
    };
  }

  setDrivingMode(isDriving, carName = '') {
    this.resetAllInputs();
    this.el.footControls.classList.toggle('hidden', isDriving);
    this.el.driveControls.classList.toggle('hidden', !isDriving);
    if (isDriving) this.el.carName.textContent = carName.toUpperCase();
  }

  /**
   * Supports 1 or 2 simultaneous contextual action buttons.
   */
  setContextActions(actions = []) {
    const a1 = actions[0] || null;
    const a2 = actions[1] || null;

    const k1 = a1 ? `${a1.kind}:${a1.shortLabel}` : 'none';
    if (this._cache.actionKey !== k1) {
      this._cache.actionKey = k1;
      if (!a1) {
        this.el.btnAction.classList.add('inactive');
        this.el.actionLabel.textContent = 'AKSI';
      } else {
        this.el.btnAction.classList.remove('inactive');
        this.el.actionLabel.textContent = a1.shortLabel;
        const icons = {
          car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5zM7.5 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm9 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>',
          door: '<path d="M5 21V3h11v18H5zm9-9.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM19 21h2V7h-2v14z"/>',
          npc: '<path d="M4 5h16v10H8l-4 4V5z"/>',
          prop: '<path d="M12 2l3 7h7l-5.5 4.5 2 7-6.5-4.5L5.5 20.5l2-7L2 9h7l3-7z"/>',
          service: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
        };
        this.el.actionIcon.innerHTML = icons[a1.kind] || icons.prop;
      }
    }

    const k2 = a2 ? `${a2.kind}:${a2.shortLabel}` : 'none';
    if (this._cache.action2Key !== k2) {
      this._cache.action2Key = k2;
      this.el.btnAction2.classList.toggle('hidden', !a2);
      if (a2) this.el.action2Label.textContent = a2.shortLabel;
    }
  }

  updateStats({ cash, district, hp, stamina, speedKmh, fps, drawCalls, triangles, preset, clock }) {
    if (this._cache.cash !== cash) {
      this._cache.cash = cash;
      this.el.cash.textContent = formatRp(cash);
    }
    const label = clock ? `${clock} · ${district}` : district;
    if (this._cache.district !== label) {
      this._cache.district = label;
      this.el.district.textContent = label;
    }
    const rHp = Math.round(Math.max(0, Math.min(100, hp)));
    if (this._cache.hp !== rHp) { this._cache.hp = rHp; this.el.hpBar.style.width = `${rHp}%`; }
    const rSt = Math.round(Math.max(0, Math.min(100, stamina)));
    if (this._cache.stamina !== rSt) { this._cache.stamina = rSt; this.el.staminaBar.style.width = `${rSt}%`; }
    const rSpd = Math.round(speedKmh);
    if (this._cache.speed !== rSpd) { this._cache.speed = rSpd; this.el.speedo.textContent = String(rSpd).padStart(2, '0'); }
    if (fps !== undefined && this._cache.fps !== fps) {
      this._cache.fps = fps;
      this.el.fpsVal.textContent = `${fps} FPS`;
    }
    if (drawCalls !== undefined && this.paused) {
      const s = `Draw: ${drawCalls} · Segitiga: ${triangles.toLocaleString('id-ID')} · ${preset}`;
      if (this._cache.stats !== s) {
        this._cache.stats = s;
        this.el.statsRow.textContent = s;
      }
    }
  }

  updateMissionBanner(mission, step, distMeters, timeLeft, posLabel = '') {
    if (!mission || !step) {
      if (this._cache.missionKey !== 'none') {
        this._cache.missionKey = 'none';
        this.el.missionBanner.classList.add('hidden');
        this.el.btnMissionQuick.classList.remove('hidden');
      }
      return;
    }
    const timerSec = timeLeft > 0 ? Math.ceil(timeLeft) : 0;
    const mKey = `${mission.id}:${step.label}:${timerSec}:${posLabel}`;
    if (this._cache.missionKey !== mKey) {
      this._cache.missionKey = mKey;
      this.el.missionBanner.classList.remove('hidden');
      this.el.btnMissionQuick.classList.add('hidden');
      const timerTxt = timerSec > 0 ? ` · ${timerSec}d` : '';
      this.el.missionTitle.textContent = `${mission.title}${posLabel ? ' · ' + posLabel : ''}${timerTxt}`;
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
    try { await midAction(); }
    finally {
      await new Promise((r) => setTimeout(r, 120));
      this.el.fadeOverlay.classList.remove('active');
    }
  }

  /**
   * Explicit action-object dialogue (ZERO keyword matching!).
   */
  openDialogue(npc, text, options = []) {
    this.dialogueOpen = true;
    this.resetAllInputs();
    this.el.dialogName.textContent = npc.name;
    this.el.dialogRole.textContent = npc.role;
    this.el.dialogBody.textContent = text;
    this.el.dialogReplies.innerHTML = '';
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'reply-chip';
      b.textContent = opt.label;
      b.onclick = () => this.cb.onDialogueAction?.(opt.action);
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

  drawRadar(mapState) {
    this.lastMapState = mapState;
    const { playerX, playerZ, camYaw, mapBuildings, pois = [], vehicles, missionStep, isInside } = mapState;

    // Auto-compute GPS route to mission target or manual waypoint
    const activeTarget = missionStep || this.gpsTarget;
    if (activeTarget && !isInside) {
      this.gpsRoute = computeRoadRoute(playerX, playerZ, activeTarget.x, activeTarget.z);
    } else {
      this.gpsRoute = null;
    }

    const ctx = this.radarCtx;
    const w = this.el.radar.width;
    const h = this.el.radar.height;
    const cx = w * 0.5, cy = h * 0.5;
    const scale = (w / 104) * 0.85;

    ctx.clearRect(0, 0, w, h);
    if (isInside) {
      ctx.fillStyle = '#25211e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = Math.max(2, w * 0.02);
      ctx.strokeRect(w * 0.18, h * 0.18, w * 0.64, h * 0.64);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx, cy, w * 0.04, 0, Math.PI * 2); ctx.fill();
      return;
    }

    ctx.fillStyle = '#2d4a37';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(camYaw);
    const toL = (wx, wz) => [(wx - playerX) * scale, (wz - playerZ) * scale];

    // Beach & sea
    const [, beachY] = toL(0, 96.6);
    ctx.fillStyle = '#d4b47c';
    ctx.fillRect(-500, beachY, 1000, 14 * scale);
    ctx.fillStyle = '#1b7ca6';
    ctx.fillRect(-500, beachY + 13 * scale, 1000, 400);

    // Roads
    ctx.fillStyle = '#1f252c';
    for (const rx of ROAD_COORDS) {
      const [lx] = toL(rx, 0);
      ctx.fillRect(lx - (ROAD_WIDTH * scale) / 2, -400, ROAD_WIDTH * scale, 800);
    }
    for (const rz of ROAD_COORDS) {
      const [, lz] = toL(0, rz);
      ctx.fillRect(-400, lz - (ROAD_WIDTH * scale) / 2, 800, ROAD_WIDTH * scale);
    }

    // GPS polyline following road network
    if (this.gpsRoute && this.gpsRoute.length > 1) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(3, w * 0.028);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      this.gpsRoute.forEach((p, idx) => {
        const [gx, gz] = toL(p.x, p.z);
        if (idx === 0) ctx.moveTo(gx, gz);
        else ctx.lineTo(gx, gz);
      });
      ctx.stroke();
    }

    // Buildings
    ctx.fillStyle = '#5c6672';
    for (const b of mapBuildings) {
      const [bx, bz] = toL(b.x, b.z);
      ctx.fillRect(bx - (b.w * scale) / 2, bz - (b.d * scale) / 2, b.w * scale, b.d * scale);
    }

    // Vehicles
    ctx.fillStyle = '#cbd5e1';
    for (const v of vehicles) {
      const [vx, vz] = toL(v.x, v.z);
      ctx.fillRect(vx - 2.5, vz - 2.5, 5, 5);
    }

    // POIs
    for (const p of pois) {
      const [px, pz] = toL(p.x, p.z);
      ctx.fillStyle = POI_COLORS[p.kind] || '#38bdf8';
      ctx.beginPath(); ctx.arc(px, pz, Math.max(4, w * 0.032), 0, Math.PI * 2); ctx.fill();
    }

    ctx.restore();

    // Target edge marker
    if (activeTarget) {
      const dx = (activeTarget.x - playerX) * scale;
      const dz = (activeTarget.z - playerZ) * scale;
      const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
      let rx = dx * cos - dz * sin;
      let ry = dx * sin + dz * cos;
      const maxEdge = w * 0.43;
      const d = Math.hypot(rx, ry);
      if (d > maxEdge) { rx = (rx / d) * maxEdge; ry = (ry / d) * maxEdge; }
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(cx + rx, cy + ry, Math.max(5, w * 0.045), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 2; ctx.stroke();
    }

    // Player chevron
    const s = w * 0.06;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.5, w * 0.015);
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s * 0.78, cy + s * 0.8);
    ctx.lineTo(cx, cy + s * 0.35);
    ctx.lineTo(cx - s * 0.78, cy + s * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  drawBigMap(mapState) {
    const ctx = this.bigmapCtx;
    const w = this.el.bigmapCanvas.width;
    const h = this.el.bigmapCanvas.height;
    const toX = (wx) => (wx / 230 + 0.5) * w;
    const toY = (wz) => ((wz - 8) / 224 + 0.5) * h;

    ctx.fillStyle = '#2d4a37';
    ctx.fillRect(0, 0, w, h);

    // Beach & sea
    const by = toY(96.6);
    ctx.fillStyle = '#e0c084';
    ctx.fillRect(0, by, w, toY(110) - by);
    ctx.fillStyle = '#1775a1';
    ctx.fillRect(0, toY(110), w, h - toY(110));

    // Roads
    ctx.fillStyle = '#1f252c';
    const rw = (ROAD_WIDTH / 230) * w;
    for (const rx of ROAD_COORDS) ctx.fillRect(toX(rx) - rw / 2, toY(-92), rw, toY(92) - toY(-92));
    for (const rz of ROAD_COORDS) ctx.fillRect(toX(-92), toY(rz) - rw / 2, toX(92) - toX(-92), rw);

    // GPS Route
    if (this.gpsRoute && this.gpsRoute.length > 1) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      this.gpsRoute.forEach((p, i) => {
        if (i === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      ctx.stroke();
    }

    // District labels
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KAMPUNG MELATI', toX(-56), toY(56));
    ctx.fillText('PANTAI PALMA', toX(0), toY(56));
    ctx.fillText('PELABUHAN BAHARI', toX(56), toY(56));
    ctx.fillText('TAMAN NUSANTARA', toX(-56), toY(0));
    ctx.fillText('ALUN-ALUN', toX(0), toY(0));
    ctx.fillText('PUSAT KOTA', toX(0), toY(-56));

    // POIs
    for (const p of (mapState.pois || [])) {
      ctx.fillStyle = POI_COLORS[p.kind] || '#38bdf8';
      ctx.beginPath(); ctx.arc(toX(p.x), toY(p.z), 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // Mission marker
    if (mapState.missionStep) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(toX(mapState.missionStep.x), toY(mapState.missionStep.z), 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 2; ctx.stroke();
    }

    // Player marker
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(toX(mapState.playerX), toY(mapState.playerZ), 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.stroke();
  }
}
