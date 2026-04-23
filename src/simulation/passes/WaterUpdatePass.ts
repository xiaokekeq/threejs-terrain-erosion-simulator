/**
 * 水量更新 Pass
 * 根据 flux 更新 terrain(水深) 与 velocity(速度场)。
 *
 * 当前实现是“内部 MRT + 外部 copy-back”的过渡方案：
 * 1. 先把结果写入 waterUpdateMRT
 *    - attachment 0: terrain
 *    - attachment 1: velocity
 * 2. 再把两个附件分别复制回旧的 terrain / velocity 单纹理目标
 *
 * 这样后续尚未迁移到 MRT 的 pass 仍然可以继续通过：
 * - getReadTexture('terrain')
 * - getReadTexture('velocity')
 * 读取最新结果。
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { ManagedRenderTarget, TextureManager } from '../TextureManager';

const fragmentShader = `
precision highp float;

uniform sampler2D readTerrain;
uniform sampler2D readFlux;
uniform sampler2D readVel;

uniform float u_SimRes;
uniform float u_PipeLen;
uniform float u_timestep;
uniform float u_VelMult;
uniform float u_VelAdvMag;

in vec2 vUv;

layout(location = 0) out vec4 writeTerrain;
layout(location = 1) out vec4 writeVelocity;

void main() {
    vec2 curuv = vUv;
    float div = 1.0 / u_SimRes;

    vec4 curflux = texture(readFlux, curuv);
    vec4 cur = texture(readTerrain, curuv);
    vec4 curvel = texture(readVel, curuv);

    vec4 topflux = texture(readFlux, curuv + vec2(0.0, div));
    vec4 rightflux = texture(readFlux, curuv + vec2(div, 0.0));
    vec4 bottomflux = texture(readFlux, curuv + vec2(0.0, -div));
    vec4 leftflux = texture(readFlux, curuv + vec2(-div, 0.0));

    float ftopout = curflux.x;
    float frightout = curflux.y;
    float fbottomout = curflux.z;
    float fleftout = curflux.w;

    vec4 outputflux = curflux;

    float fout = ftopout + frightout + fbottomout + fleftout;
    float fin = topflux.z + rightflux.w + bottomflux.x + leftflux.y;

    float deltavol = u_timestep * (fin - fout) / (u_PipeLen * u_PipeLen);

    float d1 = cur.y;
    float d2 = max(d1 + deltavol, 0.0);
    float da = (d1 + d2) / 2.0;

    vec2 veloci = vec2(
        leftflux.y - outputflux.w + outputflux.y - rightflux.w,
        bottomflux.x - outputflux.z + outputflux.x - topflux.z
    ) / 2.0;

    if (cur.y == 0.0 && deltavol == 0.0) {
        veloci = vec2(0.0, 0.0);
    }

    if (da <= 0.0001) {
        veloci = vec2(0.0);
    } else {
        veloci = veloci / (da * u_PipeLen);
    }

    vec4 useVel = curvel / u_SimRes;
    useVel *= 0.5;

    vec2 oldloc = vec2(
      curuv.x - useVel.x * u_timestep,
      curuv.y - useVel.y * u_timestep
    );
    vec2 oldvel = texture(readVel, oldloc).xy;

    veloci += oldvel * u_VelAdvMag;

    if (cur.y < 0.01) {
        veloci = vec2(0.0);
    }

    writeVelocity = vec4(veloci * u_VelMult, curvel.z, curvel.w);
    writeTerrain = vec4(cur.x, max(cur.y + deltavol, 0.0), 0.0, 1.0);
}
`;

export class WaterUpdatePass extends BaseSimPass {
  private copyMaterial!: THREE.ShaderMaterial;

  constructor(textureManager: TextureManager) {
    super(textureManager, 'WaterUpdatePass');
    this.initCopyMaterial();
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      readFlux: { value: null },
      readVel: { value: null },
      u_SimRes: { value: 1024 },
      u_PipeLen: { value: 0.8 },
      u_timestep: { value: 0.05 },
      u_VelMult: { value: 1.0 },
      u_VelAdvMag: { value: 0.2 }
    };
  }

  protected initMaterial(): void {
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        out vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader,
      glslVersion: THREE.GLSL3
    });
  }

  private initCopyMaterial(): void {
    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tSource: { value: null }
      },
      vertexShader: `
        out vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position =  vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;

        uniform sampler2D tSource;
        in vec2 vUv;
        out vec4 fragColor;

        void main() {
          fragColor = texture(tSource, vUv);
        }
      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
    this.uniforms.readFlux.value = this.textureManager.getReadTexture('flux');
    this.uniforms.readVel.value = this.textureManager.getReadTexture('velocity');
  }

  protected getRenderTargets(): ManagedRenderTarget | null {
    return this.textureManager.getWriteManagedTarget('waterUpdateMRT');
  }

  public execute(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quad: THREE.Mesh
  ): void {
    this.setupInputTextures();

    const mrtTarget = this.getRenderTargets();
    const terrainTarget = this.textureManager.getWriteTarget('terrain');
    const velocityTarget = this.textureManager.getWriteTarget('velocity');

    if (!mrtTarget || !terrainTarget || !velocityTarget) {
      console.error('WaterUpdatePass: failed to acquire render targets');
      return;
    }

    // 第一步：真正写入 MRT
    quad.material = this.material;
    renderer.setRenderTarget(mrtTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    const terrainAttachment = this.textureManager.getWriteTextureAt('waterUpdateMRT', 0);
    const velocityAttachment = this.textureManager.getWriteTextureAt('waterUpdateMRT', 1);

    if (!terrainAttachment || !velocityAttachment) {
      console.error('WaterUpdatePass: MRT attachments are missing');
      return;
    }

    // 第二步：把 MRT 附件复制回旧的单纹理目标
    this.copyAttachment(
      renderer,
      scene,
      camera,
      quad,
      terrainAttachment,
      terrainTarget
    );
    this.copyAttachment(
      renderer,
      scene,
      camera,
      quad,
      velocityAttachment,
      velocityTarget
    );
  }

  private copyAttachment(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quad: THREE.Mesh,
    source: THREE.Texture,
    target: THREE.WebGLRenderTarget
  ): void {
    const oldMaterial = quad.material;

    // 复制 shader 只做一件事：把 source 原样拷到 target
    this.copyMaterial.uniforms.tSource.value = source;
    quad.material = this.copyMaterial;

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    quad.material = oldMaterial;
  }

  public override dispose(): void {
    super.dispose();
    this.copyMaterial.dispose();
  }
}
