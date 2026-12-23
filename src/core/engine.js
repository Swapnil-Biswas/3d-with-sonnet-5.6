import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  NoiseEffect,
  SMAAEffect,
  SMAAPreset,
  DepthOfFieldEffect,
  BlendFunction,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { AccumulationPass } from '../photo/accumulation-pass.js';

// Spread the built in 5 tap PCF over more samples so large soft penumbrae stay smooth.
function patchSoftShadows(PCF_SAMPLES) {
  if (PCF_SAMPLES <= 5) return;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const dirStart = chunk.indexOf('shadow = (\n');
  const dirEnd = chunk.indexOf(') * 0.2;', dirStart);
  if (dirStart !== -1 && dirEnd !== -1) {
    THREE.ShaderChunk.shadowmap_pars_fragment =
      chunk.slice(0, dirStart) +
      `shadow = 0.0;
				for ( int i = 0; i < ${PCF_SAMPLES}; i ++ ) {
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${PCF_SAMPLES}, phi ) * radius, shadowCoord.z ) );
				}
				shadow /= ${PCF_SAMPLES}.0;` +
      chunk.slice(dirEnd + ') * 0.2;'.length);
  } else {
    console.warn('Soft shadow patch did not apply (spot/directional).');
  }
  const after = THREE.ShaderChunk.shadowmap_pars_fragment;
  const point = after
    .replace('for ( int i = 0; i < 5; i ++ ) {\n\n\t\t\t\t\tvec2 offset = vogelDiskSample( i, 5, phi );', `for ( int i = 0; i < ${PCF_SAMPLES}; i ++ ) {\n\n\t\t\t\t\tvec2 offset = vogelDiskSample( i, ${PCF_SAMPLES}, phi );`)
    .replace('shadow *= 0.2;', `shadow /= ${PCF_SAMPLES}.0;`);
  if (point === after) console.warn('Soft shadow patch did not apply (point).');
  THREE.ShaderChunk.shadowmap_pars_fragment = point;
}

function detectTier(renderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  if (/(RTX|RX\s?[67]\d{3}|Arc\(TM\) A7|Apple M\d (Pro|Max|Ultra))/i.test(name)) return { tier: 'high', name };
  if (/(GTX|RX\s?5\d{2,3}|Apple M|Iris\(R\) Xe|Arc)/i.test(name)) return { tier: 'medium', name };
  if (/(Intel|UHD|Mali|Adreno|PowerVR|SwiftShader|llvmpipe)/i.test(name)) return { tier: 'low', name };
  return { tier: 'medium', name };
}

// `pixels` caps how many are shaded per frame, so a large window never drowns a small GPU.
const QUALITY = {
  high: { maxDpr: 1.6, minDpr: 1, pixels: 5.2e6, pcf: 14, aoHalf: false, aoMode: 'Medium', shadow: 2048, pointShadow: 1024, msaa: 4, shadowEvery: 1 },
  medium: { maxDpr: 1.25, minDpr: 0.75, pixels: 2.6e6, pcf: 9, aoHalf: true, aoMode: 'Medium', shadow: 1536, pointShadow: 768, msaa: 0, shadowEvery: 1 },
  low: { maxDpr: 1, minDpr: 0.6, pixels: 1.05e6, pcf: 5, aoHalf: true, aoMode: 'Performance', shadow: 1024, pointShadow: 512, msaa: 0, shadowEvery: 4 },
};

