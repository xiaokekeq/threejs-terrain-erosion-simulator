import * as THREE from 'three';

export class FlatMaterial extends THREE.ShaderMaterial {
    constructor() {
        const uniforms = {
            sceneDepth: { value: null },
            shadowMap: { value: null },
            u_Eye: { value: new THREE.Vector3() },
            u_Ref: { value: new THREE.Vector3() },
            u_Up: { value: new THREE.Vector3() },
            u_Dimensions: { value: new THREE.Vector2() },
            unif_LightPos: { value: new THREE.Vector3() },
            u_showScattering: { value: 0 },
            u_ViewProj: { value: new THREE.Matrix4() },
            u_sproj: { value: new THREE.Matrix4() },
            u_sview: { value: new THREE.Matrix4() },
            u_far: { value: 1000.0 },
            u_near: { value: 0.1 },
            u_ScatterWorldScale: { value: 50.0 },
            u_ScatterDepthScale: { value: 1.5 },
            u_ScatterHeightFalloff: { value: 8.0 },
            u_ScatterFogStrength: { value: 1.5 },
            u_ScatterBackgroundStepSize: { value: 2.0 },
        };
        super({
            uniforms,
            vertexShader: FlatMaterial.vertexShader(),
            fragmentShader: FlatMaterial.fragmentShader(),
            glslVersion: THREE.GLSL3,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide
        });
    }

    private static vertexShader(): string {
        return `
            precision highp float;

            out vec2 fs_Pos;
            // Fullscreen shading entry:
            // geometry pixels use scatter_m(); background pixels mix sky and
            // atmosphere, then the result is written into the scatter buffer.
            void main() {
                fs_Pos = position.xy;
                vec4 pos = vec4(position, 1.0);
                gl_Position = pos;
            }
        `;
    }

