/**
 * 水流通量 Pass
 * 根据高度差计算四个方向的水流通量
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

const fragmentShader = `
precision highp float;

uniform sampler2D readTerrain;//water and hight map R: hight map, G: water map, B: , A:
uniform sampler2D readFlux;

uniform float u_SimRes;
uniform float u_PipeLen;
uniform float u_timestep;
uniform float u_PipeArea;


in vec2 fs_Pos;

out vec4 fragColor;

#define useMullerPath false

// normal centered grid vec4(x, y, z, w)
//
//      x
//  w   c   y
//      z
//
// staggered grid vec4(r,t,0,1);
//     t.()
//     c         r.()



void main() {
  vec2 curuv = 0.5f*fs_Pos+0.5f;
  float div = 1.f/u_SimRes;
  float g = 0.80;
  float pipelen = u_PipeLen;

  float sediImpact = 1.0;

  vec4 top = texture(readTerrain,curuv+vec2(0.f,div));
  vec4 right = texture(readTerrain,curuv+vec2(div,0.f));
  vec4 bottom = texture(readTerrain,curuv+vec2(0.f,-div));
  vec4 left = texture(readTerrain,curuv+vec2(-div,0.f));


//乘 damping（目前 1.0）用于延续之前的通量。
  float damping = 1.0;
  vec4 curTerrain = texture(readTerrain,curuv);
  vec4 curFlux = texture(readFlux,curuv) * damping;

// 4 个变量计算水面总高度差：当前高度（地形+水）减去邻居的高度。若差为正，表示水会往该方向流。
//curTerrain.x 是地形高度，curTerrain.y 是水深。
  float Htopout = (curTerrain.y+curTerrain.x )-(top.y+top.x );
  float Hrightout = (curTerrain.y+curTerrain.x)-(right.y+right.x);
  float Hbottomout = (curTerrain.y+curTerrain.x)-(bottom.x+bottom.y);
  float Hleftout = (curTerrain.y+curTerrain.x)-(left.y+left.x);
//
//  Htopout = max(0.0, Htopout);
//  Hbottomout = max(0.0, Hbottomout);
//  Hrightout = max(0.0, Hrightout);
//  Hleftout = max(0.0, Hleftout);

  //out flow readFlux
//  float ftopout = max(0.f,(u_timestep*g*u_PipeArea*Htopout)/pipelen);
//  float frightout = max(0.f,(u_timestep*g*u_PipeArea*Hrightout)/pipelen);
//  float fbottomout = max(0.f,(u_timestep*g*u_PipeArea*Hbottomout)/pipelen);
//  float fleftout = max(0.f,(u_timestep*g*u_PipeArea*Hleftout)/pipelen);

//把旧流量加上由高度差驱动的新流量；如果差为负就被 max 裁成 0，表示不会朝更高处流。
/**
这一项来源于简化的浅水/管流公式：上一帧已经有一部分出流 curFlux.x，
本帧又根据水面高度差 Htopout 产生新的驱动力（相当于压差)。压差推动的流量增量约等于 dt * g * A * H / L
这个是最终能够流出的流量
*/
  float ftopout = max(0.f,curFlux.x+(u_timestep*g*u_PipeArea*Htopout)/pipelen);
  float frightout = max(0.f,curFlux.y+(u_timestep*g*u_PipeArea*Hrightout)/pipelen);
  float fbottomout = max(0.f,curFlux.z+(u_timestep*g*u_PipeArea*Hbottomout)/pipelen);
  float fleftout = max(0.f,curFlux.w+(u_timestep*g*u_PipeArea*Hleftout)/pipelen);

//是这一时刻尝试流出的总水量
  float waterOut = u_timestep*(ftopout+frightout+fbottomout+fleftout);
  //damping = 1.0;
  //防止流出去的水量超过当前储水；
  float k = min(1.f,((curTerrain.y )*u_PipeLen*u_PipeLen)/waterOut) ;

//乘上 k 后重新缩放四个方向的流量。
  //k = 1.0;
  //rescale outflow readFlux so that outflow don't exceed current water volume
  ftopout *= k;
  frightout *= k;
  fbottomout *= k;
  fleftout *= k;

//在纹理边缘把朝外的流量清零，防止越界。
  //boundary conditions
  if(curuv.x<=div) fleftout = 0.f;
  if(curuv.x>=1.f - 2.0 * div) frightout = 0.f;
  if(curuv.y<=div) ftopout = 0.f;
  if(curuv.y>=1.f - 2.0 * div) fbottomout = 0.f;

  if(curuv.x<=div || (curuv.x>=1.f - 2.0 * div) ||(curuv.y<=div) ||(curuv.y>=1.f - 2.0 * div) ){
    ftopout = 0.0;
    frightout = 0.0;
    fbottomout = 0.0;
    fleftout = 0.0;
  }



//  float divs = min(abs(veloci.x), abs(veloci.y))/max(abs(veloci.x), abs(veloci.y));
//
//  veloci *= max(0.01,divs / 1.0);
//把四个方向流量写入输出纹理（位置 0）。下一帧其它 pass 会用这些数值继续做水动力模拟。
  fragColor = vec4(ftopout,frightout,fbottomout,fleftout);


  // for muller path


}
`;

export class FluxPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'FluxPass');
  }
  
  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      readFlux: { value: null },
      u_SimRes: { value: 1024 },
      u_PipeLen: { value: 0.8 },
      u_timestep: { value: 0.05 },
      u_PipeArea: { value: 0.6 }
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
      fragmentShader,
      glslVersion: THREE.GLSL3
    });
  }
  
  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
    this.uniforms.readFlux.value = this.textureManager.getReadTexture('flux');
  }
  
  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('flux');
  }
}
