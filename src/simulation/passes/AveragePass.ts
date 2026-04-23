/**
 * AveragePass - 平滑地形以避免尖锐特征
 * 对应原版: average-frag.glsl
 * 
 * 这个 Pass 用于平滑尖锐的山脊和峡谷，防止引入腐败
 * 参考: https://github.com/Huw-man/Interactive-Erosion-Simulator-on-GPU
 *       https://github.com/karhu/terrain-erosion
 */

import * as THREE from 'three';
import { BaseSimPass } from './BaseSimPass';
import type { ManagedRenderTarget, TextureManager } from '../TextureManager';

export class AveragePass extends BaseSimPass {
  constructor(textureManager: TextureManager) {
    super(textureManager, 'AveragePass');
  }

  protected initUniforms(): void {
    this.uniforms = {
      readTerrain: { value: null },
      u_SimRes: { value: 1024 },
      unif_ErosionMode: { value: 0 },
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

        // this render pass was used soley for smoothing sharp ridges & ravines which would potentially introduce corruption
        // thanks to the references https://github.com/Huw-man/Interactive-Erosion-Simulator-on-GPU & https://github.com/karhu/terrain-erosion

   
        //layout (location = 1) out vec4 writeAvg;
        out vec4 fragColor;

        uniform float u_SimRes;
        uniform int unif_ErosionMode;
        in vec2 fs_Pos;


        vec3 calnor(vec2 uv){
            float eps = 1.f/u_SimRes;
            vec4 cur = texture(readTerrain,uv);
            vec4 r = texture(readTerrain,uv+vec2(eps,0.f));
            vec4 t = texture(readTerrain,uv+vec2(0.f,eps));
            vec4 b = texture(readTerrain,uv+vec2(0.f,-eps));
            vec4 l = texture(readTerrain,uv+vec2(-eps,0.f));
        //用中心差分
            vec3 nor = vec3(l.x - r.x, 2.0, t.x - b.x);
            nor = -normalize(nor);
            //这样得到的法线表示地形局部的坡度，用于定制阈值或判断是否需要平滑
            return nor;
        }

        //用来平滑高度图里过于尖锐的棱线/沟壑，流程：
        void main() {

            float diagonalWeight = 0.707;//≈1/√2
            float threathhold = 0.1f;
            //if(unif_rainMode == 1) threathhold = 5.0;
            float div = 1.0/u_SimRes;
            vec2 curuv = 0.5f*fs_Pos+0.5f;
            vec4 cur = texture(readTerrain,curuv);
            //float curs = texture(readSedi,curuv).x;
            //threathhold = clamp(curs * 2.0, 0.1, 2.0);
            vec3 nor = calnor(curuv);
            //float dval = abs(dot(nor, vec3(0.0, 1.0, 0.0)));
            //threathhold *= dval;

        //采样上下左右以及四个对角的高度（top/right/...），并计算当前高度与邻居高度的差值 t_d/r_d/...。
        //它把当前像素与上下左右、四个对角邻居的高度差加权平均后再取绝对值，用来衡量这一块区域的起伏有多剧烈。
        //值大说明周围高度差大（尖锐的脊或沟），值小说明地形较平缓。
            vec4 top = texture(readTerrain,curuv+vec2(0.f,div));
            vec4 topright = texture(readTerrain,curuv+vec2(div,div));
            vec4 right = texture(readTerrain,curuv+vec2(div,0.f));
            vec4 bottomright = texture(readTerrain,curuv+vec2(div,-div));
            vec4 bottom = texture(readTerrain,curuv+vec2(0.f,-div));
            vec4 bottomleft = texture(readTerrain,curuv+vec2(-div,-div));
            vec4 left = texture(readTerrain,curuv+vec2(-div,0.f));
            vec4 topleft = texture(readTerrain,curuv+vec2(-div,div));

            float t_d = cur.x - top.x;
            float r_d = cur.x - right.x;
            float b_d = cur.x - bottom.x;
            float l_d = cur.x - left.x;
            float tr_d = cur.x - topright.x;
            float br_d = cur.x - bottomright.x;
            float bl_d = cur.x - bottomleft.x;
            float tl_d = cur.x - topleft.x;


        //对角邻居比上下左右更远，欧氏距离是 √2（≈1.414）个格子，所以贡献到平均坡度时应该减小权重。
            float avg_hdiff = t_d + r_d + b_d + l_d + (tr_d + br_d + bl_d + tl_d) * diagonalWeight;
            //要得到平均值，就除以权重总和 4 * (1 + diagonalWeight)
            avg_hdiff/=(4.0 * (1.0 + diagonalWeight));
            avg_hdiff = abs(avg_hdiff);

            float avg_hdiff_4 = t_d + r_d + b_d + l_d;
            avg_hdiff_4/=4.0;
            avg_hdiff_4 = abs(avg_hdiff_4);
            // for mountain erosion mode, will create flatter plains and sharper ridges, but will lose detail in flatter regeion
            if(unif_ErosionMode == 1){
                //意味着地形起伏越大，阈值越高，只有非常尖锐的地方才会被平滑，从而保留山脉、削平凹坑。
                threathhold = avg_hdiff / 2.0;
            }
            // for polygonal looking terrain
            else if(unif_ErosionMode == 2){
                //使阈值随着平均差的立方增长；这样尖锐程度稍大就会触发平滑，地形呈现更多棱角感。
                threathhold = pow(avg_hdiff,3.0);
            }
            float cur_h = cur.x;
            float col = 0.0;
            //只有当满足平滑条件（执行了加权平均）时才设为 1
            float curWeight = 8.0;

        //检测“某个方向及其对称方向的高度差都超过阈值且同符号”，意味着当前像素比左右（或上下/对角）都更高或更低，是一条尖锐脊/槽：
        //一旦触发，就把当前高度 cur.x 和八个邻居的高度做加权平均（对角乘 diagonalWeight、中心乘 curWeight），
        //得到平滑后的 cur_h，并把 col 设为 1（用于写入 writeAvg 可视化）。
        //这样只有在尖锐的折痕上才会进行平滑，平坦或缓坡不受影响。
            //eight dir average
            if(((abs(r_d) > threathhold && abs(l_d) > threathhold)&& r_d*l_d > 0.0)||
            ((abs(t_d) > threathhold && abs(b_d) > threathhold) && t_d * b_d > 0.0)||
            ((abs(tr_d) > threathhold && abs(bl_d) > threathhold) && tr_d * bl_d > 0.0)||
            ((abs(tl_d) > threathhold && abs(br_d) > threathhold) && tl_d * br_d > 0.0)){
                cur_h = (cur.x * curWeight + top.x + right.x + bottom.x + left.x + topright.x * diagonalWeight + topleft.x * diagonalWeight + bottomleft.x * diagonalWeight + bottomright.x * diagonalWeight)/(4.0 * (1.0 + diagonalWeight) + curWeight);
                col = 1.0;
            }

        //    //four diagnal dirs
        //    if(((abs(tr_d) > threathhold && abs(bl_d) > threathhold) && tr_d * bl_d > 0.0)||
        //    ((abs(tl_d) > threathhold && abs(br_d) > threathhold) && tl_d * br_d > 0.0)){
        //        cur_h = (cur.x * curWeight + topright.x * diagonalWeight + topleft.x * diagonalWeight + bottomleft.x * diagonalWeight + bottomright.x * diagonalWeight)/(4.0 * ( diagonalWeight) + curWeight);
        //        col = 1.0;
        //    }
            //four dir average
        //    if(((pow(abs(r_d),1.0) > threathhold || pow(abs(l_d),1.0) > threathhold)&& r_d*l_d > 0.0)||
        //    ((pow(abs(t_d),1.0) > threathhold || pow(abs(b_d),1.0) > threathhold) && t_d * b_d > 0.0)){
        //        cur_h = (cur.x * curWeight + top.x + right.x + bottom.x + left.x )/(4.0+curWeight);
        //        col = 1.0;
        //    }else{
        //        col = 0.0;
        //    }

            //four dir average
        //    if(((pow(abs(r_d),1.0) > threathhold && pow(abs(l_d),1.0) > threathhold)&& r_d*l_d > 0.0)||
        //    ((pow(abs(t_d),1.0) > threathhold && pow(abs(b_d),1.0) > threathhold) && t_d * b_d > 0.0)){
        //        cur_h = (cur.x * curWeight + top.x + right.x + bottom.x + left.x )/(4.0+curWeight);
        //        col = 1.0;
        //    }


        //    threathhold = 0.1;
        //    if((abs(r_d) > threathhold) && (abs(l_d) > threathhold) && (abs(b_d) > threathhold) && (abs(t_d) > threathhold) && ((l_d > 0.0 && b_d > 0.0&& t_d > 0.0 && r_d > 0.0) || (l_d < 0.0 && b_d < 0.0&& t_d < 0.0 && r_d < 0.0))){
        //                cur_h = (cur.x * curWeight + top.x + right.x + bottom.x + left.x )/(4.0+curWeight);
        //                col = 1.0;
        //    }

            fragColor = vec4(cur_h,cur.y,cur.z,cur.w);
            //writeAvg = vec4(vec3(col), 1.0);
        }
      `,
      glslVersion: THREE.GLSL3
    });
  }

  protected setupInputTextures(): void {
    this.uniforms.readTerrain.value = this.textureManager.getReadTexture('terrain');
  }

  protected getRenderTargets(): ManagedRenderTarget | null {
    return this.textureManager.getWriteTarget('terrain');
  }
}
