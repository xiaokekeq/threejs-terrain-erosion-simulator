/**
 * MaxSlippagePass - 计算最大允许高度差（基于滑坡角）
 * 对应原版: maxslippageheight-frag.glsl
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

export class MaxSlippagePass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'MaxSlippagePass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      u_SimRes: { value: 1024 },
      unif_TalusScale: { value: 8.0 },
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
        
        uniform sampler2D readTerrain;
        uniform float u_SimRes;
        uniform float unif_TalusScale;

        in vec2 fs_Pos;
        out vec4 fragColor;
        //
        //      x
        //  w   c   y
        //      z
        //

        /**
        因为地形不是干净平滑的数据，它有噪声、有细节、有微小凸起。
        如果只用一个全局 TalusScale，那么地形会被“全局硬阈值”强行削平，最后变得过度光滑、不像自然地形
        */
        void main() {

          vec2 curuv = 0.5f*fs_Pos+0.5f;
          float div = 1.f/u_SimRes;
          //因为 这两份 _maxHeightDiff 的作用完全不同，一个是“全局坡度极限”，一个是“局部噪声容忍度的缩放基础”。
          float _maxHeightDiff = unif_TalusScale;
          //if(unif_rainMode == 1) _maxHeightDiff = 2.0; // lock talus angle here if rain mode

          vec4 terraintop = texture(readTerrain,curuv+vec2(0.f,div));
          vec4 terrainright = texture(readTerrain,curuv+vec2(div,0.f));
          vec4 terrainbottom = texture(readTerrain,curuv+vec2(0.f,-div));
          vec4 terrainleft = texture(readTerrain,curuv+vec2(-div,0.f));
          vec4 terraincur = texture(readTerrain,curuv);
        //允许的局部高度偏差
          float maxLocalDiff = _maxHeightDiff * 0.01;
          //周围四邻域的平均高度 - 当前高度
          float avgDiff = (terraintop.x + terrainright.x + terrainbottom.x + terrainleft.x) * 0.25 - terraincur.x;
          //超出的部分（越尖锐越大）   Soft Thresholding（软阈值）
          //这个是用来计算局部是否超过允许的局部高度，如果超出我才对他进行放大它，然后用于降低该像素的最大允许坡度
          avgDiff = 10.0 * max(abs(avgDiff) - maxLocalDiff,0.0);
        //最终的 MaxSlippage = 全局最大坡度 - 局部尖锐度修正
        //如果 avgDiff 小（平滑） → 最终 MaxSlippage ≈ unif_TalusScale（稳定）
        //如果 avgDiff 大（尖锐） → 最终 MaxSlippage 变小（容易滑落）
          fragColor = vec4(max(_maxHeightDiff - avgDiff,0.0),0.0,0.0,1.0);
        }
      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
  }

  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('maxSlippage');
  }
}
