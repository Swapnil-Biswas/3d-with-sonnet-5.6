import * as THREE from 'three';

// A warm rim of light traced over whatever the visitor is pointing at.
const material = new THREE.ShaderMaterial({
  uniforms: { strength: { value: 0 }, color: { value: new THREE.Color('#ffc57a') } },
  vertexShader: /* glsl */ `
    varying vec3 vNormalV;
    varying vec3 vView;
    void main() {
      vec4 local = vec4(position, 1.0);
      vec3 n = normal;
      #ifdef USE_INSTANCING
        local = instanceMatrix * local;
        n = mat3(instanceMatrix) * n;
      #endif
      vec4 mv = modelViewMatrix * local;
      vNormalV = normalize(normalMatrix * n);
      vView = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float strength;
    uniform vec3 color;
    varying vec3 vNormalV;
    varying vec3 vView;
    void main() {
      vec3 n = normalize(vNormalV);
      vec3 v = normalize(vView);
      float rim = pow(1.0 - abs(dot(n, v)), 3.0);
      gl_FragColor = vec4(color * (rim * 0.85 + 0.035) * strength, 1.0);
    }
  `,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});

export function createHighlighter() {
  const cache = new Map();
  let active = null;
  let level = 0;

  function overlaysFor(root) {
    if (cache.has(root)) return cache.get(root);
    const meshes = [];
    root.traverse((o) => {
      if (!o.isMesh || o.userData.noHighlight || o.userData.isHighlight) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || !o.visible || m.visible === false || m.transparent || m.transmission > 0 || m.isShaderMaterial) return;
      meshes.push(o);
    });
    const overlays = meshes.map((mesh) => {
      let overlay;
      if (mesh.isInstancedMesh) {
        overlay = new THREE.InstancedMesh(mesh.geometry, material, mesh.count);
        overlay.instanceMatrix = mesh.instanceMatrix;
      } else {
        overlay = new THREE.Mesh(mesh.geometry, material);
      }
      overlay.userData.isHighlight = true;
      overlay.userData.noPick = true;
      overlay.visible = false;
      overlay.renderOrder = 5;
      overlay.raycast = () => {};
      mesh.add(overlay);
      return overlay;
    });
    cache.set(root, overlays);
    return overlays;
  }

  return {
    set(root) {
      if (root === active) return;
      if (active) for (const o of overlaysFor(active)) o.visible = false;
      active = root;
      level = 0;
      if (active) for (const o of overlaysFor(active)) o.visible = true;
    },
    update(dt, time) {
      level = Math.min(1, level + dt * 4);
      material.uniforms.strength.value = active ? level * (0.55 + Math.sin(time * 3.2) * 0.12) : 0;
    },
    hide() {
      this.set(null);
    },
  };
}