    private static fragmentShader(): string {
        return `
            precision highp float;

            uniform sampler2D sceneDepth;
            uniform sampler2D shadowMap;

            uniform vec3 u_Eye, u_Ref, u_Up;
            uniform vec2 u_Dimensions;
            uniform vec3 unif_LightPos;
            uniform int u_showScattering;

            uniform mat4 u_ViewProj;
            uniform mat4 u_sproj;
            uniform mat4 u_sview;
            uniform float u_far;
            uniform float u_near;
            uniform float u_ScatterWorldScale;
            uniform float u_ScatterDepthScale;
            uniform float u_ScatterHeightFalloff;
            uniform float u_ScatterFogStrength;
            uniform float u_ScatterBackgroundStepSize;

            in vec2 fs_Pos;
            out vec4 fragColor;

            #define FOV 45.f
            //天顶到地平线的线性渐变天空。
            vec3 sky(in vec3 rd) {
                return 1.0f * mix(vec3(0.6f, 0.6f, 0.6f), vec3(0.3f, 0.5f, 0.9f), clamp(rd.y, 0.f, 1.f));
            }
            //当视线接近太阳方向时，输出非线性亮度，让太阳形成环状光晕。
            float getSun(in vec3 rd) {
                vec3 lightpos = normalize(unif_LightPos);
                float cosine = normalize(dot(lightpos, rd));
                float sine = sqrt(1.0f - cosine * cosine);
                return max(0.0f, sine - 0.7f);
            }
            //将 非线性深度缓冲值 转换为线性世界深度。
            //输出真正的 摄像机到物体的世界距离，用于 SSAO、景深、阴影等屏幕空间效果。
            float linearDepth(float depthSample) {
                depthSample = 2.0f * depthSample - 1.0f;
                //根据透视投影矩阵公式反推真实深度。
                float zLinear = 2.0f * u_near * u_far / (u_far + u_near - depthSample * (u_far - u_near));
                return zLinear;
            }

            //用于抖动的bayer矩阵
            //bayer matrix for dithering

                //maxiterations for bayer matrix, maximum value is number of bits of your data type?
                //for crepuscular ray dithering [1..3] iterations are enough
                //because it is basically "noisy scattering" so  any patterns in it are "just fine"
            //根据像素坐标生成 Bayer 抖动值
            //抖动体积光（代码就是为 crepuscular rays 准备的）
            #define iterBayerMat 1  //iterBayerMat = 1 表示只使用 2×2 Bayer 矩阵
            #define bayer2x2(a) (4-(a).x-((a).y<<1))%4    //(4-x-y*2)%4标准 Bayer 2×2 dither matrix。
            //return bayer matris (bitwise operands for speed over compatibility)
            float GetBayerFromCoordLevel(vec2 pixelpos) {
                ivec2 p = ivec2(pixelpos); //把 pixelpos 转成 int  pixelpos=(37.2, 88.9) → p=(37,88)
                int a = 0;
                for(int i = 0; i < iterBayerMat; i++) {
                    a += bayer2x2(p >> (iterBayerMat - 1 - i) & 1) << (2 * i);  //取当前 Bayer 层级的最低 bit p >> 0 → p ，p & 1 → 提取 x,y 的最低位

                }
                return float(a) / float(2 << (iterBayerMat * 2 - 1));
            }
            //https://www.shadertoy.com/view/XtV3RG

            //analytic bayer over 2 domains, is unrolled loop of GetBayerFromCoordLevel().
            //but in terms of reusing subroutines, which is faster,while it does not extend as nicely.
            //利用小 Bayer pattern 按比例缩放，加权后叠加生成更大的 Bayer matrix。 大矩阵 = 低频（粗糙）bayer × 权重 + 高频（细节）
            //bayer(N) = bayer(N/2)(a * 0.5) * (1/N) + bayer(N/2)(a)/大 Bayer = 小 Bayer（缩放后） × 权重 + 小 Bayer（原始）  上下两种表述一样的，高频低频与小bayer
            //缩放采样的小 Bayer → 决定大矩阵的主要分块结构（低频）, 原始频率的小Bayer → 添加像素级细节（高频）
            float bayer2(vec2 a) {
                a = floor(a);
                return fract(dot(a, vec2(.5f, a.y * .75f)));
            }
            float bayer4(vec2 a) {
                return bayer2(.5f * a) * .25f + bayer2(a);
            }
            float bayer8(vec2 a) {
                return bayer4(.5f * a) * .25f + bayer2(a);
            }
            float bayer16(vec2 a) {
                return bayer4(.25f * a) * .0625f + bayer4(a);
            }
            float bayer32(vec2 a) {
                return bayer8(.25f * a) * .0625f + bayer4(a);
            }
            float bayer64(vec2 a) {
                return bayer8(.125f * a) * .015625f + bayer8(a);
            }
            float bayer128(vec2 a) {
                return bayer16(.125f * a) * .015625f + bayer8(a);
            }
            #define dither2(p)   (bayer2(  p)-.375      )
            #define dither4(p)   (bayer4(  p)-.46875    )
            #define dither8(p)   (bayer8(  p)-.4921875  )
            #define dither16(p)  (bayer16( p)-.498046875)
            #define dither32(p)  (bayer32( p)-.499511719)
            #define dither64(p)  (bayer64( p)-.49987793 )
            #define dither128(p) (bayer128(p)-.499969482)
            //https://www.shadertoy.com/view/4ssfWM

            //3 ways to approach a bayer matrix for dithering (or for loops within permutations)
            float iib(vec2 u) {
                return dither16(u);//analytic bayer, base2
                //return GetBayerFromCoordLevel(u*999.);//iterative bayer
                //optionally: instad just use bitmap of a bayer matrix: (LUT approach)
                //return texture(iChannel1,u/iChannelResolution[1].xy).x;
            }

            // ====================== Raleigh scattering ========================
            // reference https://github.com/wwwtyro/glsl-atmosphere

            #define PI 3.141592
            #define iSteps 8
            #define jSteps 1

            //ray–sphere intersection, 射线与球相交
            vec2 rsi(vec3 r0, vec3 rd, float sr) {
                // ray-sphere intersection that assumes
                // the sphere is centered at the origin.
                // No intersection when result.x > result.y
                float a = dot(rd, rd);
                float b = 2.0f * dot(rd, r0);
                float c = dot(r0, r0) - (sr * sr);
                float d = (b * b) - 4.0f * a * c;
                if(d < 0.0f)
                    return vec2(1e5f, -1e5f);
                return vec2((-b - sqrt(d)) / (2.0f * a), (-b + sqrt(d)) / (2.0f * a));
            }

            //大气散射（Atmospheric Scattering）核心函数
            //沿视线（primary ray）采样每一点，再从该点沿太阳方向（secondary ray）采样光线能到达的量，综合 Rayleigh/Mie 散射，得到天空颜色。
            vec3 atmosphere(vec3 r, vec3 r0, vec3 pSun, float iSun, float rPlanet, float rAtmos, vec3 kRlh, float kMie, float shRlh, float shMie, float g) {
                // Normalize the sun and view directions.
                pSun = normalize(pSun);
                r = normalize(r);

                // Calculate the step size of the primary ray.
                //视线与大气球壳相交，得到进入 t₀ 和离开 t₁。
                vec2 p = rsi(r0, r, rAtmos);
                if(p.x > p.y)
                    return vec3(0, 0, 0);
                //视线撞到星球表面之前就结束（地面不会让光线继续）。
                p.y = min(p.y, rsi(r0, r, rPlanet).x);
                //沿视线（primary ray）采样
                float iStepSize = (p.y - p.x) / float(iSteps);

                // Initialize the primary ray time.
                float iTime = 0.0f;

                // Initialize accumulators for Rayleigh and Mie scattering.
                vec3 totalRlh = vec3(0, 0, 0);
                vec3 totalMie = vec3(0, 0, 0);

                // Initialize optical depth accumulators for the primary ray.
                float iOdRlh = 0.0f;// 累积的 Rayleigh 光学深度
                float iOdMie = 0.0f;// 累积的 Mie 光学深度

                // Calculate the Rayleigh and Mie phases.
                //在光学和大气物理学中，'phases'通常指瑞利散射和米散射的不同相位状态。
                float mu = dot(r, pSun); // 视线方向与太阳的夹角
                float mumu = mu * mu;
                float gg = g * g;
                float pRlh = 3.0f / (16.0f * PI) * (1.0f + mumu);  // Rayleigh 相函数   蓝色 → 强烈前后对称散射
                float pMie = 3.0f / (8.0f * PI) * ((1.0f - gg) * (mumu + 1.0f)) / (pow(1.0f + gg - 2.0f * mu * g, 1.5f) * (2.0f + gg));   // Mie 相函数  白色 → 强正向散射

                // Sample the primary ray.
                //沿视线积分
                for(int i = 0; i < iSteps; i++) {

                    // Calculate the primary ray sample position.
                    //视线上的采样点
                    vec3 iPos = r0 + r * (iTime + iStepSize * 0.5f);

                    // Calculate the height of the sample.
                    float iHeight = length(iPos) - rPlanet;

                    // Calculate the optical depth of the Rayleigh and Mie scattering for this step.
                    //Rayleigh / Mie 的密度是不同的指数衰减模型
                    float odStepRlh = exp(-iHeight / shRlh) * iStepSize;
                    float odStepMie = exp(-iHeight / shMie) * iStepSize;

                    // Accumulate optical depth.
                    iOdRlh += odStepRlh;
                    iOdMie += odStepMie;

                    // Calculate the step size of the secondary ray.
                    //从 iPos 出发，沿太阳方向射线，一直采样到离开大气层。
                    float jStepSize = rsi(iPos, pSun, rAtmos).y / float(jSteps);

                    // Initialize the secondary ray time.
                    float jTime = 0.0f;

                    // Initialize optical depth accumulators for the secondary ray.
                    float jOdRlh = 0.0f;
                    float jOdMie = 0.0f;

                    // Sample the secondary ray.
                    //太阳光穿过大气 → 衰减多少
                    for(int j = 0; j < jSteps; j++) {

                        // Calculate the secondary ray sample position.
                        vec3 jPos = iPos + pSun * (jTime + jStepSize * 0.5f);

                        // Calculate the height of the sample.
                        float jHeight = length(jPos) - rPlanet;

                        // Accumulate the optical depth.
                        jOdRlh += exp(-jHeight / shRlh) * jStepSize;
                        jOdMie += exp(-jHeight / shMie) * jStepSize;

                        // Increment the secondary ray time.
                        jTime += jStepSize;
                    }

                    // Calculate attenuation.
                    //光从太阳到 iPos 再到眼睛，会被空气吸收：
                    vec3 attn = exp(-(kMie * (iOdMie + jOdMie) + kRlh * (iOdRlh + jOdRlh)));

                    // Accumulate scattering.
                    totalRlh += odStepRlh * attn;
                    totalMie += odStepMie * attn;

                    // Increment the primary ray time.
                    iTime += iStepSize;

                }

                // Calculate and return the final color.
                return iSun * (pRlh * kRlh * totalRlh + pMie * kMie * totalMie);
            }

            // my ray march

            vec4 Wrld2Screen(vec3 pos) {
                vec4 clipSpacePos = u_ViewProj * vec4(pos, 1.0f);
                clipSpacePos = clipSpacePos / clipSpacePos.w;
                clipSpacePos.x = (clipSpacePos.x + 1.0f) / 2.0f;
                clipSpacePos.y = (1.0f - clipSpacePos.y) / 2.0f;
                clipSpacePos.z = (clipSpacePos.z + 1.0f) / 2.0f;// d
                return clipSpacePos;
            }

            vec4 Screen2Light(vec3 pos) {
                vec4 lightSpacePos = u_sproj * u_sview * vec4(pos, 1.0f);// 世界 -> 光源视图 -> 光源投影
                lightSpacePos = lightSpacePos / lightSpacePos.w; // 透视除法 -> NDC [-1,1]
                //*0.5 + 0.5 -> 将 NDC [-1,1] 映射到纹理空间 [0,1]，因为 shadow map 用纹理坐标采样
                lightSpacePos = lightSpacePos * 0.5f + 0.5f; // [-1,1] -> [0,1]
                return lightSpacePos;
            }

            #define SCATTER_MARCH_STEPS 16

            //col：最终光线散射后的颜色（RGBA）。
            // Core screen-space volumetric routine.
            // Reconstruct a camera ray, march forward, and accumulate scatter.
            vec4 scatter_m(vec3 ro, vec3 rd) {

                //fs_Pos 是片元着色器中的屏幕坐标 [-1,1]，转成 [0,1]。
                vec2 uv = 0.5f * fs_Pos + 0.5f;
                // Scene depth from the camera view is the stop condition for the
                // primary march along this pixel's view ray.
                vec3 sceneDepthValue = texture(sceneDepth, uv).xyz;
                //将深度线性化，用于计算射线最大可行程。
                float linearSceneDepthVal = linearDepth(sceneDepthValue.x); // max length can travel for this specific ray
                //光线的衰减
                // Convert raw view depth into a scene-scale-relative value so
                // scatter tuning still behaves after changing terrain size.
                float normalizedSceneDepthVal = linearSceneDepthVal / max(u_ScatterWorldScale, 0.0001f);
                float rayAttenuation = normalizedSceneDepthVal * u_ScatterDepthScale;

                float stepSize = ((linearSceneDepthVal + 0.01f) / float(SCATTER_MARCH_STEPS));
                if(sceneDepthValue.x == 0.0f) {
                    stepSize = u_ScatterBackgroundStepSize;
                    rayAttenuation = 1.0f;
                }
                rayAttenuation = clamp(rayAttenuation, 0.0f, 1.0f);

                //雾和散射参数初始化
                vec4 col = vec4(0.0f);
                vec3 fog_col = u_ScatterFogStrength * vec3(0.6f, 0.6f, 0.6f) * rayAttenuation;
                float fog_alpha = rayAttenuation;
                //对应透明度累加。
                float scatter_alpha_acc_all = fog_alpha / float(SCATTER_MARCH_STEPS);     //每步平均分配的 alpha。
                //近处（1/14） 和 远处（13/14），控制散射的视觉效果。
                float scatter_alpha_acc = scatter_alpha_acc_all * 1.0f / 14.0f; //每步内部贡献，约占总步 alpha 1 / 14。
                float scatter_alpha_acc_out = scatter_alpha_acc_all * 13.0f / 14.0f;  //每步外部贡献，约占总步 alpha 的 13/14。

                //用于光线内部和外部散射累加。
                vec3 scatter_col_acc_all = fog_col / float(SCATTER_MARCH_STEPS);//平均到每步上，每步的颜色累积量。
                vec3 scatter_col_acc = scatter_col_acc_all * 1.0f / 4.0f;  //内部贡献颜色（近处，弱）。
                vec3 scatter_col_acc_out = scatter_col_acc_all * 13.0f / 14.0f;  //外部贡献颜色（远处，强）。

                //使用 Bayer 抖动打散采样，减少条纹。  初始采样位置 pos 会偏移一点，以避免重复采样纹理造成 alias。
                // Start each march with a small Bayer jitter. This trades hard
                // banding for noise that the bilateral blur can smooth later.
                float dither = iib(gl_FragCoord.xy);
                vec3 pos = ro + rd * stepSize * dither;
            //pos = ro;
                int i = 1;
                for(i = 1; i < SCATTER_MARCH_STEPS; ++i) {

                    //：y 越高，散射越弱（类似大气衰减）。
                    float heightAtten = exp(-max(pos.y, 0.0f) / max(u_ScatterHeightFalloff, 0.0001f));
                    col += heightAtten * vec4(scatter_col_acc, scatter_alpha_acc);

                    pos += rd * stepSize;

                    vec4 clipSpacePos = Wrld2Screen(pos);
            //        vec3 clipSpaceRdVec = Wrld2Screen(rd * stepSize).xyz;
            //        float clipSpaceStepSize = length(clipSpaceRdVec);

                    // Project the marched world-space sample into the light
                    // camera so we can compare it against light depth.
                    vec4 lightSpacePos = Screen2Light(pos);
                    float texsize = 1.0f / 4096.0f;
                    float shadowMapDepth = texture(shadowMap, lightSpacePos.xy).x;

                    if(lightSpacePos.x <= 0.0f || lightSpacePos.x >= 1.0f || lightSpacePos.y <= 0.0f || lightSpacePos.y >= 1.0f) {
                        shadowMapDepth = 0.0f;
                    }
                    //被遮挡 → 增加散射（光被挡住了，光线散射更多）。
                    //shadowMapDepth 存储的光源视角深度（阴影贴图）。 lightSpacePos 当前采样点在光源视角下的深度。
                    //采样点被物体挡住 → 增加散射
                    // shadowMapDepth == 0.0f而是一种 美术上处理 shadow map 空缺的技巧   光源方向没有物体 → 也当作被挡住 → 增加散射
                    if(lightSpacePos.z < shadowMapDepth || shadowMapDepth == 0.0f) {
                        // Lit sample: accumulate the stronger out-scatter term.
                        col += vec4(scatter_col_acc_out, scatter_alpha_acc_out);
                    } else {
                        //光线可直达当前点 → 散射不那么强 → 减少散射贡献， diff = 当前点深度 - 阴影贴图深度 → 距离差 → 控制减少幅度
                        //除以步长，保证每步减量按距离比例缩放
                        float diff = linearDepth(lightSpacePos.z) - linearDepth(shadowMapDepth);
                        col -= 2.0f * diff * vec4(scatter_col_acc_out, scatter_alpha_acc_out) / max(stepSize, 0.001f);

                    }
                    //如果光线走到物体之前，就停止散射累加。  避免穿透物体的错误散射
                    if(sceneDepthValue.x < clipSpacePos.z && sceneDepthValue.x != 0.0f) {
                        // Once the marched point goes behind visible geometry,
                        // stop so fog does not leak through terrain edges.

                        //col -= diff * vec4(scatter_col_acc,scatter_alpha_acc) / max(stepSize, 0.001f);
                        break;
                    }
                    //vec3 attn = exp( -)

                }

                col = clamp(col, vec4(0.0f), vec4(1.0f));

                return col;
            }

            //体积散射 + 大气散射 + 天空渲染 + 深度混合 的组合。
            void main() {
                vec2 uv = 0.5f * fs_Pos + 0.5f;
                vec3 sceneDepthValue = texture(sceneDepth, uv).xyz;
                float vsceneDepthValue = linearDepth(sceneDepthValue.x);

                //计算当前像素的 ray direction   视锥体反投影：
                float sx = (2.f * gl_FragCoord.x / u_Dimensions.x) - 1.f;
                float sy = 1.f - (2.f * gl_FragCoord.y / u_Dimensions.y);
                float len = length(u_Ref - u_Eye);
                vec3 forward = normalize(u_Ref - u_Eye);
                vec3 right = cross(forward, u_Up);
                vec3 V = u_Up * len * tan(FOV / 2.f);
                vec3 H = right * len * (u_Dimensions.x / u_Dimensions.y) * tan(FOV / 2.f);
                //最终得到屏幕像素对应的“成像平面点”
                vec3 p = u_Ref + sx * H - sy * V;

                vec3 rd = normalize(p - u_Eye);
                vec3 ro = u_Eye;

                float planetScale = 1.0f;

                gl_FragDepth = 0.01f;

                float angle = dot(normalize(unif_LightPos), vec3(0.0f, 1.0f, 0.0f));
                vec3 hue = mix(vec3(255.0f, 255.0f, 240.0f) / 256.0f, vec3(255.0f, 100.0f, 20.0f) / 256.0f, 1.0f - angle);

                vec4 finalCol = vec4(0.0f, 0.0f, 0.0f, 1.0f);//vec4(0.0,0.0,0.0,1.0);
                //是否启用散射
                if(u_showScattering == 0) {
                    finalCol = vec4(0.0f, 0.0f, 0.0f, 0.0f);
                    gl_FragDepth = 0.99999f;
                } else {
                    //计算体积散射
                    finalCol = scatter_m(ro, rd);
                    //雾的后处理  这是 雾的指数消散：C = 1 - exp(-x)，用于让光更柔。
                    finalCol.xyz = vec3(1.0f) - exp(-finalCol.xyz * 2.0f); //fog fall off
                    //人为让雾更容易积累（亮部更亮）。
                    finalCol.xyz = pow(finalCol.xyz, vec3(2.0f)); // make fog more esay to accumulate based on dis

                    //太阳方向调节雾的颜色
                    //当视线方向接近太阳时：  前向散射更强  雾颜色从灰变成金黄色
                    float sunAmount = max(dot(rd, normalize(unif_LightPos)), 0.0f);
                    finalCol.xyz *= mix(vec3(0.6f, 0.6f, 0.6f) * 0.6f, hue, pow(sunAmount, 8.0f));
                    finalCol.w *= 1.0f;
                    //因为体积散射在前面累加后：有可能超过 1（太亮）  或累减后小于 0（负值）
                    finalCol.w = clamp(finalCol.w, 0.0f, 1.0f);
                    //finalCol.w *=  1.0 - exp(-finalCol.w * 2.0);
                }
                //如果深度图 = 0 → 当前像素是背景 → 渲染天穹
                if(sceneDepthValue.x == 0.0f) {
                    vec3 color = sky(rd);
                    //finalCol.w = 0.0;
                    if(u_showScattering == 1) {
                        //这是典型的 Eric Bruneton 大气模型：
                        color = atmosphere(normalize(rd), // normalized ray direction
                        vec3(0, 6371e3f, 0) * planetScale + vec3(0.0f, 0.0f, 0.0f) + ro, // ray origin
                        unif_LightPos, // position of the sun
                        20.0f, // intensity of the sun
                        6371e3f * planetScale, // radius of the planet in meters
                        6871e3f * planetScale, // radius of the atmosphere in meters
                        1.0f * vec3(5.5e-6f, 13.0e-6f, 22.4e-6f), // Rayleigh scattering coefficient
                        1.0f * 21e-6f, // Mie scattering coefficient
                        8e3f * planetScale, // Rayleigh scale height
                        2.4e3f * planetScale, // Mie scale height
                        0.958f// Mie preferred scattering direction
                        );
                        finalCol.xyz = mix(max(color, vec3(0.0f, 0.0f, 0.0f)), finalCol.xyz, 0.8f * finalCol.w);
                        finalCol.w = 1.0f;
                    } else {
                        finalCol.xyz = color;
                        finalCol.w = 1.0f;
                    }

                }

                //finalCol = mix(finalCol, vec4(1.0,1.0,0.9,1.0), 3.0 * getSun(rd));
                //gamma 校正输出  这是 γ = 2.0 的 gamma correction。
                fragColor = vec4(pow(vec3(finalCol.xyz), vec3(1.0f / 2.0f)), finalCol.w);
                //out_Col = vec4(sceneDepthValue,1.0);
            }

        `;
    }

