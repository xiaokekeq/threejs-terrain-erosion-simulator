# threeErosion 项目复习笔记

## 项目一句话概括

这是一个基于 GPU 多 Pass 的地形侵蚀与渲染项目。前半段通过 simulation pass 更新高度、水量、速度、泥沙等状态纹理，后半段再把这些纹理渲染成地形、水面、深度、阴影和体积散射，最后做后处理合成输出。

## 项目核心结构

项目可以分成两大部分：

1. 仿真部分
   - 目标：更新“状态纹理”
   - 代表模块：
     - `src/simulation/SimulationEngine.ts`
     - `src/simulation/passes/*`

2. 渲染部分
   - 目标：把状态纹理变成最终画面
   - 代表模块：
     - `src/core/App.ts`
     - `src/rendering/materials/*`
     - `src/rendering/postprocessing/*`

## 一帧里做了什么

一帧大致分成两段：先算数据，再出画面。

### 1. Simulation Pass

由 `SimulationEngine.update()` 驱动，主要顺序是：

1. `RainPass`
   - 加水
   - 可选做雨滴侵蚀入口
2. `FluxPass`
   - 计算水流通量
3. `WaterUpdatePass`
   - 更新水量和速度
4. `SedimentPass`
   - 决定侵蚀还是沉积
5. `AdvectionPass / MacCormackPass`
   - 进行泥沙输运
6. `Thermal` 相关 pass
   - 处理热力侵蚀
7. `EvaporationPass`
   - 蒸发水量
8. `AveragePass`
   - 做地形平滑整形

### 2. Rendering / PostProcess

由 `App.ts` 主循环驱动，主要顺序是：

1. 把最新 simulation 结果更新到地形和水材质
2. 渲染 `sceneDepth`
3. 渲染 `shadowMap`
4. 渲染 `sceneColor`
5. 渲染 `scatter`
6. 对 `scatter` 做 bilateral blur
7. `combine` 合成最终结果到屏幕

## 关键数据纹理

这几个状态最重要：

- `terrain.r`
  - 地形高度
- `terrain.g`
  - 水量
- `sediment.x`
  - 泥沙量
- `velocity`
  - 水流速度

理解这个项目时，要始终记住：

- 前半段 Pass 在改这些数据
- 后半段 Pass 在把这些数据画出来

## 几个最关键的 Pass

### `SedimentPass`

位置：

- `src/simulation/passes/SedimentPass.ts`

作用：

- 根据坡度和流速，计算当前水流理论上能携带多少泥沙
- 如果理论携带量大于当前泥沙量，就侵蚀地形
- 如果当前泥沙量大于理论携带量，就沉积回地形

这是项目里最能体现“侵蚀逻辑”的 Pass。

### `AveragePass`

位置：

- `src/simulation/passes/AveragePass.ts`

作用：

- 不是主侵蚀
- 更像是地形整形和平滑
- 当前 `erosionMode` 只影响这一条链路

### `SceneDepthPass`

位置：

- `src/rendering/postprocessing/SceneDepthPass.ts`

作用：

- 渲染当前相机视角下的地形深度
- 后续给散射和双边模糊提供几何深度参考

注意：

- 它没有手动创建 geometry
- 它是直接复用 `terrainMesh` 的 geometry
- 只是临时把材质换成深度材质后再 `renderer.render(scene, camera)`

### `ShadowMapPass`

作用：

- 从光源相机视角渲染深度
- 给散射判断“某个采样点能不能见到光”

### `FlatMaterial / scatter`

位置：

- `src/rendering/materials/FlatMaterial.ts`

作用：

- 这是体积散射的核心 shader
- 会为当前屏幕像素重建视线
- 沿视线 march
- 用 `sceneDepth` 决定何时停止
- 用 `shadowMap` 判断某个采样点是否见光
- 将散射累计成一张 `scatter texture`

## `sceneColor / sceneDepth / shadowMap / scatter` 的区别

### `sceneColor`

- 几何颜色底图
- 主要给最终 `combine` 用
- 本身不负责物理判断

### `sceneDepth`

- 相机视角深度图
- 告诉散射：这条视线在什么时候遇到几何体，什么时候应该停止
- 也给 bilateral blur 做边缘保护

### `shadowMap`

- 光源视角深度图
- 告诉散射：当前 march 到的采样点能不能见到光

### `scatter`

- 不是物体表面颜色
- 是“空气中的亮度”
- 本质是体积散射结果

## 为什么需要 Blur

散射是 ray march 算出来的，天然会有：

- 离散采样痕迹
- 条纹
- 噪点

所以需要 blur 把它变得更像连续的空气和雾。

### 为什么只模糊 `scatter`

因为：

- 地形和水体几何边缘应该保持清晰
- 只有空气的散射部分应该柔和

### 为什么用 bilateral blur

因为普通 blur 会跨物体边缘乱糊。  
bilateral blur 会参考 `sceneDepth`，尽量避免跨深度边界混合。

## 为什么需要 `FullscreenPass`

`FullscreenPass` 不是业务效果本身，而是全屏后处理的通用封装。

位置：

- `src/rendering/postprocessing/FullscreenPass.ts`

它内部封装了：

- 一个正交相机
- 一个铺满屏幕的 quad
- 一个专门用于后处理的小 scene
- 一个 `renderToTarget()` 方法

当前主要给这些 Pass 用：

- `BilateralBlurPass`
- `CombinePass`
- `DebugTexturePass`

## 为什么需要 fullscreen quad

后处理不是在画地形，而是在“对整张屏幕的每个像素再执行一次 fragment shader”。  
GPU 要执行 fragment shader，必须有一个被光栅化的几何体，这个载体就是 fullscreen quad。

所以：

- 地形 mesh 是给场景几何用的
- fullscreen quad 是给后处理 shader 用的

