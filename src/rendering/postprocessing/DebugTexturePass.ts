import * as THREE from 'three';
import { FullscreenPass } from './FullscreenPass';

const vertexShader = `
  out vec2 fs_Pos;

  void main() {
    fs_Pos = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;

  uniform sampler2D tInput;
  uniform int u_Mode;
  uniform float u_Near;
  uniform float u_Far;

  in vec2 fs_Pos;
  out vec4 fragColor;

  float linearDepth(float depthSample) {
    depthSample = 2.0 * depthSample - 1.0;
    return 2.0 * u_Near * u_Far / (u_Far + u_Near - depthSample * (u_Far - u_Near));
  }

  void main() {
    vec2 uv = 0.5 * fs_Pos + 0.5;
    vec4 sampleColor = texture(tInput, uv);

    if (u_Mode == 1) {
      float depth = sampleColor.x;
      if (depth <= 0.0) {
        fragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      // Visualize a compressed depth range so terrain depth is readable on screen.
      float viewDepth = linearDepth(depth);
      float debugFar = max(min(u_Far, 80.0), u_Near + 1.0);
      float normalized = clamp(viewDepth / debugFar, 0.0, 1.0);
      fragColor = vec4(vec3(normalized), 1.0);
      return;
    }

    fragColor = vec4(sampleColor.rgb, 1.0);
  }
`;

export enum DebugTextureMode {
  Color = 0,
  Depth = 1
}

export class DebugTexturePass extends FullscreenPass {
  constructor() {
    super(new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        u_Mode: { value: DebugTextureMode.Color },
        u_Near: { value: 0.1 },
        u_Far: { value: 1000.0 }
      },
      vertexShader,
      fragmentShader,
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false
    }));
  }

  public render(
    renderer: THREE.WebGLRenderer,
    inputTexture: THREE.Texture,
    mode: DebugTextureMode,
    near: number,
    far: number,
    target: THREE.WebGLRenderTarget | null = null
  ): void {
    this.material.uniforms.tInput.value = inputTexture;
    this.material.uniforms.u_Mode.value = mode;
    this.material.uniforms.u_Near.value = near;
    this.material.uniforms.u_Far.value = far;
    this.renderToTarget(renderer, target);
  }
}