export function createEngine(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    powerPreference: 'high-performance',
    antialias: false,
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.38;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  const gpu = detectTier(renderer);
  const forced = new URLSearchParams(location.search).get('quality');
  const tier = QUALITY[forced] ? forced : gpu.tier;
  const quality = { ...QUALITY[tier], tier };
  patchSoftShadows(quality.pcf);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070d');
  const camera = new THREE.PerspectiveCamera(36, 1, 0.4, 260);

  const uiScene = new THREE.Scene();
  const uiCamera = new THREE.PerspectiveCamera(28, 1, 10, 10000);

  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: quality.msaa,
  });
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const ao = new N8AOPostPass(scene, camera, 1, 1);
  ao.configuration.aoRadius = 1.1;
  ao.configuration.distanceFalloff = 0.9;
  ao.configuration.intensity = 2.6;
  ao.configuration.color = new THREE.Color('#05030a');
  ao.configuration.halfRes = quality.aoHalf;
  ao.configuration.gammaCorrection = false;
  ao.setQualityMode(quality.aoMode);
  // Glass here is pure reflection, so there is no need to redraw the see-through things for occlusion.
  ao.configuration.transparencyAware = false;
  composer.addPass(ao);

  const accumulation = new AccumulationPass();
  accumulation.enabled = false;
  composer.addPass(accumulation);

  const dof = new DepthOfFieldEffect(camera, { focusDistance: 22, focusRange: 6, bokehScale: 0, resolutionScale: 0.5 });
  const bloom = new BloomEffect({
    mipmapBlur: true,
    luminanceThreshold: 0.92,
    luminanceSmoothing: 0.25,
    intensity: 0.85,
    radius: 0.72,
    levels: 8,
  });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const vignette = new VignetteEffect({ offset: 0.28, darkness: 0.62 });
  const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  grain.blendMode.opacity.value = 0.13;

  const dofPass = new EffectPass(camera, dof);
  dofPass.enabled = false;
  composer.addPass(dofPass);
  composer.addPass(new EffectPass(camera, bloom, tone, vignette, grain));
  const smaa = new SMAAEffect({ preset: quality.tier === 'low' ? SMAAPreset.MEDIUM : SMAAPreset.HIGH });
  composer.addPass(new EffectPass(camera, smaa));

  let width = 1;
  let height = 1;
  let dpr = 1;
  let ceiling = 1;

  const resizeListeners = [];

  function budget() {
    const fit = Math.sqrt(quality.pixels / (width * height));
    return Math.max(quality.minDpr, Math.min(window.devicePixelRatio || 1, quality.maxDpr, fit));
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    const changed = w !== width || h !== height;
    width = w;
    height = h;
    if (changed) dpr = ceiling = budget();
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    uiCamera.aspect = width / height;
    uiCamera.position.set(0, 0, height / 2 / Math.tan(THREE.MathUtils.degToRad(uiCamera.fov / 2)));
    uiCamera.far = uiCamera.position.z + 2000;
    uiCamera.updateProjectionMatrix();
    for (const fn of resizeListeners) fn(width, height);
  }

  // Keep the frame rate comfortable by trading resolution, never geometry.
  let slow = 0;
  let fast = 0;
  let adaptive = true;
  function adapt(frameMs) {
    // Very long gaps are a hidden tab, not a slow machine.
    if (!adaptive || frameMs > 400) return;
    slow = frameMs > 30 ? slow + frameMs : Math.max(0, slow - frameMs * 2);
    fast = frameMs < 17.5 ? fast + frameMs : 0;
    if (slow > 2500 && dpr > quality.minDpr + 0.01) {
      dpr = Math.max(quality.minDpr, dpr - 0.12);
      slow = 0;
      resize();
    } else if (fast > 9000 && dpr < ceiling - 0.01) {
      dpr = Math.min(ceiling, dpr + 0.08);
      fast = 0;
      resize();
    }
  }

  // While the shutter is open nothing moves, so the picture can afford more pixels.
  let before = 0;
  function setPhoto(on) {
    adaptive = !on;
    if (on) {
      before = dpr;
      dpr = Math.max(dpr, Math.min(window.devicePixelRatio || 1, { high: 2, medium: 1.5, low: 1 }[tier]));
    } else if (before) {
      dpr = before;
      before = 0;
    }
    resize();
  }

  function setFocus(distance, range, blur) {
    dof.cocMaterial.focusDistance = distance;
    dof.cocMaterial.focusRange = range;
    dof.bokehScale = blur;
    dofPass.enabled = blur > 0.05 && !accumulation.enabled && quality.tier !== 'low';
  }

  function render(dt) {
    renderer.info.reset();
    composer.render(dt);
  }

  function renderUI() {
    renderer.setRenderTarget(null);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(uiScene, uiCamera);
    renderer.autoClear = autoClear;
  }

  return {
    renderer,
    scene,
    camera,
    uiScene,
    uiCamera,
    composer,
    renderPass,
    ao,
    accumulation,
    dofPass,
    bloom,
    quality,
    gpuName: gpu.name,
    resize,
    render,
    renderUI,
    adapt,
    setFocus,
    setPhoto,
    onResize: (fn) => resizeListeners.push(fn),
    setAdaptive: (v) => (adaptive = v),
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get dpr() {
      return dpr;
    },
  };
}
