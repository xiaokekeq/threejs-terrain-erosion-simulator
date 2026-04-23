/**
 * ThermalApplyPass - 应用热力侵蚀流动到地形
 * 对应原版: thermalapply-frag.glsl
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager, ManagedRenderTarget } from '../TextureManager';

export class ThermalApplyPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'ThermalApplyPass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrainFlux: { value: null },
      readTerrain: { value: null },
      u_SimRes: { value: 1024 },
      u_timestep: { value: 0.05 },
      unif_thermalErosionScale: { value: 1.0 }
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
        
        uniform sampler2D readTerrainFlux;
        uniform sampler2D readTerrain;
        uniform float u_SimRes;
        uniform float u_timestep;
        uniform float unif_thermalErosionScale;
        
        out vec4 fragColor;

        in vec2 fs_Pos;
        
        //
        //      x
        //  w   c   y
        //      z
        //


        void main() {

          vec2 curuv = 0.5f*fs_Pos+0.5f;
          float div = 1.f/u_SimRes;
          float thermalErosionScale = unif_thermalErosionScale;
        //readTerrainFlux   热侵蚀的“地形滑移通量”贴图
          vec4 topflux = texture(readTerrainFlux,curuv+vec2(0.f,div));
          vec4 rightflux = texture(readTerrainFlux,curuv+vec2(div,0.f));
          vec4 bottomflux = texture(readTerrainFlux,curuv+vec2(0.f,-div));
          vec4 leftflux = texture(readTerrainFlux,curuv+vec2(-div,0.f));
        //来自邻居流入的土壤量
          vec4 inputflux = vec4(topflux.z,rightflux.w,bottomflux.x,leftflux.y);
        //当前格子的流出量
          vec4 outputflux = texture(readTerrainFlux,curuv);
        //vol =（总流入量 - 总流出量）
          float vol = inputflux.x + inputflux.y + inputflux.z + inputflux.w - outputflux.x - outputflux.y - outputflux.z - outputflux.w;
        //tdelta = 侵蚀变化量（受时间步长和缩放系数影响）
          float tdelta = min(50.0, u_timestep * thermalErosionScale) * vol;

          vec4 curTerrain = texture(readTerrain, curuv);
        //新的地形高度 = 旧高度 + 流量造成的净变化
          //writeTerrain = vec4(curTerrain.x ,curTerrain.y,curTerrain.z,curTerrain.w);
          fragColor = vec4(curTerrain.x  + tdelta,curTerrain.y,curTerrain.z,curTerrain.w);
        }

      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrainFlux.value = this.textureManager.getReadTexture('terrainFlux');
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
  }

  protected getRenderTargets(): ManagedRenderTarget | null {
    return this.textureManager.getWriteManagedTarget('terrain');
  }

}
