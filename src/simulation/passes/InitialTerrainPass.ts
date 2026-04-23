/**
 * 地形初始化 Pass
 * 使用噪声生成初始地形
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager } from '../TextureManager';

// 导入着色器
const fragmentShader = `
// 地形初始化着色器 - 使用噪声生成初始地形
precision highp float;


in vec2 fs_Pos;
uniform float u_Time;
uniform float u_TerrainScale;
uniform float u_TerrainHeight;
uniform int u_terrainBaseType;
uniform int u_TerrainMask;


out vec4 fragColor;
//voroni=========================================================================
//生成格子随机值
vec3 hash3( vec2 p ){
    vec3 q = vec3( dot(p,vec2(127.1,311.7)),
				   dot(p,vec2(269.5,183.3)),
				   dot(p,vec2(419.2,371.9)) );
	return fract(sin(q)*43758.5453);
}
//通过 5x5 邻居格子加权平均得到平滑随机噪声
float iqnoise( in vec2 x, float u, float v ){
    vec2 p = floor(x);
    vec2 f = fract(x);

	float k = 1.0+63.0*pow(1.0-v,4.0);

	float va = 0.0;
	float wt = 0.0;
    for( int j=-2; j<=2; j++ )
    for( int i=-2; i<=2; i++ )
    {
        vec2 g = vec2( float(i),float(j) );
		vec3 o = hash3( p + g )*vec3(u,u,1.0);
		vec2 r = g - f + o.xy;
		float d = dot(r,r);
		float ww = pow( 1.0-smoothstep(0.0,1.414,sqrt(d)), k );
		va += o.z*ww;
		wt += ww;
    }

    return va/wt;
}
//voroni=========================================================================



//smooth========================================================================
vec2 random2(vec2 st){
    st = vec2( dot(st,vec2(127.1,311.7)),
              dot(st,vec2(269.5,183.3)) );
    return -1.0 + 2.0*fract(sin(st)*43758.5453123);
}

// Value Noise by Inigo Quilez - iq/2013
// https://www.shadertoy.com/view/lsf3WH
/**
    取出 st 所在网格四个角的随机梯度，
    把这些梯度与 st 的相对位置做点积，
    再用平滑插值（smooth interpolation）做混合，
    得到平滑的 Perlin 噪声值。
*/
float noise2(vec2 st) {
    vec2 i = floor(st); // 整数网格点
    vec2 f = fract(st); // 点在网格内的局部坐标(0~1)

    vec2 u = f*f*(3.0-2.0*f);

    return mix( mix( dot( random2(i + vec2(0.0,0.0) ), f - vec2(0.0,0.0) ),
                     dot( random2(i + vec2(1.0,0.0) ), f - vec2(1.0,0.0) ), u.x),
                mix( dot( random2(i + vec2(0.0,1.0) ), f - vec2(0.0,1.0) ),
                     dot( random2(i + vec2(1.0,1.0) ), f - vec2(1.0,1.0) ), u.x), u.y);
}


//smooth========================================================================
//噪声叠加的层数
#define OCTAVES 12

float random (in vec2 st) {
    return fract(sin(dot(st.xy,
                         vec2(12.9898,78.233)))*
        43758.5453123);
}

//Value Noise 2D
/**
    每个格点只有一个随机值（不是梯度向量）
    格点值之间通过双线性插值（smoothstep），产生连续噪声
*/
float noise (in vec2 st) {
    vec2 i = floor(st);
    vec2 f = fract(st);

    // Four corners in 2D of a tile
    float a = random(i);
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));

    //平滑插值因子  让插值更平滑，避免硬生生的线性插值产生可见网格线。
    vec2 u = f * f * (3.0 - 2.0 * f);

    //双线性插值 bilerp
    return mix(a, b, u.x) +
            (c - a)* u.y * (1.0 - u.x) +
            (d - b) * u.x * u.y;
}

//分形噪声函数，通过叠加多层噪声（octaves），创建更自然的分形地形。
float fbm (in vec2 st) {
    // Initial values
    float value = 0.0;
    float amplitude = .5;
    float frequency = 0.;
    //
    // Loop of octaves
    for (int i = 0; i < OCTAVES; i++) {
        value += amplitude * noise(st);//iqnoise(st,1.f,1.f);
        st *= 2.0;
        amplitude *= .47;
    }
    return value;
}

