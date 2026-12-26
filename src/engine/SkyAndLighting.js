import * as THREE from 'three';

/**
 * Stylized Ultra-HD Tropical Golden-Hour Sky Dome, Lighting Rig, and Animated Ocean.
 * Designed for Vice City / Los Santos coastal warmth with sharp readability on mobile GPUs.
 */
export class SkyAndLighting {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // ACES Filmic tone mapping for crisp, cinematic HDR-like colors
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Warm golden-azure horizon fog (aerial perspective)
    this.outdoorFog = new THREE.FogExp2(0xeec79e, 0.0044);
    this.indoorFog = new THREE.FogExp2(0x2a2320, 0.015);
    scene.fog = this.outdoorFog;

    // Sun direction: warm golden late-afternoon over the southwest ocean
    this.sunDir = new THREE.Vector3(-0.62, 0.34, 0.71).normalize();

    this.createSkyDome();
    this.createLights();
    this.createOcean();
    this.createClouds();
  }

  createSkyDome() {
    const skyGeo = new THREE.SphereGeometry(420, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color(0x1b65cc) },
        uMidSkyColor: { value: new THREE.Color(0x52b7e8) },
        uHorizonColor: { value: new THREE.Color(0xffc082) },
        uGroundGlow: { value: new THREE.Color(0xf0a06b) },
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
        varying vec3 vWorldDir;

        // Lightweight hash noise for soft high-altitude wisps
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

          // Rich 3-band tropical golden-hour gradient
          vec3 sky = mix(uHorizonColor, uMidSkyColor, pow(h, 0.42));
          sky = mix(sky, uZenithColor, pow(h, 1.25));
          if (d.y < 0.0) {
            sky = mix(uHorizonColor, uGroundGlow, clamp(-d.y * 4.0, 0.0, 1.0));
          }

          // Sun Mie glow & crisp solar disc
          float sunAmt = max(dot(d, uSunDir), 0.0);
          sky += vec3(1.0, 0.68, 0.36) * pow(sunAmt, 5.0) * 0.38;
          sky += vec3(1.0, 0.90, 0.72) * pow(sunAmt, 42.0) * 0.55;
          float disc = smoothstep(0.9986, 0.9994, sunAmt);
          sky = mix(sky, vec3(1.0, 0.98, 0.90) * 1.45, disc);

          // Soft sunlit tropical cirrus clouds
          if (d.y > 0.03) {
            vec2 uv = d.xz / (d.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.003);
            float c = fbm(uv);
            float cloudMask = smoothstep(0.56, 0.80, c) * smoothstep(0.03, 0.22, d.y) * (1.0 - smoothstep(0.75, 1.0, d.y));
            vec3 cloudCol = mix(vec3(1.0, 0.95, 0.90), vec3(1.0, 0.78, 0.58), pow(sunAmt, 2.0));
            sky = mix(sky, cloudCol, cloudMask * 0.48);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);
  }

  createLights() {
    // Crisp sky-to-warm-sand hemisphere bounce light
    this.hemiLight = new THREE.HemisphereLight(0x8fd3ff, 0xc99a6b, 0.88);
    this.scene.add(this.hemiLight);

    // Golden-hour sun directional light with follow-player shadow frustum
    this.sunLight = new THREE.DirectionalLight(0xffe7c2, 2.25);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(95);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const frustum = 58;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool sky fill light from opposite side for readable shadow detail
    this.fillLight = new THREE.DirectionalLight(0x7cb8ff, 0.45);
    this.fillLight.position.set(60, 40, -65);
    this.scene.add(this.fillLight);
  }

  createOcean() {
    const geo = new THREE.PlaneGeometry(760, 420, 48, 24);
    geo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uShallow: { value: new THREE.Color(0x28c7c4) },
        uDeep: { value: new THREE.Color(0x0c5c94) },
        uFoam: { value: new THREE.Color(0xf4fbfc) },
        uFogColor: { value: new THREE.Color(0xeec79e) },
        uFogDensity: { value: 0.0044 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.09 + uTime * 1.3) * 0.16 + cos(wp.z * 0.12 - uTime * 1.1) * 0.14;
          wp.y += w;
          vWave = w;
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
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          // Shore sits around z = 112
          float distFromShore = clamp((vWorldPos.z - 108.0) / 110.0, 0.0, 1.0);
          vec3 col = mix(uShallow, uDeep, pow(distFromShore, 0.65));

          // Sun glitter reflection across the golden-hour ocean
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vec3(
            sin(vWorldPos.x * 0.18 + uTime * 1.7) * 0.09,
            1.0,
            cos(vWorldPos.z * 0.22 - uTime * 1.4) * 0.09
          ));
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 90.0);
          col += vec3(1.0, 0.85, 0.56) * spec * 1.1;

          // Animated shoreline foam ripple
          float shoreBand = 1.0 - smoothstep(0.0, 11.0, vWorldPos.z - 108.0);
          float foamLine = smoothstep(0.55, 0.85, sin((vWorldPos.z - 108.0) * 1.4 - uTime * 2.2) * 0.5 + 0.5);
          col = mix(col, uFoam, shoreBand * (0.35 + foamLine * 0.55));

          // Exponential fog blend to match horizon seamlessly
          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.ocean = new THREE.Mesh(geo, this.oceanMat);
    this.ocean.position.set(0, -0.42, 305);
    this.scene.add(this.ocean);
  }

  createClouds() {
    // Soft stylized 3D floating clouds high in the tropical sky
    this.cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfff3e6,
      roughness: 0.95,
      metalness: 0.0,
      emissive: 0xffd1a8,
      emissiveIntensity: 0.18,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const positions = [
      [-110, 62, -95], [40, 68, -120], [130, 58, -50],
      [-145, 56, 30], [95, 64, 80], [-30, 72, 130],
    ];
    for (const [x, y, z] of positions) {
      const c = new THREE.Group();
      c.position.set(x, y, z);
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set((i - 1.5) * 4.5, Math.sin(i * 1.7) * 1.4, Math.cos(i * 2.1) * 2.2);
        m.scale.set(5 + (i % 2) * 3, 2.6 + (i === 1 ? 1.5 : 0), 4.2);
        c.add(m);
      }
      this.cloudGroup.add(c);
    }
    this.scene.add(this.cloudGroup);
  }

  setQuality(preset) {
    const mapSize = preset === 'ultra' ? 2048 : preset === 'balanced' ? 1024 : 512;
    if (this.sunLight.shadow.mapSize.x !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    const maxDpr = preset === 'ultra' ? 2.0 : preset === 'balanced' ? 1.5 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  }

  setIndoorMode(isIndoor) {
    this.skyMesh.visible = !isIndoor;
    this.ocean.visible = !isIndoor;
    this.cloudGroup.visible = !isIndoor;
    this.sunLight.visible = !isIndoor;
    this.fillLight.visible = !isIndoor;
    this.hemiLight.intensity = isIndoor ? 0.55 : 0.88;
    this.scene.fog = isIndoor ? this.indoorFog : this.outdoorFog;
    this.scene.background = isIndoor ? new THREE.Color(0x1f1916) : null;
  }

  update(dt, elapsed, focusPos) {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uTime.value = elapsed;
    if (focusPos && this.skyMesh.visible) {
      this.skyMesh.position.set(focusPos.x, 0, focusPos.z);
      // Keep shadow frustum tightly centered around player for razor-sharp shadows everywhere!
      const snap = 2.0;
      const sx = Math.round(focusPos.x / snap) * snap;
      const sz = Math.round(focusPos.z / snap) * snap;
      this.sunLight.target.position.set(sx, 0, sz);
      this.sunLight.position.set(
        sx + this.sunDir.x * 95,
        this.sunDir.y * 95,
        sz + this.sunDir.z * 95
      );
    }
    for (const c of this.cloudGroup.children) {
      c.position.x += dt * 1.1;
      if (c.position.x > 190) c.position.x = -190;
    }
  }
}
