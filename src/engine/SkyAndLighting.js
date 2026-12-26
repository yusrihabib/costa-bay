import * as THREE from 'three';

const CYCLE_DURATION_SEC = 720; // 12 real minutes for 24 game hours

// Smooth Indonesian tropical day/night keyframes (calibrated for linear -> ACES Filmic -> sRGB)
const KEYFRAMES = [
  {
    hour: 0.0,
    zenith: 0x050b18, mid: 0x0d1b36, horizon: 0x182848, ground: 0x0c1322,
    sunCol: 0x8fb4ff, sunInt: 0.35, hemiSky: 0x2c4875, hemiGnd: 0x151a24, hemiInt: 0.42,
    fillCol: 0x45608a, fillInt: 0.18, envInt: 0.28, exposure: 1.05, night: 1.0,
  },
  {
    hour: 5.5, // Fajar
    zenith: 0x18346e, mid: 0x4f78ad, horizon: 0xe69868, ground: 0x4d3428,
    sunCol: 0xffb878, sunInt: 1.15, hemiSky: 0x829ec4, hemiGnd: 0x4d3d30, hemiInt: 0.62,
    fillCol: 0x6282b8, fillInt: 0.28, envInt: 0.52, exposure: 1.0, night: 0.55,
  },
  {
    hour: 7.5, // Pagi cerah
    zenith: 0x155ac4, mid: 0x4eaef0, horizon: 0xcbe4f5, ground: 0x8ea08d,
    sunCol: 0xfff1d6, sunInt: 2.0, hemiSky: 0xa0dcff, hemiGnd: 0x8c7b60, hemiInt: 0.85,
    fillCol: 0x7cb8ff, fillInt: 0.42, envInt: 0.82, exposure: 0.96, night: 0.0,
  },
  {
    hour: 12.0, // Siang tropis
    zenith: 0x0d52bf, mid: 0x44a6ed, horizon: 0xc4e3f7, ground: 0x8f9d8c,
    sunCol: 0xfff8eb, sunInt: 2.35, hemiSky: 0xb2e4ff, hemiGnd: 0x99886e, hemiInt: 0.92,
    fillCol: 0x8ec4ff, fillInt: 0.46, envInt: 0.9, exposure: 0.94, night: 0.0,
  },
  {
    hour: 16.0, // Sore hangat
    zenith: 0x1956b8, mid: 0x52aae2, horizon: 0xf0c28e, ground: 0x9e7e5c,
    sunCol: 0xffe2b0, sunInt: 2.1, hemiSky: 0x99cff5, hemiGnd: 0x997954, hemiInt: 0.82,
    fillCol: 0x7ab0f2, fillInt: 0.38, envInt: 0.78, exposure: 0.98, night: 0.0,
  },
  {
    hour: 17.75, // Senja / Golden hour
    zenith: 0x1a3570, mid: 0x8a5b75, horizon: 0xf58b4e, ground: 0x6b3e2e,
    sunCol: 0xffa65e, sunInt: 1.75, hemiSky: 0xc48b84, hemiGnd: 0x593d2d, hemiInt: 0.65,
    fillCol: 0x5c75a8, fillInt: 0.3, envInt: 0.58, exposure: 1.02, night: 0.55,
  },
  {
    hour: 19.25, // Malam awal
    zenith: 0x070f24, mid: 0x112242, horizon: 0x203457, ground: 0x101829,
    sunCol: 0x8fb4ff, sunInt: 0.38, hemiSky: 0x33507d, hemiGnd: 0x181f2b, hemiInt: 0.45,
    fillCol: 0x45608a, fillInt: 0.2, envInt: 0.32, exposure: 1.06, night: 1.0,
  },
  {
    hour: 24.0,
    zenith: 0x050b18, mid: 0x0d1b36, horizon: 0x182848, ground: 0x0c1322,
    sunCol: 0x8fb4ff, sunInt: 0.35, hemiSky: 0x2c4875, hemiGnd: 0x151a24, hemiInt: 0.42,
    fillCol: 0x45608a, fillInt: 0.18, envInt: 0.28, exposure: 1.05, night: 1.0,
  },
];

