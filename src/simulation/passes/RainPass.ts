/**
 * 降雨 Pass
 * 增加水量到地形
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

const fragmentShader = `
precision highp float;

uniform sampler2D readTerrain;

uniform float u_Time;
uniform float raindeg;

uniform vec4 u_MouseWorldPos;
uniform vec3 u_MouseWorldDir;
uniform float u_BrushSize;
uniform float u_BrushStrength;
uniform int u_BrushType;
uniform int u_BrushPressed;
uniform vec2 u_BrushPos;
uniform int u_BrushOperation;
uniform int u_pBrushOn;
uniform int u_RainErosion;
uniform float u_RainErosionStrength;
uniform float u_RainErosionDropSize;

uniform vec2 u_permanentPos;
uniform vec2 u_PBrushData;

out vec4 fragColor;

#define OCTAVES 6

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
      //这是标准的 smoothstep 插值曲线  这个函数的特点是起点和终点的一阶导数为 0，插值会更平滑
      vec2 u = f * f * (3.0 - 2.0 * f);

      return mix(a, b, u.x) +
      (c - a)* u.y * (1.0 - u.x) +
      (d - b) * u.x * u.y;
}


float fbm (in vec2 st) {
      // Initial values
      float value = 0.0;
      float amplitude = .5;
      float frequency = 0.;
      //
      // Loop of octaves
      //叠加多层噪声 创建更自然的分形地形
      for (int i = 0; i < OCTAVES; i++) {
            value += amplitude * noise(st);//iqnoise(st,1.f,1.f);
            st *= 2.0;
            amplitude *= .53;
      }
      return value;
}


//generic noise from https://gist.github.com/patriciogonzalezvivo/670c22f3966e662d2f83
float mod289(float x){return x - floor(x * (1.0 / 289.0)) * 289.0;}
//把输入折回到 0–289 之间，相当于对 289 取模，避免后面 hash 结果溢出或出现大整数。
vec4 mod289(vec4 x){return x - floor(x * (1.0 / 289.0)) * 289.0;}
//是个简单的 hash/置换函数，通过乘加再取模产生 pseudo-random 序列，
//用来根据整数格点生成稳定的随机梯度或值。
vec4 perm(vec4 x){return mod289(((x * 34.0) + 1.0) * x);}


//3D value noise 的随机权重生成过程
//八个角的随机值进行 3 次线性（smoothstep）插值，生成最终噪声值。
float noise(vec3 p){
      vec3 a = floor(p);
      vec3 d = p - a;
      d = d * d * (3.0 - 2.0 * d);

//在当前整数格点 a.xy 的基础上得到四个角坐标（x、x+1，y、y+1），为后续插值准备。
      vec4 b = a.xxyy + vec4(0.0, 1.0, 0.0, 1.0);
      //因为是 3D 噪声，还要结合 z 方向，所以两次 perm 累积。
      //对四个角的 x/y 组合做 permutation，得到伪随机值，代表 2D 顶点的“索引”。
      vec4 k1 = perm(b.xyxy);
//把刚才的索引再加上 y 偏移（b.zzww）后再 perm 一次，继续扰动，确保每个格点在 x/y 的四种组合下有不同的随机结果。
      vec4 k2 = perm(k1.xyxy + b.zzww);

      vec4 c = k2 + a.zzzz;
      vec4 k3 = perm(c);
      vec4 k4 = perm(c + 1.0);

//把随机索引映射到 0~1 之间的浮点权重，相当于最终四个角的随机值。
      vec4 o1 = fract(k3 * (1.0 / 41.0));
      vec4 o2 = fract(k4 * (1.0 / 41.0));
//在 z 方向按当前坐标的小数部分 d.z 做插值。
      vec4 o3 = o2 * d.z + o1 * (1.0 - d.z);
//再沿 x 方向混合。
      vec2 o4 = o3.yw * d.x + o3.xz * (1.0 - d.x);
//最后沿 y 做插值，得到整个 voxel 单元内的平滑噪声。
      return o4.y * d.y + o4.x * (1.0 - d.y);
}

//float random (in vec2 st) {
//      return fract(sin(dot(st.xy,
//      vec2(12.9898,78.233)))*
//      43758.5453123);
//}

in vec2 fs_Pos;


struct BrushTmp{
      float bStrength;
      float bSize;
      vec2 bPos;
};

void main() {

      vec2 curuv = 0.5f*fs_Pos+0.5f;
      vec3 sand = vec3(214.f/255.f,164.f/255.f,96.f/255.f);
      vec3 watercol = vec3(0.1,0.3,0.8);


      float addterrain = 0.0;
      float addwater = 0.0;
      float amount = 0.0006 * u_BrushStrength;
      float aw = fbm(curuv*10.0 + vec2(sin(u_Time * 35.0), cos(u_Time*115.0)));
      // normal water brush
      if(u_BrushType != 0){
            vec3 ro = u_MouseWorldPos.xyz;
            vec3 rd = u_MouseWorldDir;
            vec2 pointOnPlane = u_BrushPos;
            float pdis2fragment = distance(pointOnPlane, curuv);
            if (pdis2fragment < 0.01 * u_BrushSize){
                  float dens = (0.01 * u_BrushSize - pdis2fragment * 0.5) / (0.01 * u_BrushSize);

                  if(u_BrushType == 1 && u_BrushPressed == 1){
                        addterrain =  amount * 1.0 * 280.0;
                        addterrain = u_BrushOperation == 0 ? addterrain : -addterrain;
                  }else if(u_BrushType == 2 && u_BrushPressed == 1){


                        addwater =  amount * dens * 200.0;
                        //float aw = noise(vec3(curuv * 100.0, u_Time));

                        //aw = pow(aw, 8.0);
                        addwater *= aw;
                        addwater = u_BrushOperation == 0 ? addwater : -addwater;
                  }
            }
      }

      // rain erosion
      if(u_RainErosion == 1 && mod(u_Time, 5.0) == 1.0 ){
            float smallradius = 0.025  * u_RainErosionDropSize;
            /**
               生成 0~1 的伪随机数，分别表示雨滴中心的 x/y 位置以及一个随机强度因子。
               随机输入里掺杂 u_Time，确保每帧雨滴位置不同。
            */
            float rdx = random(vec2(30.0, cos(u_Time)));
            float rdy = random(vec2(u_Time, 10.0));
            float rdr = random(vec2(20.0,u_Time * 10.0));

