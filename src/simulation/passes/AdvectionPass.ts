/**
 * 泥沙平流 Pass（半拉格朗日方法）
 * 根据速度场输运泥沙
 * 使用 MRT 输出: sediment, velocity, sedimentBlend
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { TextureManager, ManagedRenderTarget } from '../TextureManager';

const fragmentShader = `
precision highp float;

uniform sampler2D vel;
uniform sampler2D sedi;
uniform sampler2D sediBlend;
uniform sampler2D terrain;

uniform float u_SimRes;
uniform float u_timestep;
uniform float unif_advectMultiplier;

layout (location = 0) out vec4 writeSediment;
layout (location = 1) out vec4 writeVel;
layout (location = 2) out vec4 writeSediBlend;

in vec2 fs_Pos;


void main() {
    vec2 curuv = 0.5f*fs_Pos+0.5f;
    float div = 1.f/u_SimRes;
    float alpha = 1.0;
    float velscale = 1.0/1.0;

    vec4 curvel = (texture(vel,curuv));
    vec4 cursedi = texture(sedi,curuv);
    vec4 curterrain = texture(terrain,curuv);



    vec4 useVel = curvel/u_SimRes;
    //用来缩放平流（advection）速度的
    useVel *= unif_advectMultiplier * 0.5;



    vec2 oldloc = vec2(curuv.x-useVel.x*u_timestep,curuv.y-useVel.y*u_timestep);
    float oldsedi = texture(sedi, oldloc).x;
    //oldsedi = samplebilinear(oldloc,u_SimRes   );
//cursedi.x 本身就是泥沙场里“水中携带的泥沙量”
//生成 sediBlend 这张“泥沙痕迹”贴图时，希望越有水、泥沙越多的地方颜色越强，于是用 cursedi.x * curterrain.y 当作权重。
    float curSediVal = cursedi.x * curterrain.y * 0.1;
//是一张“泥沙轨迹/平滑沉积”纹理
    float sediBlendVal = texture(sediBlend, curuv).x;

//再和最新的泥沙贡献 curSediVal 做指数平均 让它缓慢跟随流动的泥沙分布，最后写回 writeSediBlend
    sediBlendVal = (sediBlendVal*1660.0 + curSediVal) / 1661.0;


    writeSediment = vec4(oldsedi, 0.0, 0.0, 1.0);
    writeVel = curvel;
    writeSediBlend = vec4(sediBlendVal, 0.0, 0.0, 1.0);
}
`;

export class AdvectionPass extends BaseSimPass {
  private copyMaterial!: THREE.ShaderMaterial;
  constructor(textureManager: TextureManager) {
    super(textureManager, 'AdvectionPass');
    this.initCopyMaterial();
  }

  protected initUniforms(): void {
    this.uniforms = {
      vel: { value: null },
      sedi: { value: null },
      sediBlend: { value: null },
      terrain: { value: null },
      u_SimRes: { value: 1024 },
      u_timestep: { value: 0.05 },
      unif_advectMultiplier: { value: 1.0 }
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
    this.uniforms.sediBlend.value = this.textureManager.getReadTexture('sedimentBlend');
    this.uniforms.terrain.value = this.textureManager.getReadTexture('terrain');
  }

  protected getRenderTargets(): ManagedRenderTarget | null {
    return this.textureManager.getWriteManagedTarget("advectionMRT"); // 使用 MRT
  }

  /**
   * 执行 Pass - 使用 MRT 同时输出到 3 个纹理
   */
  public execute(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quad: THREE.Mesh
  ): void {
    this.setupInputTextures();

    const advectionMRT = this.getRenderTargets();
    const sedimentTarget = this.textureManager.getWriteTarget('sediment');
    const velocityTarget = this.textureManager.getWriteTarget("velocity");
    const sedimentBlendTarget = this.textureManager.getWriteTarget('sedimentBlend');

    if (!advectionMRT||!sedimentTarget || !velocityTarget || !sedimentBlendTarget) {
      console.error('❌ AdvectionPass: 无法获取渲染目标');
      return;
    }

    // 渲染到MRT
    quad.material = this.material;
    renderer.setRenderTarget(advectionMRT);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    const sedimentAttachment = this.textureManager.getWriteTextureAt('advectionMRT', 0);
    const velocityAttachment = this.textureManager.getWriteTextureAt('advectionMRT', 1);
    const sedimentBlendAttachment = this.textureManager.getWriteTextureAt('advectionMRT', 2);


    if (!sedimentAttachment || !velocityAttachment || !sedimentBlendAttachment) {
      console.error('AdvectionPass: MRT attachments are missing');
      return;
    }

    this.copyAttachment(renderer, scene, camera, quad, sedimentAttachment, sedimentTarget)
    this.copyAttachment(renderer, scene, camera, quad, velocityAttachment, velocityTarget)
    this.copyAttachment(renderer, scene, camera, quad, sedimentBlendAttachment, sedimentBlendTarget)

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
            gl_Position =  vec4(position, 1.0);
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

  private copyAttachment(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quad: THREE.Mesh,
    source: THREE.Texture,
    target: THREE.WebGLRenderTarget
  ): void {
    const oldMaterial = quad.material;

    // 复制 shader 只做一件事：把 source 原样拷到 target
    this.copyMaterial.uniforms.tSource.value = source;
    quad.material = this.copyMaterial;

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    quad.material = oldMaterial;
  }

  public override dispose(): void {
    super.dispose();
    this.copyMaterial.dispose();
  }
}
