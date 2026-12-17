import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export interface LanternAnchorRef {
  x: number; // normalized [0..1], 0 = left, 1 = right
  y: number; // normalized [0..1], 0 = bottom, 1 = top (WebGL UV)
}

interface OceanShaderCanvasProps {
  isVisible: boolean;
  isMobile: boolean;
  reducedMotion: boolean;
  lanternAnchorRef: React.MutableRefObject<LanternAnchorRef>;
}

const _vec2A = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const OceanShaderCanvas: React.FC<OceanShaderCanvasProps> = ({
  isVisible,
  isMobile,
  reducedMotion,
  lanternAnchorRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(isVisible);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    visibleRef.current = isVisible;
  }, [isVisible]);

  useEffect(() => {
    if (reducedMotion) return;
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2),
    );
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 2;

    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    renderer.setSize(width, height, false);

    // 1. Full-viewport WebGL Ocean + Volumetric Beam Reflection Shader
    const uniforms = {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(width, height) },
      uLanternPos: { value: new THREE.Vector2(lanternAnchorRef.current.x, lanternAnchorRef.current.y) },
      uBeamAngle: { value: 0.18 },
      uLanternIntensity: { value: 1.0 },
      uIsMobile: { value: isMobile ? 1.0 : 0.0 },
    };

    const backdropMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform vec2 uResolution;
        uniform vec2 uLanternPos;
        uniform float uBeamAngle;
        uniform float uLanternIntensity;
        uniform float uIsMobile;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float aspect = uResolution.x / max(1.0, uResolution.y);
          vec2 p = vec2((vUv.x - uLanternPos.x) * aspect, vUv.y - uLanternPos.y);

          // Volumetric golden lighthouse beam fanning leftward & slightly upward from lantern
          vec2 baseDir = normalize(vec2(-0.95, 0.24 + sin(uBeamAngle) * 0.08));
          float proj = dot(p, baseDir);
          float dist = length(p);
          float perp = abs(p.x * (-baseDir.y) + p.y * baseDir.x);
          float halfWidth = 0.032 + max(0.0, proj) * (uIsMobile > 0.5 ? 0.32 : 0.26);

          float beamCone = smoothstep(halfWidth * 1.35, 0.0, perp) * smoothstep(0.0, 0.1, proj);
          float rayRipple = 0.8 + 0.2 * sin(atan(p.y, p.x + 0.0001) * 28.0 + uTime * 0.55);
          float beamFade = exp(-max(0.0, proj) * 1.05);
          float lanternHalo = exp(-dist * 5.2) * 0.72;
          float beamStrength = (beamCone * beamFade * rayRipple * 0.44 + lanternHalo) * uLanternIntensity;

          // Subtle dust sparkle modulated inside beam
          float dustNoise = noise(vUv * vec2(32.0, 18.0) + vec2(-uTime * 0.08, uTime * 0.05));
          beamStrength += beamCone * beamFade * smoothstep(0.76, 0.98, dustNoise) * 0.22 * uLanternIntensity;

          vec3 beamCol = mix(vec3(0.96, 0.46, 0.06), vec3(1.0, 0.85, 0.36), clamp(beamStrength * 1.4, 0.0, 1.0));

          // Ocean Horizon + Animated Water Reflection Band (lower 32% of screen)
          float horizon = mix(0.29, 0.31, sin(vUv.x * 5.0 + uTime * 0.4) * 0.015 + 0.5);
          float inWater = smoothstep(horizon + 0.04, horizon - 0.03, vUv.y);

          float depthT = clamp((horizon - vUv.y) / max(0.01, horizon), 0.0, 1.0);
          float w1 = sin(vUv.x * 26.0 + uTime * 1.35 + depthT * 8.0) * 0.5 + 0.5;
          float w2 = cos(vUv.x * 44.0 - uTime * 1.85 + depthT * 14.0) * 0.5 + 0.5;
          float crest = smoothstep(0.56, 0.95, w1 * 0.55 + w2 * 0.45);

          // Golden specular shimmer path beneath lighthouse + sweeping beam reflection
          float shimmerX = uLanternPos.x - 0.14 + sin(uBeamAngle) * 0.16;
          float pathWidth = mix(0.07, 0.28, depthT);
          float specDx = (vUv.x - shimmerX) / max(0.001, pathWidth);
          float specBand = exp(-(specDx * specDx));
          float nRip = noise(vec2(vUv.x * 38.0 + uTime * 0.4, depthT * 18.0 - uTime * 0.85));
          float goldGlint = specBand * crest * smoothstep(0.35, 0.82, nRip) * uLanternIntensity;

          vec3 deepSea = mix(vec3(0.01, 0.11, 0.19), vec3(0.03, 0.24, 0.35), crest * 0.65);
          vec3 crimsonSkyReflect = vec3(0.32, 0.04, 0.04) * (1.0 - depthT) * 0.38;
          vec3 goldReflect = vec3(1.0, 0.78, 0.28) * goldGlint * 1.15;

          vec3 waterCol = deepSea + crimsonSkyReflect + goldReflect;
          float waterAlpha = inWater * mix(0.58, 0.86, depthT);

          vec3 finalCol = beamCol * beamStrength + waterCol * waterAlpha;
          float finalAlpha = clamp(beamStrength * 0.88 + waterAlpha, 0.0, 0.95);

          gl_FragColor = vec4(finalCol, finalAlpha);
        }
      `,
    });

    const backdropGeo = new THREE.PlaneGeometry(2, 2);
    const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    backdropMesh.renderOrder = 1;
    scene.add(backdropMesh);

    // 2. Real-time Golden Dust, Embers & Sparkle Particles (THREE.Points)
    const particleCount = isMobile ? 42 : 115;
    const positions = new Float32Array(particleCount * 3);
    const scales = new Float32Array(particleCount);
    const phases = new Float32Array(particleCount);
    const speeds = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() * 2 - 1);
      positions[i * 3 + 1] = (Math.random() * 1.9 - 0.92);
      positions[i * 3 + 2] = Math.random() * 0.5;
      scales[i] = 0.5 + Math.random() * 1.75;
      phases[i] = Math.random() * Math.PI * 2;
      speeds[i] = 0.35 + Math.random() * 0.85;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    pGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

    const pMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uPixelRatio: { value: renderer.getPixelRatio() },
        uIntensity: uniforms.uLanternIntensity,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aScale;
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          vec3 pos = position;
          float t = uTime * aSpeed + aPhase;
          pos.y = mod(pos.y + 1.0 + t * 0.055, 2.0) - 1.0;
          pos.x += sin(t * 0.75 + pos.y * 2.5) * 0.045;

          float twinkle = 0.45 + 0.55 * sin(t * 2.1 + aPhase * 3.0);
          float edgeFade = smoothstep(-0.98, -0.7, pos.y) * smoothstep(0.98, 0.72, pos.y);
          vAlpha = twinkle * edgeFade;
          vSparkle = smoothstep(0.78, 1.0, twinkle);

          gl_Position = vec4(pos.xy, 0.0, 1.0);
          gl_PointSize = max(3.0, aScale * 6.5) * uPixelRatio * (0.75 + 0.5 * vSparkle);
        }
      `,
      fragmentShader: `
        uniform float uIntensity;
        varying float vAlpha;
        varying float vSparkle;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;

          float core = smoothstep(0.5, 0.02, d);
          // Four-point star sparkle cross for brightest particles
          float crossRay = exp(-abs(uv.x) * 16.0) * exp(-abs(uv.y) * 5.0)
                         + exp(-abs(uv.y) * 16.0) * exp(-abs(uv.x) * 5.0);
          float shape = mix(core * core, max(core * core, crossRay * 0.85), vSparkle);

          vec3 warmGold = vec3(1.0, 0.76, 0.24);
          vec3 whiteGold = vec3(1.0, 0.96, 0.82);
          vec3 col = mix(warmGold, whiteGold, vSparkle * 0.8);

          gl_FragColor = vec4(col, shape * vAlpha * (0.65 + 0.35 * uIntensity));
        }
      `,
    });

    const particleMesh = new THREE.Points(pGeo, pMat);
    particleMesh.renderOrder = 2;
    scene.add(particleMesh);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const handleResize = () => {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      uniforms.uResolution.value.set(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let elapsedTotal = 0;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      if (visibleRef.current) {
        elapsedTotal += delta;
        uniforms.uTime.value = elapsedTotal;
        // Cycle lantern intensity smoothly (5.4s period matching CSS lantern pulse)
        const lanternPhase = (elapsedTotal / 5.4) * Math.PI * 2;
        uniforms.uLanternIntensity.value = 0.72 + 0.34 * Math.sin(lanternPhase - Math.PI * 0.4);
        // Slow continuous beam sweep oscillation
        uniforms.uBeamAngle.value = Math.sin(elapsedTotal * 0.56) * 0.75;
        _vec2A.set(lanternAnchorRef.current.x, lanternAnchorRef.current.y);
        uniforms.uLanternPos.value.copy(_vec2A);

        renderer.render(scene, camera);
      }
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      backdropGeo.dispose();
      backdropMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      if (canvas.parentNode === mount) {
        mount.removeChild(canvas);
      }
    };
  }, [isMobile, reducedMotion, lanternAnchorRef]);

  if (webglFailed || reducedMotion) {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[34%] pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(60,8,8,0) 0%, rgba(7,39,58,0.65) 35%, rgba(2,20,33,0.92) 100%)',
        }}
      />
    );
  }

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-[12]"
    />
  );
};