// Pre-allocated scratch objects
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _lightSpacePos = new THREE.Vector3();
const _lightInvMat = new THREE.Matrix4();
const _lightBackMat = new THREE.Matrix4();
const _origin = new THREE.Vector3(0, 0, 0);
const _lightDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function createHaloTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 240, 195, 1)');
  g.addColorStop(0.28, 'rgba(255, 200, 110, 0.62)');
  g.addColorStop(0.65, 'rgba(255, 165, 65, 0.16)');
  g.addColorStop(1, 'rgba(255, 140, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Stylized Ultra-HD Tropical Sky Dome, PMREM Environment Map, Texel-Snapped Shadows,
 * 12-Minute Indonesian Day/Night Cycle, Animated Ocean, and Sprite Night Lamp Halos.
 */
export class SkyAndLighting {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.timeOfDay = 15.2; // Warm tropical afternoon at game start
    this.cycleEnabled = true;
    this.nightFactor = 0;

    this.outdoorFog = new THREE.FogExp2(0xf0c28e, 0.0032);
    this.indoorFog = new THREE.FogExp2(0x28221e, 0.014);
    scene.fog = this.outdoorFog;

    this.sunDir = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
    this.frustumSize = 56;
    this.shadowMapSize = 1024;

    this.createSkyDome();
    this.createLights();
    this.createEnvironmentMap();
    this.createOcean();
    this.createClouds();

    // Shared sprite halo system for night streetlights, warungs & windows (zero per-lamp PointLights!)
    this.haloTex = createHaloTexture();
    this.haloGroup = new THREE.Group();
    this.scene.add(this.haloGroup);
    this.haloMats = [];
    this.emissiveMats = [];

    this.applyTimeOfDay(this.timeOfDay);
  }

  createEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(20, 16, 12);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vD;
        void main() {
          float h = clamp(vD.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 gnd = vec3(0.28, 0.24, 0.19);
          vec3 hor = vec3(0.95, 0.85, 0.72);
          vec3 sky = vec3(0.24, 0.56, 0.92);
          vec3 col = h < 0.5 ? mix(gnd, hor, h * 2.0) : mix(hor, sky, (h - 0.5) * 2.0);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.4) })
    );
    sunOrb.position.set(-10, 8, 10);
    envScene.add(sunOrb);

    this.pmremTarget = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = this.pmremTarget.texture;
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = 0.78;
    }
    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
  }

  createSkyDome() {
    const skyGeo = new THREE.SphereGeometry(1150, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color(0x1956b8) },
        uMidSkyColor: { value: new THREE.Color(0x52aae2) },
        uHorizonColor: { value: new THREE.Color(0xf0c28e) },
        uGroundGlow: { value: new THREE.Color(0x9e7e5c) },
        uNightFactor: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundGlow;
        uniform float uNightFactor;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.55 * noise(p);
          v += 0.30 * noise(p * 2.1 + 3.1);
          v += 0.15 * noise(p * 4.3 + 7.4);
          return v;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);

          vec3 sky = mix(uHorizonColor, uMidSkyColor, pow(h, 0.42));
          sky = mix(sky, uZenithColor, pow(h, 1.2));
          if (d.y < 0.0) {
            sky = mix(uHorizonColor, uGroundGlow, clamp(-d.y * 4.0, 0.0, 1.0));
          }

          // Sun / Moon glow & disc
          float sunAmt = max(dot(d, uSunDir), 0.0);
          vec3 glowCol = mix(vec3(1.0, 0.72, 0.42), vec3(0.55, 0.72, 1.0), uNightFactor);
          sky += glowCol * pow(sunAmt, 5.0) * mix(0.32, 0.18, uNightFactor);
          sky += vec3(1.0, 0.92, 0.76) * pow(sunAmt, 42.0) * mix(0.45, 0.15, uNightFactor);
          float disc = smoothstep(0.9986, 0.9994, sunAmt);
          sky = mix(sky, mix(vec3(1.6, 1.45, 1.1), vec3(0.95, 1.05, 1.25), uNightFactor), disc);

          // Soft tropical stars at night
          if (uNightFactor > 0.15 && d.y > 0.08) {
            float st = hash(floor(d.xz / (d.y + 0.15) * 180.0));
            float star = step(0.9965, st) * smoothstep(0.08, 0.35, d.y) * uNightFactor;
            sky += vec3(0.85, 0.92, 1.0) * star * 0.9;
          }

          // Sunlit cirrus clouds
          if (d.y > 0.03) {
            vec2 uv = d.xz / (d.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.003);
            float c = fbm(uv);
            float cloudMask = smoothstep(0.56, 0.80, c) * smoothstep(0.03, 0.22, d.y) * (1.0 - smoothstep(0.76, 1.0, d.y));
            vec3 cloudDay = mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.78, 0.56), pow(sunAmt, 2.0));
            vec3 cloudCol = mix(cloudDay, vec3(0.18, 0.24, 0.36), uNightFactor);
            sky = mix(sky, cloudCol, cloudMask * mix(0.46, 0.28, uNightFactor));
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);
  }

  createLights() {
    this.hemiLight = new THREE.HemisphereLight(0x99cff5, 0x997954, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe2b0, 2.1);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(95);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 230;
    const f = this.frustumSize;
    this.sunLight.shadow.camera.left = -f;
    this.sunLight.shadow.camera.right = f;
    this.sunLight.shadow.camera.top = f;
    this.sunLight.shadow.camera.bottom = -f;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.045;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0x7ab0f2, 0.38);
    this.fillLight.position.set(60, 40, -65);
    this.scene.add(this.fillLight);
  }

  createOcean() {
    const geo = new THREE.PlaneGeometry(1100, 620, 40, 20);
    geo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uShallow: { value: new THREE.Color(0x20bfc2) },
        uDeep: { value: new THREE.Color(0x0a4d82) },
        uFoam: { value: new THREE.Color(0xeefafa) },
        uFogColor: { value: new THREE.Color(0xf0c28e) },
        uFogDensity: { value: 0.0032 },
        uNightFactor: { value: 0.0 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.09 + uTime * 1.3) * 0.14 + cos(wp.z * 0.12 - uTime * 1.1) * 0.12;
          wp.y += w;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uFoam;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNightFactor;
        varying vec3 vWorldPos;

        void main() {
          float distFromShore = clamp((vWorldPos.z - 109.0) / 120.0, 0.0, 1.0);
          vec3 col = mix(uShallow, uDeep, pow(distFromShore, 0.65));
          col = mix(col, col * vec3(0.24, 0.30, 0.44), uNightFactor);

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vec3(
            sin(vWorldPos.x * 0.18 + uTime * 1.7) * 0.09,
            1.0,
            cos(vWorldPos.z * 0.22 - uTime * 1.4) * 0.09
          ));
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 85.0);
          col += mix(vec3(1.0, 0.86, 0.60), vec3(0.55, 0.72, 1.0), uNightFactor) * spec * 1.15;

          // Visible shoreline foam where sloped sand enters water at z≈110
          float shoreBand = 1.0 - smoothstep(0.0, 7.5, abs(vWorldPos.z - 111.5));
          float foamLine = smoothstep(0.42, 0.78, sin((vWorldPos.z - 109.5) * 1.5 - uTime * 2.2) * 0.5 + 0.5);
          vec3 foamCol = mix(uFoam, vec3(0.45, 0.56, 0.70), uNightFactor);
          col = mix(col, foamCol, shoreBand * (0.38 + foamLine * 0.52));

          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.ocean = new THREE.Mesh(geo, this.oceanMat);
    this.ocean.position.set(0, -0.36, 405);
    this.scene.add(this.ocean);
  }

  createClouds() {
    this.cloudGroup = new THREE.Group();
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfff5ec,
      roughness: 0.96,
      metalness: 0.0,
      emissive: 0xffd1a8,
      emissiveIntensity: 0.12,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const positions = [
      [-140, 68, -120], [50, 74, -145], [160, 64, -60],
      [-170, 62, 30], [115, 70, 95], [-30, 78, 150],
    ];
    for (const [x, y, z] of positions) {
      const c = new THREE.Group();
      c.position.set(x, y, z);
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        m.position.set((i - 1.5) * 4.5, Math.sin(i * 1.7) * 1.4, Math.cos(i * 2.1) * 2.2);
        m.scale.set(5 + (i % 2) * 3, 2.6 + (i === 1 ? 1.5 : 0), 4.2);
        c.add(m);
      }
      this.cloudGroup.add(c);
    }
    this.scene.add(this.cloudGroup);
  }

  /**
   * Register a lightweight night sprite glow halo (no extra PointLight needed!).
   */
  addLampHalo(x, y, z, scale = 3.2, hexColor = 0xffd280) {
    const mat = new THREE.SpriteMaterial({
      map: this.haloTex,
      color: hexColor,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    this.haloGroup.add(sp);
    this.haloMats.push(mat);
    return sp;
  }

  registerEmissiveMaterial(mat, maxIntensity = 1.4) {
    this.emissiveMats.push({ mat, maxIntensity });
  }

  clearLampHalos() {
    while (this.haloGroup.children.length > 0) {
      this.haloGroup.remove(this.haloGroup.children[0]);
    }
    for (const m of this.haloMats) m.dispose();
    this.haloMats.length = 0;
    this.emissiveMats.length = 0;
  }

  getClockString() {
    const h = Math.floor(this.timeOfDay) % 24;
    const m = Math.floor((this.timeOfDay - Math.floor(this.timeOfDay)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  setTimeOfDay(hour) {
    this.timeOfDay = ((hour % 24) + 24) % 24;
    this.applyTimeOfDay(this.timeOfDay);
  }

  applyTimeOfDay(h) {
    let k0 = KEYFRAMES[0], k1 = KEYFRAMES[1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (h >= KEYFRAMES[i].hour && h <= KEYFRAMES[i + 1].hour) {
        k0 = KEYFRAMES[i];
        k1 = KEYFRAMES[i + 1];
        break;
      }
    }
    const t = Math.max(0, Math.min(1, (h - k0.hour) / Math.max(0.001, k1.hour - k0.hour)));
    const lerp = (a, b) => a + (b - a) * t;
    const lerpCol = (target, c1, c2) => {
      _cA.setHex(c1);
      _cB.setHex(c2);
      target.copy(_cA).lerp(_cB, t);
    };

    lerpCol(this.skyMat.uniforms.uZenithColor.value, k0.zenith, k1.zenith);
    lerpCol(this.skyMat.uniforms.uMidSkyColor.value, k0.mid, k1.mid);
    lerpCol(this.skyMat.uniforms.uHorizonColor.value, k0.horizon, k1.horizon);
    lerpCol(this.skyMat.uniforms.uGroundGlow.value, k0.ground, k1.ground);

    // Sync horizon & fog seamlessly
    this.outdoorFog.color.copy(this.skyMat.uniforms.uHorizonColor.value);
    this.oceanMat.uniforms.uFogColor.value.copy(this.skyMat.uniforms.uHorizonColor.value);

    // Sun / Moon elevation arc
    this.nightFactor = lerp(k0.night, k1.night);
    this.skyMat.uniforms.uNightFactor.value = this.nightFactor;
    this.oceanMat.uniforms.uNightFactor.value = this.nightFactor;

    const sunAngle = ((h - 6) / 12) * Math.PI;
    if (this.nightFactor < 0.72) {
      this.sunDir.set(
        -Math.cos(sunAngle) * 0.85,
        Math.max(0.14, Math.sin(sunAngle) * 0.78),
        0.52
      ).normalize();
    } else {
      // Soft high moon angle at night
      this.sunDir.set(0.42, 0.62, -0.66).normalize();
    }
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.oceanMat.uniforms.uSunDir.value.copy(this.sunDir);

    lerpCol(this.sunLight.color, k0.sunCol, k1.sunCol);
    this.sunLight.intensity = lerp(k0.sunInt, k1.sunInt);
    lerpCol(this.hemiLight.color, k0.hemiSky, k1.hemiSky);
    lerpCol(this.hemiLight.groundColor, k0.hemiGnd, k1.hemiGnd);
    this.hemiLight.intensity = lerp(k0.hemiInt, k1.hemiInt);
    lerpCol(this.fillLight.color, k0.fillCol, k1.fillCol);
    this.fillLight.intensity = lerp(k0.fillInt, k1.fillInt);

    this.renderer.toneMappingExposure = lerp(k0.exposure, k1.exposure);
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = lerp(k0.envInt, k1.envInt);
    }

    // Dim clouds softly at night
    this.cloudMat.emissiveIntensity = lerp(0.12, 0.0, this.nightFactor);
    this.cloudMat.color.setHex(0xfff5ec).lerp(_cA.setHex(0x28344c), this.nightFactor);

    // Night lamp halos & emissives
    const haloOp = Math.max(0, (this.nightFactor - 0.15) / 0.85) * 0.75;
    for (let i = 0; i < this.haloMats.length; i++) {
      this.haloMats[i].opacity = haloOp;
    }
    for (let i = 0; i < this.emissiveMats.length; i++) {
      const e = this.emissiveMats[i];
      e.mat.emissiveIntensity = e.maxIntensity * (0.12 + this.nightFactor * 0.88);
    }
  }

  setQuality(preset) {
    const mapSize = preset === 'ultra' ? 2048 : preset === 'balanced' ? 1024 : 512;
    this.shadowMapSize = mapSize;
    this.sunLight.castShadow = preset !== 'battery';
    if (this.sunLight.shadow.mapSize.x !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    const maxDpr = preset === 'ultra' ? 2.0 : preset === 'balanced' ? 1.5 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.autoUpdate = true;
  }

  setIndoorMode(isIndoor) {
    this.skyMesh.visible = !isIndoor;
    this.ocean.visible = !isIndoor;
    this.cloudGroup.visible = !isIndoor;
    this.haloGroup.visible = !isIndoor;
    this.sunLight.visible = !isIndoor;
    this.fillLight.visible = !isIndoor;
    this.hemiLight.intensity = isIndoor ? 0.62 : 0.82;
    this.scene.fog = isIndoor ? this.indoorFog : this.outdoorFog;
    this.scene.background = isIndoor ? new THREE.Color(0x1f1916) : null;
  }

  update(dt, elapsed, focusPos) {
    if (this.cycleEnabled) {
      this.timeOfDay = (this.timeOfDay + (dt * 24) / CYCLE_DURATION_SEC) % 24;
      this.applyTimeOfDay(this.timeOfDay);
    }

    this.skyMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uTime.value = elapsed;

    if (focusPos && this.skyMesh.visible) {
      this.skyMesh.position.set(focusPos.x, 0, focusPos.z);

      // Texel-snapped directional shadow frustum in LIGHT SPACE (eliminates shadow shimmer!)
      _lightDir.copy(this.sunDir);
      _lightInvMat.lookAt(_lightDir, _origin, _up);
      const texelSize = (this.frustumSize * 2) / Math.max(1, this.shadowMapSize);

      _lightSpacePos.set(focusPos.x, 0, focusPos.z).applyMatrix4(_lightInvMat);
      _lightSpacePos.x = Math.round(_lightSpacePos.x / texelSize) * texelSize;
      _lightSpacePos.y = Math.round(_lightSpacePos.y / texelSize) * texelSize;

      _lightBackMat.copy(_lightInvMat).invert();
      _lightSpacePos.applyMatrix4(_lightBackMat);

      this.sunLight.target.position.set(_lightSpacePos.x, 0, _lightSpacePos.z);
      this.sunLight.position.set(
        _lightSpacePos.x + this.sunDir.x * 110,
        this.sunDir.y * 110,
        _lightSpacePos.z + this.sunDir.z * 110
      );
    }

    for (let i = 0; i < this.cloudGroup.children.length; i++) {
      const c = this.cloudGroup.children[i];
      c.position.x += dt * 1.1;
      if (c.position.x > 220) c.position.x = -220;
    }
  }
}
