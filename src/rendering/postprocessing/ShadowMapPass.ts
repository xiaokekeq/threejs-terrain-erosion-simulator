import * as THREE from 'three';

const shadowVertexShader = `
  uniform sampler2D hightmap;
  uniform float u_SimRes;

  void main() {
    float yval = texture(hightmap, uv).x;
    vec3 displacedPosition = position;
    displacedPosition.y = (yval / u_SimRes) * 50.0;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displacedPosition, 1.0);
  }
`;

const shadowFragmentShader = `
  precision highp float;

  out vec4 fragColor;

  void main() {
    float depth = gl_FragCoord.z;
    fragColor = vec4(vec3(depth), 1.0);
  }
`;

export class ShadowMapPass {
  private readonly shadowTarget: THREE.WebGLRenderTarget;
  private readonly shadowMaterial: THREE.ShaderMaterial;

  constructor(size: number) {
    this.shadowTarget = new THREE.WebGLRenderTarget(size, size, {
      format: THREE.RGBAFormat,
      type: THREE.FloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false
    });

    this.shadowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        hightmap: { value: null },
        u_SimRes: { value: 512.0 }
      },
      vertexShader: shadowVertexShader,
      fragmentShader: shadowFragmentShader,
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide
    });
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    lightCamera: THREE.Camera,
    terrainMesh: THREE.Mesh
  ): void {
    const visibilityMap = new Map<THREE.Object3D, boolean>();
    const originalBackground = scene.background;
    const originalClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const originalClearAlpha = renderer.getClearAlpha();
    const originalTerrainMaterial = terrainMesh.material;
    const terrainMaterial = terrainMesh.material;

    if (terrainMaterial instanceof THREE.ShaderMaterial) {
      const heightMap = terrainMaterial.uniforms.hightmap?.value;
      const simRes = terrainMaterial.uniforms.u_SimRes?.value;

      if (heightMap) {
        this.shadowMaterial.uniforms.hightmap.value = heightMap;
      }
      if (typeof simRes === 'number') {
        this.shadowMaterial.uniforms.u_SimRes.value = simRes;
      }
    }

    scene.traverse((obj) => {
      visibilityMap.set(obj, obj.visible);
      if (obj instanceof THREE.Mesh && obj !== terrainMesh) {
        obj.visible = false;
      }
    });

    scene.background = null;
    terrainMesh.material = this.shadowMaterial;

    renderer.setRenderTarget(this.shadowTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, lightCamera);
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

  public getTexture(): THREE.Texture {
    return this.shadowTarget.texture;
  }

  public setSize(size: number): void {
    this.shadowTarget.setSize(size, size);
  }

  public dispose(): void {
    this.shadowTarget.dispose();
    this.shadowMaterial.dispose();
  }
}