//这是 IQ 的改良噪声（Interpolated Quadratic Noise）Perlin 的一种风格化噪声
float voroni(in vec2 ss){
    float qq = iqnoise(ss * 2.0, 2.0f, 2.0f);
    return qq;
}

//地形台地（Terracing）函数
float teR(float h) {
    float W = 0.04; // width of terracing bands  每个台阶的高度宽度。
    float k = floor(h / W);//当前高度所在的台阶编号。
    float f = (h - k*W) / W;//高度在这个台阶内部的位置（0~1）。
    float s = min(100.0 * f, 1.0); //控制台阶“边缘”的硬度
    return (k+s) * W;
}
//用噪声的输出去扭曲输入坐标，制造非常复杂、流动、不重复的纹理结构。
float domainwarp(vec2 p){
    return fbm(p+fbm(p+fbm(p)));
}

float test(vec2 p){
    return abs(pow(2.0,-length(p - vec2(0.5))*2.0));
}

//center = (0.5,0.5) 半径 0.5 的圆，内部返回正值、外部返回 0。圆形遮罩
float circle_mask(vec2 p){
    return max(0.5 - distance(p, vec2(0.5)), 0.0) ;
}
//普通 noise 转成山脊形 noise。
float ridgenoise(float p) {
    return 0.8 * (0.3 - abs(0.3 - p));
}

//nice one 5.3f*uv+vec2(178.f,27.f);

// 6.f*vec2(uv.x,uv.y)+vec2(121.f,41.f);
void main() {

  vec2 rdp1 = vec2(0.2,0.5);
  vec2 rdp2 = vec2(0.1,0.8);
  vec2 uv = 0.5f*fs_Pos+vec2(0.5f);


    float c_mask = circle_mask(uv);
    vec2 cpos = 1.5 * uv * u_TerrainScale;
    cpos = cpos + vec2(1.f*sin(u_Time / 3.0) + 2.1,1.0 * cos(u_Time/17.0)+3.6);

    float terrain_hight = fbm(cpos*2.0)*1.1;
    float base_height = fbm(cpos*6.2)/1.0;




    terrain_hight = pow(terrain_hight,3.0)/1.0;
    //terrain_hight = ridgenoise(terrain_hight);
    if(u_terrainBaseType == 2){
        terrain_hight = teR(terrain_hight / 1.2);
    }else if(u_terrainBaseType == 1){
        terrain_hight = domainwarp(cpos * 2.0)/1.0;
    }else if(u_terrainBaseType == 3){
        terrain_hight = voroni(cpos * 2.0)/3.0;
    }else if(u_terrainBaseType == 4){
        terrain_hight =  ridgenoise(pow(fbm(cpos*1.5),2.0));
    }


    terrain_hight *= u_TerrainHeight*120.0;
    if(u_TerrainMask == 1){
        terrain_hight *= 2.0 * pow(c_mask, 1.0);
    }else if(u_TerrainMask == 2){
        terrain_hight *= (uv.x + uv.y) * 1.0;
    }
    //terrain_hight = test(uv) * 500.0;
    float rainfall = .0f;

//    if(uv.x > 0.5)
//    terrain_hight = (40.0 * (uv.x - 0.5));
//    else
//    terrain_hight = 0.0;

  //if(uv.x>0.6||uv.x<0.5||uv.y>0.6||uv.y<0.5) rainfall = 0.f;
      fragColor = vec4(terrain_hight,rainfall,0.0,1.f);
}
`;

export class InitialTerrainPass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'InitialTerrainPass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      u_Time: { value: 0.0 },
      u_TerrainScale: { value: 3.2 },
      u_TerrainHeight: { value: 2.0 },
      u_terrainBaseType: { value: 0 },
      u_TerrainMask: { value: 1 } // 默认使用球形遮罩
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
    // 初始化 Pass 不需要输入纹理
  }

  protected getRenderTargets(): THREE.WebGLRenderTarget | null {
    return this.textureManager.getWriteTarget('terrain');
  }

}
