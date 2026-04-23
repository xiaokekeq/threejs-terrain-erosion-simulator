import * as THREE from 'three';

export abstract class FullscreenPass {
  protected readonly material: THREE.ShaderMaterial;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly quad: THREE.Mesh;

  protected constructor(material: THREE.ShaderMaterial) {
    this.material = material;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.quad);
  }

  protected renderToTarget(
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null = null
  ): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  public dispose(): void {
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