## 为什么 blur 需要 A / B 两张纹理

因为不能一边从同一张纹理采样，一边又把结果写回同一张纹理。  
所以 blur 需要 ping-pong：

1. 输入 `scatterTarget`，输出 `blurTargetA`
2. 输入 `blurTargetA`，输出 `blurTargetB`

## 为什么 `blurPassCount = 4`

这里不是 4 个方向，而是横竖交替运行 4 次，也就是两组：

1. 横向
2. 纵向
3. 横向
4. 纵向

作用是：

- 扩大有效模糊半径
- 更稳定地压掉散射噪点和条纹

## 散射为什么看起来像“贴在 terrain 上”

本质上不是贴在 terrain 材质上，而是：

- `scatter` 是屏幕空间纹理
- 但它的有效累积区域主要发生在“相机到地形之间的空气里”
- 一旦 march 到地形后面就会停止

所以视觉上会觉得散射集中在 terrain 附近。

## 天空渐变从哪里来

主来源是 `FlatMaterial` 背景分支：

- 当 `sceneDepth == 0` 时，当前像素表示背景天空
- 这时 shader 会走 `sky(rd)` 和 `atmosphere(...)`

所以这个项目里的天空不是简单背景色，而是 scatter pass 自己画出来的。

## Erosion 面板里的参数怎么理解

### `Kc`

- 输运能力
- 表示水理论上最多能带多少泥沙

### `Ks`

- 侵蚀速度
- 当水还“能继续搬”时，从地形里挖走材料的速度

### `Kd`

- 沉积速度
- 当水带的泥沙超过携带能力时，把泥沙放回地形的速度

### 面试表达

可以直接说：

> `Kc` 决定携带能力上限，`Ks` 决定侵蚀速率，`Kd` 决定沉积速率。

## `erosionMode` 的真实含义

这个项目里 `erosionMode` 不是全局侵蚀模式。  
目前它只影响 `AveragePass` 的平滑阈值逻辑。

所以当前更准确的理解是：

- 它更像“平滑策略模式”
- 而不是真正切换整套水蚀算法

这也是为什么它放在 UI 的 `Erosion` 里会有误导性。

## UI 里容易误解的点

### `Rendering -> Debug Mode`

- 这是 terrain 材质调试
- 调试结果会显示在 terrain 表面

### `Atmosphere -> PostFX Debug`

- 这是全屏后处理调试
- 用来看 `SceneDepth / Scatter / SceneColor / Combine`

## 雪和森林参数为什么一开始会“越大越少”

之前的问题是 shader 把 `Snow Range` 和 `Forest Range` 当成了幂指数。  
而 `0~1` 范围内的数，指数越大，结果反而越小。

所以以前会出现：

- 值越大
- 绿色越少
- 覆盖反而缩小

现在已经改成更符合直觉的语义：

- `Forest Coverage` 越大，森林覆盖越多
- `Snow Coverage` 越大，积雪覆盖越多

## 关于 `DirectionalLight.target`

如果项目是直接自己传光方向给 shader，那么不一定需要 `target`。  
但现在这版使用了 three.js 的 `DirectionalLight`，并且要依赖光方向、阴影、散射相机，所以：

- `directionalLight.target` 需要作为场景对象存在
- `scene.add(directionalLight.target)` 是规范写法

## 为什么要恢复 clear color / clear alpha

因为它们属于 renderer 的全局状态。  
某个 pass 临时改了清屏颜色和透明度后，如果不恢复，会污染后续渲染。

记法可以很简单：

- 谁改了 renderer 状态
- 谁就要负责恢复

## 面试可用的项目总结

可以这样说：

> 这是一个基于 GPU render-to-texture 的地形侵蚀项目。  
> 前半段通过多个 simulation pass 在纹理中更新地形高度、水量、速度和泥沙等状态；  
> 后半段再把这些状态纹理渲染成地形、水面和后处理结果。  
> 在渲染链路上，我额外实现和理解了 scene depth、light-space depth、体积散射、双边模糊以及最终合成这套流程。

## 面试时可以重点强调的能力

### 1. 你理解了 GPU 多 Pass 架构

不是单一 shader，而是：

- Pass 和 Pass 之间通过纹理交接数据
- 前半段算状态
- 后半段出图像

### 2. 你理解了状态纹理和渲染纹理的区别

- `terrain / sediment / velocity` 是 simulation data
- `sceneColor / sceneDepth / shadowMap / scatter` 是 rendering data

### 3. 你理解了体积散射的基本链路

- 从像素重建视线
- 沿视线 march
- 用 `sceneDepth` 决定停止
- 用 `shadowMap` 判断是否见光
- 做 blur
- 最后合成

### 4. 你理解了后处理为什么要用 fullscreen quad

- 不是为了画几何
- 是为了让 shader 覆盖整张屏幕逐像素执行

## 复习顺序建议

如果后面重新复习，建议按这个顺序看：

1. `src/core/App.ts`
   - 看一帧里发生了什么
2. `src/simulation/SimulationEngine.ts`
   - 看 simulation pass 顺序
3. `src/rendering/postprocessing/PostProcessPipeline.ts`
   - 看渲染和后处理主链
4. 核心 shader
   - `SedimentPass.ts`
   - `TerrainMaterial.ts`
   - `FlatMaterial.ts`
   - `CombinePass.ts`
5. 再看辅助 pass
   - `RainPass.ts`
   - `WaterUpdatePass.ts`
   - `BilateralBlurPass.ts`

## 最后一句复习总结

这个项目最重要的认知不是“某个 shader 细节”，而是：

> 一帧里先更新状态纹理，再用这些状态纹理去渲染几何、深度、阴影和体积散射，最后通过后处理合成出最终画面。

