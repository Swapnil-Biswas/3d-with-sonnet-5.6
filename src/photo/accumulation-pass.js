import * as THREE from 'three';
import { Pass } from 'postprocessing';

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

/**
 * Running average of the linear HDR frame. Each sample jitters the lens, the lights
 * and the sub pixel position, so the average behaves like a long photographic exposure.
 */
export class AccumulationPass extends Pass {
  constructor() {
    super('AccumulationPass');
    this.needsSwap = true;
    this.samples = 0;
    this.hold = false;

    const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.targets = [new THREE.WebGLRenderTarget(1, 1, opts), new THREE.WebGLRenderTarget(1, 1, opts)];
    this.index = 0;

    this.blend = new THREE.ShaderMaterial({
      uniforms: { tPrev: { value: null }, tNew: { value: null }, weight: { value: 1 } },
      vertexShader: vertex,
      fragmentShader: /* glsl */ `
        uniform sampler2D tPrev;
        uniform sampler2D tNew;
        uniform float weight;
        varying vec2 vUv;
        void main() {
          vec4 fresh = texture2D(tNew, vUv);
          fresh.rgb = min(fresh.rgb, vec3(64.0));
          gl_FragColor = weight >= 1.0 ? fresh : mix(texture2D(tPrev, vUv), fresh, weight);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.copy = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null } },
      vertexShader: vertex,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(tMap, vUv);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
  }

  reset() {
    this.samples = 0;
    this.hold = false;
  }

  render(renderer, inputBuffer, outputBuffer) {
    if (!this.hold) {
      const prev = this.targets[this.index];
      const next = this.targets[1 - this.index];
      this.samples += 1;
      this.blend.uniforms.tPrev.value = prev.texture;
      this.blend.uniforms.tNew.value = inputBuffer.texture;
      this.blend.uniforms.weight.value = 1 / this.samples;
      this.fullscreenMaterial = this.blend;
      renderer.setRenderTarget(next);
      renderer.render(this.scene, this.camera);
      this.index = 1 - this.index;
    }
    this.copy.uniforms.tMap.value = this.targets[this.index].texture;
    this.fullscreenMaterial = this.copy;
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
  }

  setSize(width, height) {
    for (const t of this.targets) t.setSize(width, height);
    this.reset();
  }

  dispose() {
    for (const t of this.targets) t.dispose();
    this.blend.dispose();
    this.copy.dispose();
  }
}
