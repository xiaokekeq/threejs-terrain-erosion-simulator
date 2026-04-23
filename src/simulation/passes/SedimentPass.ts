/**
 * 泥沙侵蚀/沉积 Pass
 * 根据速度和坡度计算侵蚀和沉积
 * 使用 MRT 输出: terrain, sediment, terrainNormal, velocity
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager, ManagedRenderTarget } from '../TextureManager';


const fragmentShader = `
precision highp float;

uniform sampler2D readTerrain;//water and hight map R: hight map, G: water map, B: , A:
uniform sampler2D readVelocity;
uniform sampler2D readSediment;

uniform float u_SimRes;
// Ks: 沉积物溶解系数，控制水流溶解地形的能力
uniform float u_Ks;
//Kc: 沉积物侵蚀系数，控制地形被侵蚀的强度
uniform float u_Kc;
//Kd: 沉积物沉降系数，控制沉积物从水流中沉降的速度
uniform float u_Kd;

in vec2 fs_Pos;

layout (location = 0) out vec4 writeTerrain;
layout (location = 1) out vec4 writeSediment;
layout (location = 2) out vec4 writeTerrainNormal;
layout (location = 3) out vec4 writeVelocity;

#define OCTAVES 10

float random (in vec2 st) {
  return fract(sin(dot(st.xy,
  vec2(12.9898,78.233)))*
  43758.5453123);
}
float noise (in vec2 st) {
  vec2 i = floor(st);
  vec2 f = fract(st);

  // Four corners in 2D of a tile
  float a = random(i);
  float b = random(i + vec2(1.0, 0.0));
  float c = random(i + vec2(0.0, 1.0));
  float d = random(i + vec2(1.0, 1.0));

  vec2 u = f * f * (3.0 - 2.0 * f);

  return mix(a, b, u.x) +
  (c - a)* u.y * (1.0 - u.x) +
  (d - b) * u.x * u.y;
}

vec3 calnor(vec2 uv){
  float eps = 1.f/u_SimRes;
//  vec4 cur = texture(readTerrain,uv);
//这里的高度图本质上是一张 2D 标量场，法线可以通过“高度变化率”来近似。
//拿左右像素的高度差 l.x - r.x，就是对 x 方向高度的一阶导（中心差分）；
//得到一个与地面坡度成正比的向量，再归一化，就近似了曲面法线。
  vec4 r = texture(readTerrain,uv+vec2(eps,0.f));
  vec4 t = texture(readTerrain,uv+vec2(0.f,eps));
  vec4 b = texture(readTerrain,uv+vec2(0.f,-eps));
  vec4 l = texture(readTerrain,uv+vec2(-eps,0.f));

//  vec4 rs = texture(readSediment,uv+vec2(eps,0.f));
//  vec4 ts = texture(readSediment,uv+vec2(0.f,eps));
//  vec4 bs = texture(readSediment,uv+vec2(0.f,-eps));
//  vec4 ls = texture(readSediment,uv+vec2(-eps,0.f));


  //vec3 nor = vec3(l.x + l.y  - r.x - r.y , 2.0, t.x + t.y - b.x - b.y );
  //vec3 nor = vec3(l.x + ls.x - r.x - rs.x, 2.0, t.x + ts.x - b.x - bs.x);

/**
中心差分的标准写法确实有除以步长 Δx，比如 (f(x+Δx) - f(x-Δx)) / (2Δx)。
这里省略了是因为高度图的 texel 间距是常数（Δx = 1/u_SimRes）
而法线向量后面会 normalize，常数系数会抵消。换言之，在求法线时只需要相对的高度差方向，
绝对尺度统一乘个常数不会影响最终归一化后的法线方向，所以就省略了除以宽度这一步。
*/
  vec3 nor = vec3(l.x - r.x , 2.0, t.x - b.x);
  //nor 归一化后，它的 y 分量本身就等价于这个点积：nor.y = nx*0 + ny*1 + nz*0。
  nor = normalize(nor);
  return nor;
}

