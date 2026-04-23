import * as THREE from 'three';
import { FullscreenPass } from './FullscreenPass';

const vertexShader = `
  out vec2 fs_Pos;

  void main() {
    fs_Pos = position.xy;
    gl_Position = vec4(position, 1.0);
  }
`;

const fragmentShader = `
precision highp float;

uniform sampler2D color_tex;
uniform sampler2D bi_tex;
uniform sampler2D sceneDepth_tex;

out vec4 fragColor;


in vec2 fs_Pos;


void main() {

      vec2 curuv = 0.5f*fs_Pos+0.5f;
      vec4 geometry = texture(color_tex,curuv);
      vec4 scatter = texture(bi_tex,curuv);
      vec4 s_depth = texture(sceneDepth_tex, curuv);

//初始想做的是用散射贴图的 alpha (scatter.w) 在几何颜色 geometry 与散射颜色 scatter 之间插值：
//geometry：前面 pass 渲染的 terrain/water 颜色。scatter / alpha(scatter.w) 表示散射强度。
//就是标准的线性混合，alpha 越大，散射越明显。
//总之 scatter.w 用来控制要不要覆盖 geometry 颜色，scatter.xyz 是散射颜色，geometry.xyz 是原场景颜色。
      vec4 color = vec4((1.0 - scatter.w) * geometry.xyz + (scatter.w)* scatter.xyz,1.0);



      float scatteralpha = clamp(scatter.x, 0.0, 1.0);

//如果场景深度贴图 sceneDepth_tex 在当前像素为零，说明那里是背景（没有几何），就把散射全量加到 geometry 上（其实几何为空，它只是散射本身）。
//否则（前景有几何）就把散射颜色乘上 0.9 再加，稍微降低散射在实物上的强度，避免把地形过度洗白。
      if(s_depth.x == 0.0){
            color = vec4(geometry.xyz + scatter.xyz, 1.0);
      }else{
            color = vec4(geometry.xyz + scatter.xyz * 0.9, 1.0);
      }


      // simple tone mapping
      float gamma = 0.8;
      float exposure = 1.5;
//先用曝光参数 exposure 控制输出亮度，再用 gamma 修正提升对比，让结果更符合人眼和显示设备的感知。
//这样确保最终颜色落在合理范围并模拟 HDR → SDR 的效果。
//色调映射 + gamma 矫正组合

//基于 Reinhard/ACES 简化的曝光曲线，把线性 HDR 颜色压缩到 0~1 范围
      vec3 mapped = vec3(1.0) - exp(-color.xyz * exposure);
//是把颜色从线性空间转换到 gamma 空间（这里 gamma=0.8，因此 1/gamma=1.25），模拟显示设备对亮度的响应。
      mapped = pow(mapped, vec3(1.0 / gamma));


      fragColor = vec4(mapped, 1.0);
}
`;

export class CombinePass extends FullscreenPass {
  constructor() {
    super(new THREE.ShaderMaterial({
      uniforms: {
        sceneDepth_tex: { value: null },
        color_tex: { value: null },
        bi_tex: { value: null }
      },
      vertexShader,
      fragmentShader,
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false
    }));
  }

  public render(
    renderer: THREE.WebGLRenderer,
    colorTexture: THREE.Texture,
    scatterTexture: THREE.Texture,
    sceneDepthTexture: THREE.Texture,
    target: THREE.WebGLRenderTarget | null = null
  ): void {
    this.material.uniforms.color_tex.value = colorTexture;
    this.material.uniforms.bi_tex.value = scatterTexture;
    this.material.uniforms.sceneDepth_tex.value = sceneDepthTexture;
    this.renderToTarget(renderer, target);
  }
}
