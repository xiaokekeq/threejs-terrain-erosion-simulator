import * as THREE from 'three';
import { FullscreenPass } from './FullscreenPass';

const vertexShader = `
  out vec2 fs_Pos;

  void main() {
    fs_Pos = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;

uniform sampler2D scatter_tex;
uniform sampler2D scene_depth;


uniform float evapod;
uniform vec2 u_Dimensions;
uniform int u_isHorizontal;
uniform float u_far;
uniform float u_near;

out vec4 fragColor;




in vec2 fs_Pos;

#define GAUSS_BLUR_DEVIATION 1.5
#define FULL_RES_BLUR_KERNEL_SIZE 5
#define PI 3.1415926
#define BLUR_DEPTH_FACTOR 0.05

//计算标准一维高斯函数的权重：系数 1/√(2πσ²) 乘 exp(-(offset²)/(2σ²))。
//offset 是当前采样相对中心的距离
//deviation（实际上是标准差 σ）基于 kernel 大小 (FULL_RES_BLUR_KERNEL_SIZE / GAUSS_BLUR_DEVIATION)。
//高斯权重给越靠近中心的样本更大权重，越远越小，从而实现平滑、无锐利边缘的模糊。
float GaussianWeight(float offset, float deviation)
{

      float weight = 1.0f / sqrt(2.0f * PI * deviation * deviation);
      weight *= exp(-(offset * offset) / (2.0f * deviation * deviation));
      return weight;
}

float linearDepth(float depthSample)
{
      //结果 zLinear 就是从相机出发沿视线方向的实际距离（线性），可以用于比较深度差、做雾或 bilateral blur 的权重，避免 NDC 深度非线性的影响。
      depthSample = 2.0 * depthSample - 1.0;
      float zLinear = 2.0 * u_near * u_far / (u_far + u_near - depthSample * (u_far - u_near));
      return zLinear;
}

//对散射贴图做一维双边模糊  像高斯模糊一样做平滑，但碰到深度不连续处就不混合，避免越过边缘。
vec4 BilateralBlur(vec2 curuv, vec2 dir){
      const float deviation = float(FULL_RES_BLUR_KERNEL_SIZE) / float(GAUSS_BLUR_DEVIATION); //确定高斯核的标准差。  deviation 越小 → 高斯分布越“尖锐”。
      //用于后面做深度差异权重
      vec4 centerColor = texture(scatter_tex,curuv);//取中心像素颜色
      float centerDepth = linearDepth(texture(scene_depth,curuv).x);//线性深度。
      vec4 color = centerColor;
      float weightSum = 0.0;
      float weight = GaussianWeight(0.0, deviation);
      float al = centerColor.w;
      color *= weight;
      weightSum += weight;
      //“左半部分”采样  差值越远，权重越小 → 高斯模糊的空间权重。  目的就是防止不同物体被加上模糊
      for(int i = -FULL_RES_BLUR_KERNEL_SIZE; i< 0; i+= 1){
            vec2 offset = dir * float(i);
            vec4 sampleColor = texture(scatter_tex,curuv + offset / u_Dimensions);

            float sampleDepth = linearDepth(texture(scene_depth,curuv + offset / u_Dimensions).x);
            //这是双边模糊里深度的权重，深度差越大，w 越小，避免跨越深度边缘。
            float deptDiff = abs(centerDepth - sampleDepth);
            float dpFactor = deptDiff * BLUR_DEPTH_FACTOR;
            //保护深度边缘，不要跨物体 blur  深度相似度
            float w = exp(-(dpFactor * dpFactor));
            //空间高斯权重 × 深度相似度权重
            weight = GaussianWeight(float(i), deviation) * w;
            color += weight * sampleColor;
            al += weight * sampleColor.w;
            weightSum += weight;
      }
      for(int i = 1; i< FULL_RES_BLUR_KERNEL_SIZE; i+= 1){
            vec2 offset = dir * float(i);
            vec4 sampleColor = texture(scatter_tex,curuv + offset / u_Dimensions);

            float sampleDepth = linearDepth(texture(scene_depth,curuv + offset / u_Dimensions).x);
            float deptDiff = abs(centerDepth - sampleDepth);
            float dpFactor = deptDiff * BLUR_DEPTH_FACTOR;
            float w = exp(-(dpFactor * dpFactor));


            weight = GaussianWeight(float(i), deviation) * w;
            color += weight * sampleColor;
            al += weight * sampleColor.w;
            weightSum += weight;
      }
      color /= weightSum;
      al /= weightSum;

      color.w = 1.0;
      return color;

}

void main() {

      vec2 curuv = 0.5f*fs_Pos+0.5f;

      vec4 scatter = texture(scatter_tex,curuv);

      vec4 final_colour = vec4(0.0);
//可分离（Separable）双边模糊（Bilateral Blur），水平一次 + 垂直一次
//二维高斯模糊  拆成 两次一维高斯模糊（O(2n)）：
      if(u_isHorizontal==0){
            final_colour = BilateralBlur(curuv, vec2(1.0,0.0));
      }else{
            final_colour = BilateralBlur(curuv, vec2(0.0,1.0));
      }

      fragColor = final_colour;
}
`;

export class BilateralBlurPass extends FullscreenPass {
  constructor(width: number, height: number) {
    super(new THREE.ShaderMaterial({
      uniforms: {
        scatter_tex: { value: null },
        scene_depth: { value: null },
        u_Dimensions: { value: new THREE.Vector2(width, height) },
        u_isHorizontal: { value: 0 },
        u_far: { value: 1000.0 },
        u_near: { value: 0.1 }
      },
      vertexShader,
      fragmentShader,
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false
    }));
  }

  public setSize(width: number, height: number): void {
    this.material.uniforms.u_Dimensions.value.set(width, height);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scatterTexture: THREE.Texture,
    sceneDepthTexture: THREE.Texture,
    isHorizontal: boolean,
    near: number,
    far: number,
    target: THREE.WebGLRenderTarget
  ): void {
    this.material.uniforms.scatter_tex.value = scatterTexture;
    this.material.uniforms.scene_depth.value = sceneDepthTexture;
    this.material.uniforms.u_isHorizontal.value = isHorizontal ? 1 : 0;
    this.material.uniforms.u_near.value = near;
    this.material.uniforms.u_far.value = far;
    this.renderToTarget(renderer, target);
  }
}
