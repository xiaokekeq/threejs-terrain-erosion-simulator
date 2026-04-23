/**
 * MacCormack 平流 Pass（误差修正步骤）
 * 三步法减少数值扩散：
 * 1. 前向平流 (AdvectionPass with multiplier=1)
 * 2. 反向平流 (AdvectionPass with multiplier=-1)
 * 3. 误差修正 (MacCormackPass)
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

const fragmentShader = `
precision highp float;

uniform sampler2D vel;
uniform sampler2D sedi;
uniform sampler2D sediadvecta;
uniform sampler2D sediadvectb;

uniform float u_SimRes;
uniform float u_timestep;


in vec2 fs_Pos;

out vec4 fragColor;

void main() {

    vec2 curuv = 0.5f*fs_Pos+0.5f;
    float div = 1.f/u_SimRes;
    float alpha = 1.0;
    float velscale = 1.0/1.0;

    vec4 curvel = (texture(vel,curuv));
    vec4 cursedi = texture(sedi,curuv);
//用当前格子坐标减去这个位移，就得到上一帧同一水团所在的格子位置 targetPos（半拉格朗日回溯的位置）。
    vec2 targetPos = curuv * u_SimRes - u_timestep * curvel.xy;

    vec4 st;
    //所以要先把它从中心系（.5 对齐）转换成“左下角对齐”的空间
    //这样再 floor() 就能得到该点所在 texel 的左下角索引，最后 + 0.5 又把它换回中心坐标，方便后面取样。
    //targetPos 是连续坐标（带小数），而中心式网格中每个 texel 的中心在 “整数 + 0.5”
    st.xy = floor(targetPos - 0.5) + 0.5;
    st.zw = st.xy + 1.0;

    float nodeVal[4];
    nodeVal[0] = texture(sedi, st.xy/u_SimRes).x;
    nodeVal[1] = texture(sedi, st.zy/u_SimRes).x;
    nodeVal[2] = texture(sedi, st.xw/u_SimRes).x;
    nodeVal[3] = texture(sedi, st.zw/u_SimRes).x;
//因为 真实的物理 advection 不应该产生超过邻域范围的数值。
    float clampMin = min(min(min(nodeVal[0],nodeVal[1]),nodeVal[2]),nodeVal[3]);
    float clampMax = max(max(max(nodeVal[0],nodeVal[1]),nodeVal[2]),nodeVal[3]);

    float sediment = texture(sedi,curuv).x;

//相比 Semi-Lagrangian，一个明显的优势是更锐利、扩散更低。
//缺点： 会产生 Overshoot（超过真实范围），需要限制器。
//这行就是 MacCormack 修正规则  提高二阶精度并减少数值扩散。
//公式 A + 0.5 * (original - B) 把 forward 结果加上半个“误差补偿”
    float res = texture(sediadvecta,curuv).x + 0.5 * (sediment - texture(sediadvectb,curuv).x);

    sediment = max(min(res,clampMax), clampMin);



//    vec4 useVel = curvel/u_SimRes;
//    useVel *= unif_advectionSpeedScale;
//
//
//
//    vec2 oldloc = vec2(curuv.x-useVel.x*velscale*u_timestep,curuv.y-useVel.y*velscale*u_timestep);
//    float oldsedi = texture(sedi, oldloc).x;



    fragColor = vec4(sediment, 0.0, 0.0, 1.0);
    
}
`;

export class MacCormackPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'MacCormackPass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      vel: { value: null },
      sedi: { value: null },
      sediadvecta: { value: null },
      sediadvectb: { value: null },
      u_SimRes: { value: 1024 },
      u_timestep: { value: 0.05 },
    };
  }

  protected initMaterial(): void {
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        out vec2 fs_Pos;
        void main() {
          fs_Pos = position.xy;
          gl_Position = vec4(position, 1.0);
        }
      `,
      fragmentShader,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.vel.value = this.textureManager.getReadTexture('velocity');
    this.uniforms.sedi.value = this.textureManager.getReadTexture('sediment');
    this.uniforms.sediadvecta.value = this.textureManager.getReadTexture('sedimentAdvectA');
    this.uniforms.sediadvectb.value = this.textureManager.getReadTexture('sedimentAdvectB');
  }

  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('sediment');
  }
}
