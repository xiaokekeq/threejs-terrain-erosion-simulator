/**
 * EvaporationPass - 蒸发水分
 * 对应原版: eva-frag.glsl
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

export class EvaporationPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'EvaporationPass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      terrain: { value: null },
      evapod: { value: 0.003 }
    };
  }

  protected initMaterial(): void {
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        out vec2 fs_Pos;
        void main() {
          fs_Pos = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;

        uniform sampler2D terrain;
        uniform float evapod;
        
        out vec4 fragColor;
        in vec2 fs_Pos;
        
        float timestep = 0.0001;

        //所以这个 pass 只负责让水量逐渐减少，模拟蒸发。
        void main() {
          float Ke = 0.4;
          vec2 curuv = 0.5f*fs_Pos+0.5f;
          vec4 cur = texture(terrain,curuv);
          //把传入的蒸发系数（0~1）转换成保留比例。
          float eva = 1.f-evapod;
          //只对水量通道（y 分量）乘以 eva，其它通道保持不变。
          fragColor = vec4(cur.x,cur.y*eva,cur.z,cur.w);
        }
      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.terrain.value = this.textureManager.getReadTexture('terrain');
  }

  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('terrain');
  }
}
