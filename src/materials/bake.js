import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** Renders procedural textures on the GPU so they are sharp and fast to create. */
export function createBaker(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());

  function bake(fragmentShader, { width = 1024, height = width, uniforms = {}, srgb = false, wrap = THREE.RepeatWrapping, type = THREE.UnsignedByteType, strips = 1 } = {}) {
    const target = new THREE.WebGLRenderTarget(width, height, {
      type,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    });
    target.texture.wrapS = target.texture.wrapT = wrap;
    target.texture.anisotropy = anisotropy;
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: 'varying vec2 vUv;\n' + fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    quad.material = material;
    const previous = renderer.getRenderTarget();
    // Heavy shaders are drawn a band at a time, so no single draw stalls the GPU for long.
    for (let i = 0; i < strips; i++) {
      target.scissor.set(0, Math.floor((i * height) / strips), width, Math.ceil(height / strips));
      target.scissorTest = strips > 1;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    target.scissorTest = false;
    renderer.setRenderTarget(previous);
    material.dispose();
    return target.texture;
  }

  /** Canvas textures with the same filtering setup. */
  function fromCanvas(canvas, { srgb = true, wrap = THREE.ClampToEdgeWrapping } = {}) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = wrap;
    texture.anisotropy = anisotropy;
    return texture;
  }

  return { bake, fromCanvas, anisotropy };
}

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}
