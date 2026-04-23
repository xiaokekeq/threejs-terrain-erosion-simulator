/**
 * ThermalFluxPass - 计算热力侵蚀的物质流动
 * 对应原版: thermalterrainflux-frag.glsl
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

export class ThermalFluxPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'ThermalFluxPass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      readMaxSlippage: { value: null },
      u_SimRes: { value: 1024 },
      u_timestep: { value: 0.05 },
      unif_thermalRate: { value: 0.5 }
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
        uniform sampler2D readMaxSlippage;
        uniform float u_SimRes;
        uniform float u_timestep;
        uniform float unif_thermalRate;
        
        in vec2 fs_Pos;

        out vec4 fragColor;
        
        //      x
        //  w   c   y
        //      z
        //
        void main() {

          vec2 curuv = 0.5f*fs_Pos+0.5f;
          float div = 1.0 / u_SimRes;

          vec4 terraintop = texture(readTerrain,curuv+vec2(0.f,div));
          vec4 terrainright = texture(readTerrain,curuv+vec2(div,0.f));
          vec4 terrainbottom = texture(readTerrain,curuv+vec2(0.f,-div));
          vec4 terrainleft = texture(readTerrain,curuv+vec2(-div,0.f));
          vec4 terraincur = texture(readTerrain,curuv);
        //最大滑移量
        // thermal erosion 系统用的“最大允许滑移高度差”贴图
        //如果两个相邻高度差超过这个限制，就会发生 滑塌 / 崩塌。
          float slippagetop = texture(readMaxSlippage,curuv+vec2(0.f,div)).x;
          float slippageright = texture(readMaxSlippage,curuv+vec2(div,0.f)).x;
          float slippagebottom = texture(readMaxSlippage,curuv+vec2(0.f,-div)).x;
          float slippageleft = texture(readMaxSlippage,curuv+vec2(-div,0.f)).x;
          float slippagecur = texture(readMaxSlippage,curuv).x;

        //每个方向（上、右、下、左）超出“允许滑移高度差”的部分
        //diff.x = 实际坡度 - 允许坡度
          vec4 diff;
          diff.x = terraincur.x - terraintop.x - (slippagecur + slippagetop) * 0.5;
          diff.y = terraincur.x - terrainright.x - (slippagecur + slippageright) * 0.5;
          diff.z = terraincur.x - terrainbottom.x - (slippagecur + slippagebottom) * 0.5;
          diff.w = terraincur.x - terrainleft.x - (slippagecur + slippageleft) * 0.5;

          diff = max(vec4(0.0), diff);
        //如果 newFlow = diff，则坡度越界多少就流多少。> 1 的系数会让“更陡的坡更容易塌”。
          vec4 newFlow = diff * 1.2;
        //outfactor = 本次 timestep 里，这个格子“想要流出”的总高度量
        //newFlow.x/y/z/w = 每个方向的流出量（但还没乘 dt）
        //u_timestep 变成 “这一帧需要流出多少高度”
          float outfactor = (newFlow.x + newFlow.y + newFlow.z + newFlow.w)*u_timestep;

          if(outfactor>1e-5){
            //守恒（Conservation）处理  防止“流出的土壤量”超过当前格子的高度
            //将所有方向流量按比例压缩，保证总输出不超过现有高度。
            outfactor = terraincur.x / outfactor;
            if(outfactor > 1.0) outfactor = 1.0;
            //等比例缩放流量，保证“流出的总量”不超过当前地形高度，
            newFlow = newFlow * outfactor;
          }


          vec4 outputflux = newFlow;
          fragColor = outputflux;
        }
        
      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
    this.uniforms.readMaxSlippage.value = this.textureManager.getReadTexture('maxSlippage');
  }

  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('terrainFlux');
  }

}