//如果时间模 20 也等于 1，则设为 9，代表偶尔会出现“更猛烈的雨滴”（不过在这一段没直接用到 str）。
            float str = 1.0;
            if(mod(u_Time, 20.0) == 1.0) str = 9.0;

            float dis2small = distance(vec2(rdx, rdy), curuv);
            if (dis2small < smallradius ){
                  addwater +=  0.06 * u_RainErosionStrength* (1.0 + 5.0 * rdr);
            }



      }

//                  if(mod(u_Time, 10.0) == 1.0)
//                  addwater += 0.006 * aw;


      // permanent water source brush
      if(u_pBrushOn != 0){
            vec3 ro = u_MouseWorldPos.xyz;
            vec3 rd = u_MouseWorldDir;
            vec2 pointOnPlane = u_permanentPos;
            float pdis2fragment = distance(pointOnPlane, curuv);
            amount = 0.0006 * u_PBrushData.y;
            if (pdis2fragment < 0.01 * u_PBrushData.x){
                  float dens = (0.01 * u_PBrushData.x - pdis2fragment) / (0.01 * u_PBrushData.x);


                        addwater =  amount * dens * 280.0;
                        //float aw = noise(vec3(curuv * 100.0, u_Time));
//它的用意是把“理论上应加的水量”按噪声进行调制：噪声小的地方几乎不加水，噪声大的地方加得更多，等于是一个乘法权重
                        float aw = fbm(curuv*200.0 + vec2(sin(u_Time * 5.0), cos(u_Time*15.0)));
                        addwater *= aw;



            }

      }






      vec4 cur = texture(readTerrain,curuv);
      float rain = raindeg;



      float epsilon = 0.000001f;


      float nrain = noise(vec3(curuv * 100.0, u_Time));
      nrain = fbm(curuv*1.0 + vec2(sin(u_Time * 5.0), cos(u_Time*15.0)));

      rain = nrain/100.0;

//      if(mod(u_Time, 10.0) <= 1.0){
//            rain = 0.0f;
//            addwater = 0.0f;
//      }

      //if(mod(u_Time,100.0)!=9.0)
      //rain = 0.0f;

      epsilon = 0.0f;
//      if(curuv.x<maxx && curuv.x>minx && curuv.y<maxy&&curuv.y>miny){
//            rain += 0.001;
//      }
//      else{
//            rain = raindeg;
//      }


      fragColor = vec4(min(max(cur.x + addterrain, -0.10),2000.30),max(cur.y+rain * raindeg + addwater, 0.0f),cur.z,cur.w);
}
`;

export class RainPass extends BaseSimPass {
      constructor(textureManager: TextureManager) {
            super(textureManager, 'RainPass');
      }

      protected initUniforms(): void {
            this.uniforms = {
                  readTerrain: { value: null },
                  u_Time: { value: 0.0 },
                  raindeg: { value: 4.5 },
                  u_MouseWorldPos: { value: new THREE.Vector4() },
                  u_MouseWorldDir: { value: new THREE.Vector3() },
                  u_BrushSize: { value: 0.05 },
                  u_BrushStrength: { value: 0.1 },
                  u_BrushType: { value: 0 },
                  u_BrushPressed: { value: 0 },
                  u_BrushPos: { value: new THREE.Vector2(0.5, 0.5) },
                  u_BrushOperation: { value: 0 },
                  u_pBrushOn: { value: 0 },
                  u_RainErosion: { value: 0 },
                  u_RainErosionStrength: { value: 0.1 },
                  u_RainErosionDropSize: { value: 0.1 },
                  u_permanentPos: { value: new THREE.Vector2(0.5, 0.5) },
                  u_PBrushData: { value: new THREE.Vector2(0.1, 0.1) },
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
            this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
      }

      protected getRenderTargets(): THREE.WebGLRenderTarget | null {
            return this.textureManager.getWriteTarget('terrain');
      }
}