void main() {
  vec2 curuv = 0.5f*fs_Pos+0.5f;
  float div = 1.f/u_SimRes;
  float Kc = u_Kc;//溶解系数
  float Ks = u_Ks;//侵蚀速率
  float Kd = u_Kd;//沉积速率
  float alpha = 5.0;

  vec3 nor = calnor(curuv);
  //利用法线 nor 的 y 分量来估计坡度。
  //dot(nor, up) = nor.x * 0.0 + nor.y * 1.0 + nor.z * 0.0 = nor.y;
  //nor.y 表示与竖直方向的夹角余弦（cos θ）。sqrt(1 - cos²θ) 就是 sin θ，也就是坡度的“斜率强度”
  float slopeSin;
  slopeSin = abs(sqrt(1.0 - nor.y*nor.y));



//  vec4 topvel = texture(readVelocity,curuv+vec2(0.f,div));
//  vec4 rightvel = texture(readVelocity,curuv+vec2(div,0.f));
//  vec4 bottomvel = texture(readVelocity,curuv+vec2(0.f,-div));
//  vec4 leftvel = texture(readVelocity,curuv+vec2(-div,0.f));
  vec4 curvel = texture(readVelocity,curuv);
//
//  float sumlen = length(topvel) + length(rightvel) + length(bottomvel) + length(leftvel);
//  //velocity diffussion
//  vec4 newVel = (topvel + rightvel + bottomvel + leftvel + alpha * curvel)/(4.0 + alpha);
//
//  newVel = curvel;

  vec4 curSediment = texture(readSediment,curuv);
  vec4 curTerrain = texture(readTerrain,curuv);



//取 velocity 纹理中 X/Y 分量的长度，即当前水流速度的大小（速度向量的模），后续用它来计算泥沙运输能力等。
  float velo = length(curvel.xy);
  //是个附加系数，用陡峭程度的四次方来放大陡坡对侵蚀的影响
  float slopeMulti = 5.0 * pow(abs(slopeSin),4.0);
  //给坡度设置下限，避免完全平地时导致后续计算为零。
  float slope = max(0.1f, abs(slopeSin)) ;//max(0.05f,sqrt(1.f- nor.y * nor.y));
  //把水深（curTerrain.y）转成 0~1 的体积系数，水越深越接近 1。
  float volC = 1.0 - exp(-curTerrain.y* (100.0));
  //沉积容量（即水能携带的最大泥沙量），与坡度和水速成正比，并乘上全局比例 Kc。
  float sedicap = Kc*pow(slope,1.0)*pow(velo,1.0);// * pow(curTerrain.y,0.2) ;

//  float lmax = 0.0f;
//  float maxdepth = 0.8;
//  if(curTerrain.y > maxdepth){ // max river bed depth
//    lmax = 0.0f;
//  }else{
//    lmax = (max(maxdepth - curTerrain.y,0.0)/maxdepth);
//  }
//  sedicap *= (1.0 - exp(-1.0 * lmax));



//是当前水流中携带的泥沙量
  float cursedi = curSediment.x;
  float hight = curTerrain.x;
  float outsedi = curSediment.x;

  float water = curTerrain.y;

//这段判断当前水体能携带的泥沙量 sedicap 与实际泥沙量 cursedi 的关系，来决定侵蚀或沉积：
  if(sedicap >cursedi){
    float changesedi = (sedicap -cursedi)*(Ks);
    //changesedi = min(changesedi, curTerrain.y);

      hight = hight - changesedi;
      // water = water + (sedicap-cursedi)*Ks;
      outsedi = outsedi + changesedi;

  }else {
    float changesedi = (cursedi-sedicap)*Kd;
    //changesedi = min(changesedi, curTerrain.y);
    hight = hight + changesedi;
    //water = water - (cursedi-sedicap)*Kd;
    outsedi = outsedi - changesedi;
  }


  writeTerrainNormal = vec4(vec3(abs(slopeSin)),1.f);
  writeSediment = vec4(outsedi,0.0f,0.0f,1.0f);
  writeTerrain = vec4(hight,curTerrain.y,curTerrain.z,curTerrain.w);
  writeVelocity = curvel;
}
`;

export class SedimentPass extends BaseSimPass {
  private copyMaterial!: THREE.ShaderMaterial;
  constructor(textureManager: TextureManager) {
    super(textureManager, 'SedimentPass');
    this.initCopyMaterial();
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      readVelocity: { value: null },
      readSediment: { value: null },
      u_SimRes: { value: 1024 },
      // u_PipeLen: { value: 0.8 },
      u_Ks: { value: 0.036 },
      u_Kc: { value: 0.06 },
      u_Kd: { value: 0.006 },
      // u_timestep: { value: 0.05 },
      // u_Time: { value: 0.0 }
    };
  }

  protected initMaterial(): void {
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        out vec2 fs_Pos;
        void main() {
          fs_Pos = position.xy;
          gl_Position =  vec4(position, 1.0);
        }
      `,
      fragmentShader,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
    this.uniforms.readVelocity.value = this.textureManager.getReadTexture('velocity');
    this.uniforms.readSediment.value = this.textureManager.getReadTexture('sediment');
  }

  protected getRenderTargets(): ManagedRenderTarget | null {
    return this.textureManager.getWriteManagedTarget('sedimentMRT');
  }

  public execute(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quad: THREE.Mesh
  ): void {
    this.setupInputTextures();
    quad.material = this.material;

    const mrtTarget = this.getRenderTargets();
    const terrainTarget = this.textureManager.getWriteTarget('terrain');
    const velocityTarget = this.textureManager.getWriteTarget('velocity');
    const terrainNormalTarget = this.textureManager.getWriteTarget('terrainNormal');
    const sedimentTarget = this.textureManager.getWriteTarget('sediment');


    if (!mrtTarget || !terrainTarget || !velocityTarget || !terrainNormalTarget || !sedimentTarget) {
      console.error('❌ SedimentPass: 无法获取渲染目标');
      return;
    }

    // 渲染到 terrain（sediment 存储在 B 通道）
    renderer.setRenderTarget(mrtTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    const terrainAttachment = this.textureManager.getWriteTextureAt('sedimentMRT', 0);
    const sedimentAttachment = this.textureManager.getWriteTextureAt('sedimentMRT', 1);
    const normalAttachment = this.textureManager.getWriteTextureAt('sedimentMRT', 2);
    const velocityAttachment = this.textureManager.getWriteTextureAt('sedimentMRT', 3);

    if (!terrainAttachment || !sedimentAttachment || !normalAttachment || !velocityAttachment) {
      console.error('SedimentPass: MRT attachments are missing');
      return;
    }

    this.copyAttachment(renderer, scene, camera, quad, terrainAttachment, terrainTarget);
    this.copyAttachment(renderer, scene, camera, quad, sedimentAttachment, sedimentTarget);
    this.copyAttachment(renderer, scene, camera, quad, normalAttachment, terrainNormalTarget);
    this.copyAttachment(renderer, scene, camera, quad, velocityAttachment, velocityTarget);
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

    this.copyMaterial.uniforms.tSource.value = source;
    quad.material = this.copyMaterial;

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    quad.material = oldMaterial;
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
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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

  public override dispose(): void {
    super.dispose();
    this.copyMaterial.dispose();
  }
}