    setEye(pos: THREE.Vector3): void {
        this.uniforms.u_Eye.value.copy(pos);
    }

    setRef(pos: THREE.Vector3): void {
        this.uniforms.u_Ref.value.copy(pos);
    }

    setUp(pos:THREE.Vector3):void {
        this.uniforms.u_Up.value.copy(pos);
    }

    setDimensions(dimensions: THREE.Vector2): void {
        this.uniforms.u_Dimensions.value.copy(dimensions);
    }

    setLightPos(pos: THREE.Vector3): void {
        this.uniforms.unif_LightPos.value.copy(pos);
    }

    setShowScattering(show: number): void {
        this.uniforms.u_showScattering.value = show;
    }

    setViewProj(proj: THREE.Matrix4): void {
        this.uniforms.u_ViewProj.value.copy(proj);
    }

    setSproj(proj: THREE.Matrix4): void {
        this.uniforms.u_sproj.value.copy(proj);
    }

    setSview(view: THREE.Matrix4): void {
        this.uniforms.u_sview.value.copy(view);
    }

    setFar(far: number): void {
        this.uniforms.u_far.value = far;
    }

    setNear(near: number): void {
        this.uniforms.u_near.value = near;
    }

    setScatterWorldScale(scale: number): void {
        this.uniforms.u_ScatterWorldScale.value = scale;
    }

    setScatterDepthScale(scale: number): void {
        this.uniforms.u_ScatterDepthScale.value = scale;
    }

    setScatterHeightFalloff(falloff: number): void {
        this.uniforms.u_ScatterHeightFalloff.value = falloff;
    }

    setScatterFogStrength(strength: number): void {
        this.uniforms.u_ScatterFogStrength.value = strength;
    }

    setScatterBackgroundStepSize(stepSize: number): void {
        this.uniforms.u_ScatterBackgroundStepSize.value = stepSize;
    }
}
