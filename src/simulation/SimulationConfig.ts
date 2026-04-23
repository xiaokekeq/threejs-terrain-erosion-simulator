/**
 * 模拟参数配置
 */
import * as THREE from 'three';

export interface SimulationConfig {
  // 基础参数
  resolution: number;           // 模拟分辨率
  speed: number;                // 模拟速度（每帧执行的步数）

  // 地形生成参数
  terrainScale?: number;        // 地形缩放
  terrainHeight?: number;       // 地形高度
  terrainBaseType?: number;     // 地形类型（0: FBM, 1: 域扭曲, 2: 梯田, 3: Voronoi）
  terrainMask?: number;         // 地形遮罩（0: 关闭, 1: 球形）

  // 侵蚀模式
  erosionMode?: number;         // 侵蚀模式（0: 河流, 1: 山地, 2: 多边形）

  // 水流参数
  pipeLength: number;           // 管道长度
  pipeArea: number;             // 管道横截面积
  timestep: number;             // 时间步长

  //散射
  scatteringMode: number;       // 散射开关（0: 关闭, 1: 开启）

  // 侵蚀常数
  Kc: number;                   // 输运能力常数
  Ks: number;                   // 溶解常数（侵蚀速率）
  Kd: number;                   // 沉积常数

  // 降雨参数
  rainEnabled: boolean;         // 是否启用降雨
  rainDegree: number;           // 降雨强度
  evaporationConstant: number;  // 蒸发常数

  // 画笔参数
  brushSize?: number;           // 画笔大小
  brushStrength?: number;       // 画笔强度
  brushType?: number;           // 画笔类型
  brushOperation?: number;      // 画笔操作（0: 添加, 1: 减少）
  mouseWorldPos?: THREE.Vector4; // 鼠标世界位置
  mouseWorldDir?: THREE.Vector3; // 鼠标世界方向

  // 降雨侵蚀参数
  rainErosion?: boolean;        // 是否启用降雨侵蚀
  rainErosionStrength?: number; // 降雨侵蚀强度
  rainErosionDropSize?: number; // 雨滴大小

  // 热力侵蚀参数
  thermalRate: number;          // 热力侵蚀速率
  thermalTalusAngleScale: number; // 滑坡角缩放
  thermalErosionScale: number;  // 热力侵蚀缩放

  // 速度参数
  velocityMultiplier: number;   // 速度倍增器
  velocityAdvectionMag: number; // 速度自平流强度

  // 平流参数
  advectionMethod: number;      // 平流方法（0: 半拉格朗日, 1: MacCormack）
  advectionSpeedScale: number;  // 平流速度缩放

  // 地形平滑参数
  terrainSmoothingEnabled?: boolean; // 是否启用地形平滑
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  resolution: 1024,
  speed: 1,  // 降低默认速度以提高性能

  terrainScale: 3.2,
  terrainHeight: 2.0,
  terrainBaseType: 0,
  terrainMask: 1,

  erosionMode: 0,

  pipeLength: 0.8,
  pipeArea: 0.6,
  timestep: 0.05,

  //散射
  scatteringMode: 1,

  Kc: 0.06,
  Ks: 0.036,
  Kd: 0.006,

  rainEnabled: false,
  rainDegree: 4.5,
  evaporationConstant: 0.003,

  // 画笔默认值
  brushSize: 0.1,
  brushStrength: 1.0,
  brushType: 0,
  brushOperation: 0,
  mouseWorldPos: new THREE.Vector4(),
  mouseWorldDir: new THREE.Vector3(),

  // 降雨侵蚀默认值
  rainErosion: false,
  rainErosionStrength: 0.1,
  rainErosionDropSize: 0.1,

  thermalRate: 0.5,
  thermalTalusAngleScale: 8.0,
  thermalErosionScale: 1.0,

  velocityMultiplier: 1.0,
  velocityAdvectionMag: 0.2,

  advectionMethod: 1,
  advectionSpeedScale: 1.0,

  terrainSmoothingEnabled: true
};
