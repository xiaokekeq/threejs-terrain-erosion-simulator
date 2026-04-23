import * as THREE from 'three';

const depthVertexShader = `
  uniform sampler2D hightmap;
  uniform float u_SimRes;

  void main() {
    float yval = texture(hightmap, uv).x;
    vec3 displacedPosition = position;
    displacedPosition.y = (yval / u_SimRes) * 50.0;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displacedPosition, 1.0);
  }
`;

const depthFragmentShader = `
  precision highp float;

  out vec4 fragColor;

  void main() {
    float depth = gl_FragCoord.z;
    fragColor = vec4(vec3(depth), 1.0);
  }
`;

export class SceneDepthPass {
  private readonly depthTarget: THREE.WebGLRenderTarget;
  private readonly depthMaterial: THREE.ShaderMaterial;

  constructor(width: number, height: number) {
    this.depthTarget = new THREE.WebGLRenderTarget(width, height, {
      format: THREE.RGBAFormat,
      type: THREE.FloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    });

    this.depthMaterial = new THREE.ShaderMaterial({
      uniforms: {
        hightmap: { value: null },
        u_SimRes: { value: 512.0 }
      },
      vertexShader: depthVertexShader,
      fragmentShader: depthFragmentShader,
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide
    });
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    terrainMesh: THREE.Mesh
  ): void {
    const visibilityMap = new Map<THREE.Object3D, boolean>();
    const originalBackground = scene.background;
    const originalClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const originalClearAlpha = renderer.getClearAlpha();
    const terrainMaterial = terrainMesh.material;
    const originalTerrainMaterial = terrainMesh.material;

    if (terrainMaterial instanceof THREE.ShaderMaterial) {
      const heightMap = terrainMaterial.uniforms.hightmap?.value;
      const simRes = terrainMaterial.uniforms.u_SimRes?.value;

      if (heightMap) {
        this.depthMaterial.uniforms.hightmap.value = heightMap;
      }
      if (typeof simRes === 'number') {
        this.depthMaterial.uniforms.u_SimRes.value = simRes;
      }
    }

    scene.traverse((obj) => {
      visibilityMap.set(obj, obj.visible);
      if (obj instanceof THREE.Mesh && obj !== terrainMesh) {
        obj.visible = false;
      }
    });

    scene.background = null;
    terrainMesh.material = this.depthMaterial;

    renderer.setRenderTarget(this.depthTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    terrainMesh.material = originalTerrainMaterial;
    scene.traverse((obj) => {
      const originalVisibility = visibilityMap.get(obj);
      if (originalVisibility !== undefined) {
        obj.visible = originalVisibility;
      }
    });

    scene.background = originalBackground;
    renderer.setClearColor(originalClearColor, originalClearAlpha);
  }

  public execute(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    terrainMesh: THREE.Mesh
  ): void {
    this.render(renderer, scene, camera, terrainMesh);
  }

  public getDepthTexture(): THREE.Texture {
    return this.depthTarget.texture;
  }

  public getTexture(): THREE.Texture {
    return this.depthTarget.texture;
  }

  public setSize(width: number, height: number): void {
    this.depthTarget.setSize(width, height);
  }

  public dispose(): void {
    this.depthTarget.dispose();
    this.depthMaterial.dispose();
  }
}
