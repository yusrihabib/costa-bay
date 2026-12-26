import * as THREE from 'three';

const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _tmpQuat = new THREE.Quaternion();
const _tmpQuat2 = new THREE.Quaternion();
const _tmpAxis = new THREE.Vector3();

function normBoneName(name) {
  return (name || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

/**
 * Axis-invariant procedural skeletal animator for Quaternius humanoid GLBs.
 * Normalizes bone names (handling GLTFLoader's dot-stripping e.g. UpperArm.L -> UpperArmL)
 * and converts character-space rotations into each bone's parent space.
 */
export class CharacterRig {
  constructor(root) {
    this.root = root;
    this.bones = {};
    this.restQuat = {};
    this.parentInvWorld = {};
    this.phase = Math.random() * Math.PI * 2;
    this.blendSpeed = 0;

    root.updateMatrixWorld(true);
    const rootWorldQuat = new THREE.Quaternion();
    root.getWorldQuaternion(rootWorldQuat);

    const targets = {
      hips: 'Hips',
      torso: 'Torso',
      chest: 'Chest',
      head: 'Head',
      upperarml: 'UpperArm.L',
      lowerarml: 'LowerArm.L',
      upperarmr: 'UpperArm.R',
      lowerarmr: 'LowerArm.R',
      upperlegl: 'UpperLeg.L',
      lowerlegl: 'LowerLeg.L',
      upperlegr: 'UpperLeg.R',
      lowerlegr: 'LowerLeg.R',
    };

    root.traverse((obj) => {
      const key = targets[normBoneName(obj.name)];
      if (!key || this.bones[key]) return;
      this.bones[key] = obj;
      this.restQuat[key] = obj.quaternion.clone();
      const pw = new THREE.Quaternion();
      if (obj.parent) obj.parent.getWorldQuaternion(pw);
      this.parentInvWorld[key] = pw.invert().multiply(rootWorldQuat);
    });

    this.hipsRestY = this.bones.Hips ? this.bones.Hips.position.y : 0;
    // Immediately apply relaxed standing pose on frame 0 (never render T-pose)
    this.update(0.016, { speed: 0 });
  }

  rotateBone(name, rotX = 0, rotY = 0, rotZ = 0) {
    const bone = this.bones[name];
    if (!bone) return;
    const pInv = this.parentInvWorld[name];
    bone.quaternion.copy(this.restQuat[name]);

    if (rotZ !== 0) {
      _tmpAxis.copy(_axisZ).applyQuaternion(pInv).normalize();
      _tmpQuat.setFromAxisAngle(_tmpAxis, rotZ);
      bone.quaternion.premultiply(_tmpQuat);
    }
    if (rotX !== 0) {
      _tmpAxis.copy(_axisX).applyQuaternion(pInv).normalize();
      _tmpQuat.setFromAxisAngle(_tmpAxis, rotX);
      bone.quaternion.premultiply(_tmpQuat);
    }
    if (rotY !== 0) {
      _tmpAxis.copy(_axisY).applyQuaternion(pInv).normalize();
      _tmpQuat2.setFromAxisAngle(_tmpAxis, rotY);
      bone.quaternion.premultiply(_tmpQuat2);
    }
  }

  update(dt, { speed = 0, maxSpeed = 7.5, movedDist = null, airborne = false, talking = false } = {}) {
    const normSpeed = Math.min(1, speed / Math.max(0.1, maxSpeed));
    this.blendSpeed += (normSpeed - this.blendSpeed) * Math.min(1, dt * 12);

    if (movedDist !== null && speed > 0.25 && !airborne) {
      // Tie limb phase tightly to actual meters walked (~1.45m per full cycle)
      this.phase += movedDist * 4.35;
    } else {
      const freq = 2.4 + this.blendSpeed * 4.5;
      this.phase += dt * freq;
    }

    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    const move = this.blendSpeed;

    // Lower arms cleanly down from T-pose (~74 deg)
    const armDown = 1.28;

    if (airborne) {
      this.rotateBone('Hips', 0.12, 0, 0);
      this.rotateBone('Torso', 0.1, 0, 0);
      this.rotateBone('Head', -0.06, 0, 0);
      this.rotateBone('UpperArm.L', -0.35, 0, -0.82);
      this.rotateBone('LowerArm.L', -0.45, 0, 0);
      this.rotateBone('UpperArm.R', -0.35, 0, 0.82);
      this.rotateBone('LowerArm.R', -0.45, 0, 0);
      this.rotateBone('UpperLeg.L', -0.42, 0, 0);
      this.rotateBone('LowerLeg.L', 0.62, 0, 0);
      this.rotateBone('UpperLeg.R', 0.18, 0, 0);
      this.rotateBone('LowerLeg.R', 0.32, 0, 0);
      return;
    }

    const stride = move * 0.66;
    const armSwing = move * 0.58;
    const idleBreath = Math.sin(this.phase * 0.5) * 0.028 * (1 - move);

    this.rotateBone('Hips', move * 0.07, -s * move * 0.06, c * move * 0.02);
    this.rotateBone('Torso', move * 0.09 + idleBreath, s * move * 0.07, 0);
    this.rotateBone('Chest', idleBreath * 0.7, 0, 0);
    this.rotateBone('Head', -move * 0.05 + (talking ? Math.sin(this.phase * 1.3) * 0.06 : 0), talking ? Math.cos(this.phase * 0.7) * 0.12 : 0, 0);

    // Arms relaxed at sides + smooth opposite walk/run swing
    const talkGest = talking ? Math.sin(this.phase * 1.4) * 0.22 : 0;
    this.rotateBone('UpperArm.L', s * armSwing, 0, -armDown + move * 0.1);
    this.rotateBone('LowerArm.L', -0.16 - Math.max(0, -s) * move * 0.52, 0, 0);

    this.rotateBone('UpperArm.R', -s * armSwing - (talking ? 0.35 : 0), 0, armDown - move * 0.1 - talkGest * 0.35);
    this.rotateBone('LowerArm.R', -0.16 - Math.max(0, s) * move * 0.52 - (talking ? 0.45 + talkGest : 0), 0, 0);

    // Legs natural stride + knee bend
    this.rotateBone('UpperLeg.L', -s * stride, 0, 0);
    this.rotateBone('LowerLeg.L', Math.max(0, s) * move * 0.8 + 0.03, 0, 0);

    this.rotateBone('UpperLeg.R', s * stride, 0, 0);
    this.rotateBone('LowerLeg.R', Math.max(0, -s) * move * 0.8 + 0.03, 0, 0);

    if (this.bones.Hips) {
      this.bones.Hips.position.y = this.hipsRestY + Math.abs(s) * move * 0.00045;
    }
  }
}
