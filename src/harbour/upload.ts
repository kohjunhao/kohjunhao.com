import * as THREE from "three";

/** Lets the page answer before the next piece of work. */
export const nextTurn = () => new Promise<void>((next) => setTimeout(next, 0));

/** Hands a scene's textures to the graphics card one at a time, so that the page can answer in between. */
export async function upload(renderer: THREE.WebGLRenderer, scene: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const collect = (value: unknown) => {
    // A render target's texture has no picture to send.
    if (value instanceof THREE.Texture && !value.isRenderTargetTexture && value.image) {
      textures.add(value);
    }
  };
  scene.traverse((object) => {
    if (!("material" in object)) {
      return;
    }
    for (const material of [object.material].flat() as THREE.Material[]) {
      Object.values(material).forEach(collect);
      if (material instanceof THREE.ShaderMaterial) {
        Object.values(material.uniforms).forEach((u) => collect(u.value));
      }
    }
  });
  for (const texture of textures) {
    renderer.initTexture(texture);
    await nextTurn();
  }
}
