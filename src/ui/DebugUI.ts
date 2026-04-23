import * as dat from 'dat.gui';
import type { SimulationEngine } from '../simulation/SimulationEngine';
import type { SimulationConfig } from '../simulation/SimulationConfig';
import type { TerrainMesh } from '../rendering/TerrainMesh';
import type { WaterMesh } from '../rendering/WaterMesh';
import type { BrushController } from '../interaction/BrushController';

interface PostProcessDebugController {
  setPostProcessDebugView(view: number): void;
  setScatteringEnabled?(mode: number): void;
  getDirectionalLightPosition?(): { x: number; y: number; z: number };
  setDirectionalLightPosition?(x: number, y: number, z: number): void;
}

export class DebugUI {
  private gui: dat.GUI;
  private config: SimulationConfig;
  private simulationEngine: SimulationEngine;
  private terrainMesh: TerrainMesh | null = null;
  private waterMesh: WaterMesh | null = null;
  private brushController: BrushController | null = null;
  private postProcessDebugController: PostProcessDebugController | null = null;

  private controls = {
    'Pause/Resume': () => this.simulationEngine.togglePause(),
    'Reset Terrain': () => this.simulationEngine.reset(),

    simulationSpeed: 3,
    resolution: 1024,

    terrainScale: 3.2,
    terrainHeight: 2.0,
    terrainBaseType: 0,
    terrainMask: 1,

    erosionMode: 0,

    pipeLength: 0.8,
    pipeArea: 0.6,
    timestep: 0.05,

    scatteringMode: 1,
    postProcessDebugView: 0,

    Kc: 0.06,
    Ks: 0.036,
    Kd: 0.006,

    rainEnabled: false,
    rainDegree: 4.5,
    evaporationConstant: 0.003,

    velocityMultiplier: 1.0,
    velocityAdvectionMag: 0.2,

    advectionMethod: 1,
    advectionSpeedScale: 1.0,

    thermalRate: 0.5,
    thermalTalusAngleScale: 8.0,
    thermalErosionScale: 1.0,
    terrainSmoothingEnabled: true,

    lightPosX: 40,
    lightPosY: 80,
    lightPosZ: 0,

    debugMode: 0,
    sedimentTrace: false,
    flowTrace: false,
    terrainPalette: 0,
    snowRange: 1.0,
    forestRange: 1.0,

    waterTransparency: 0.5,

    brushType: 0,
    brushSize: 0.05,
    brushStrength: 0.1,
    brushOperation: 0
  };

  constructor(
    simulationEngine: SimulationEngine,
    terrainMesh?: TerrainMesh,
    waterMesh?: WaterMesh,
    brushController?: BrushController,
    postProcessDebugController?: PostProcessDebugController
  ) {
    this.simulationEngine = simulationEngine;
    this.terrainMesh = terrainMesh || null;
    this.waterMesh = waterMesh || null;
    this.brushController = brushController || null;
    this.postProcessDebugController = postProcessDebugController || null;
    this.config = simulationEngine.getConfig();

    Object.assign(this.controls, this.config);
    const lightPosition = this.postProcessDebugController?.getDirectionalLightPosition?.();
    if (lightPosition) {
      this.controls.lightPosX = lightPosition.x;
      this.controls.lightPosY = lightPosition.y;
      this.controls.lightPosZ = lightPosition.z;
    }

    this.gui = new dat.GUI({ width: 320 });
    this.setupGUI();
  }

  private setupGUI(): void {
    const controlFolder = this.gui.addFolder('Simulation');
    controlFolder.add(this.controls, 'Pause/Resume').name('Pause/Resume');
    controlFolder.add(this.controls, 'Reset Terrain').name('Reset Terrain');
    controlFolder.add(this.controls, 'simulationSpeed', 1, 10, 1)
      .name('Simulation Speed')
      .onChange((value: number) => {
        this.updateConfig({ speed: value });
      });
    controlFolder.open();

    const terrainFolder = this.gui.addFolder('Terrain');
    terrainFolder.add(this.controls, 'terrainBaseType', {
      FBM: 0,
      Warp: 1,
      Terrace: 2,
      Voronoi: 3
    })
      .name('Base Type')
      .onChange((value: number) => {
        this.updateConfig({ terrainBaseType: value });
      });
    terrainFolder.add(this.controls, 'terrainMask', {
      Off: 0,
      Sphere: 1
    })
      .name('Mask')
      .onChange((value: number) => {
        this.updateConfig({ terrainMask: value });
      });
    terrainFolder.add(this.controls, 'terrainScale', 0.5, 10.0, 0.1)
      .name('Scale')
      .onChange((value: number) => {
        this.updateConfig({ terrainScale: value });
      });
    terrainFolder.add(this.controls, 'terrainHeight', 0.5, 5.0, 0.1)
      .name('Height')
      .onChange((value: number) => {
        this.updateConfig({ terrainHeight: value });
      });

    const waterFolder = this.gui.addFolder('Water');
    waterFolder.add(this.controls, 'pipeLength', 0.1, 2.0, 0.1)
      .name('Pipe Length')
      .onChange((value: number) => {
        this.updateConfig({ pipeLength: value });
      });
    waterFolder.add(this.controls, 'pipeArea', 0.1, 2.0, 0.1)
      .name('Pipe Area')
      .onChange((value: number) => {
        this.updateConfig({ pipeArea: value });
      });
    waterFolder.add(this.controls, 'timestep', 0.01, 0.2, 0.01)
      .name('Timestep')
      .onChange((value: number) => {
        this.updateConfig({ timestep: value });
      });
    waterFolder.open();

    const atmosphereFolder = this.gui.addFolder('Atmosphere');
    atmosphereFolder.add(this.controls, 'scatteringMode', {
      Off: 0,
      On: 1
    })
      .name('Scattering')
      .onChange((value: number | string) => {
        const numericValue = Number(value);
        this.postProcessDebugController?.setScatteringEnabled?.(numericValue);
        this.updateConfig({ scatteringMode: numericValue });
      });
    atmosphereFolder.add(this.controls, 'postProcessDebugView', {
      Final: 0,
      SceneDepth: 1,
      Scatter: 2,
      SceneColor: 3,
      Combine: 4
    })
      .name('PostFX Debug')
      .onChange((value: number | string) => {
        this.postProcessDebugController?.setPostProcessDebugView(Number(value));
      });

    const lightFolder = this.gui.addFolder('Lighting');
    const updateLightPosition = (): void => {
      this.postProcessDebugController?.setDirectionalLightPosition?.(
        this.controls.lightPosX,
        this.controls.lightPosY,
        this.controls.lightPosZ
      );
    };
    lightFolder.add(this.controls, 'lightPosX', -200.0, 200.0, 1.0)
      .name('Light X')
      .onChange((value: number | string) => {
        this.controls.lightPosX = Number(value);
        updateLightPosition();
      });
    lightFolder.add(this.controls, 'lightPosY', 1.0, 200.0, 1.0)
      .name('Light Y')
      .onChange((value: number | string) => {
        this.controls.lightPosY = Number(value);
        updateLightPosition();
      });
    lightFolder.add(this.controls, 'lightPosZ', -200.0, 200.0, 1.0)
      .name('Light Z')
      .onChange((value: number | string) => {
        this.controls.lightPosZ = Number(value);
        updateLightPosition();
      });

    const erosionFolder = this.gui.addFolder('Erosion');
    erosionFolder.add(this.controls, 'erosionMode', {
      River: 0,
      Mountain: 1,
      Polygon: 2
    })
      .name('Mode')
      .onChange((value: number) => {
        this.updateConfig({ erosionMode: value });
      });
    erosionFolder.add(this.controls, 'Kc', 0.0, 0.2, 0.001)
      .name('Kc')
      .onChange((value: number) => {
        this.updateConfig({ Kc: value });
      });
    erosionFolder.add(this.controls, 'Ks', 0.0, 0.1, 0.001)
      .name('Ks')
      .onChange((value: number) => {
        this.updateConfig({ Ks: value });
      });
    erosionFolder.add(this.controls, 'Kd', 0.0, 0.05, 0.001)
      .name('Kd')
      .onChange((value: number) => {
        this.updateConfig({ Kd: value });
      });
    erosionFolder.open();

    const rainFolder = this.gui.addFolder('Rain');
    rainFolder.add(this.controls, 'rainEnabled')
      .name('Enabled')
      .onChange((value: boolean) => {
        this.updateConfig({ rainEnabled: value });
      });
    rainFolder.add(this.controls, 'rainDegree', 0.0, 10.0, 0.1)
      .name('Intensity')
      .onChange((value: number) => {
        this.updateConfig({ rainDegree: value });
      });
    rainFolder.add(this.controls, 'evaporationConstant', 0.0, 0.01, 0.001)
      .name('Evaporation')
      .onChange((value: number) => {
        this.updateConfig({ evaporationConstant: value });
      });

    const velocityFolder = this.gui.addFolder('Velocity');
    velocityFolder.add(this.controls, 'velocityMultiplier', 0.0, 5.0, 0.1)
      .name('Multiplier')
      .onChange((value: number) => {
        this.updateConfig({ velocityMultiplier: value });
      });
    velocityFolder.add(this.controls, 'velocityAdvectionMag', 0.0, 1.0, 0.05)
      .name('Advection Mag')
      .onChange((value: number) => {
        this.updateConfig({ velocityAdvectionMag: value });
      });

    const advectionFolder = this.gui.addFolder('Sediment Advection');
    advectionFolder.add(this.controls, 'advectionMethod', {
      SemiLagrangian: 0,
      MacCormack: 1
    })
      .name('Method')
      .onChange((value: number) => {
        this.updateConfig({ advectionMethod: value });
      });
    advectionFolder.add(this.controls, 'advectionSpeedScale', 0.1, 2.0, 0.1)
      .name('Speed Scale')
      .onChange((value: number) => {
        this.updateConfig({ advectionSpeedScale: value });
      });

    const thermalFolder = this.gui.addFolder('Thermal');
    thermalFolder.add(this.controls, 'thermalRate', 0.0, 2.0, 0.1)
      .name('Rate')
      .onChange((value: number) => {
        this.updateConfig({ thermalRate: value });
      });
    thermalFolder.add(this.controls, 'thermalTalusAngleScale', 1.0, 20.0, 0.5)
      .name('Talus Angle Scale')
      .onChange((value: number) => {
        this.updateConfig({ thermalTalusAngleScale: value });
      });
    thermalFolder.add(this.controls, 'thermalErosionScale', 0.0, 5.0, 0.1)
      .name('Erosion Scale')
      .onChange((value: number) => {
        this.updateConfig({ thermalErosionScale: value });
      });
    thermalFolder.add(this.controls, 'terrainSmoothingEnabled')
      .name('Terrain Smoothing')
      .onChange((value: boolean) => {
        this.updateConfig({ terrainSmoothingEnabled: value });
      });

    if (this.terrainMesh) {
      const terrainRenderFolder = this.gui.addFolder('Rendering');
      terrainRenderFolder.add(this.controls, 'debugMode', {
        Default: 0,
        Sediment: 1,
        Velocity: 2,
        Height: 3,
        WaterFlux: 4,
        ThermalFlux: 5,
        MaxSlippage: 6,
        SedimentBlend: 7,
        Normal: 8,
        Heatmap: 9
      })
        .name('Debug Mode')
        .onChange((value: number) => {
          this.terrainMesh?.setDebugMode(value);
        });

      terrainRenderFolder.add(this.controls, 'sedimentTrace')
        .name('Sediment Trace')
        .onChange((value: boolean) => {
          this.terrainMesh?.setSedimentTrace(value);
        });

      terrainRenderFolder.add(this.controls, 'flowTrace')
        .name('Flow Trace')
        .onChange((value: boolean) => {
          this.terrainMesh?.setFlowTrace(value);
        });

      terrainRenderFolder.add(this.controls, 'terrainPalette', {
        Alpine: 0,
        Desert: 1,
        Jungle: 2
      })
        .name('Palette')
        .onChange((value: number) => {
          this.terrainMesh?.setTerrainPalette(value);
        });

      terrainRenderFolder.add(this.controls, 'snowRange', 0.0, 10.0, 0.1)
        .name('Snow Coverage')
        .onChange((value: number) => {
          this.terrainMesh?.setSnowRange(value);
        });

      terrainRenderFolder.add(this.controls, 'forestRange', 0.0, 10.0, 0.1)
        .name('Forest Coverage')
        .onChange((value: number) => {
          this.terrainMesh?.setForestRange(value);
        });

      if (this.waterMesh) {
        terrainRenderFolder.add(this.controls, 'waterTransparency', 0.0, 1.0, 0.01)
          .name('Water Alpha')
          .onChange((value: number) => {
            this.waterMesh?.setTransparency(value);
          });
      }

      terrainRenderFolder.open();
    }

    if (this.brushController) {
      const brushFolder = this.gui.addFolder('Brush');
      brushFolder.add(this.controls, 'brushType', {
        Terrain: 0,
        Water: 1
      })
        .name('Type')
        .onChange((value: number) => {
          this.brushController?.setBrushType(value);
        });

      brushFolder.add(this.controls, 'brushSize', 0.01, 0.2, 0.01)
        .name('Size')
        .onChange((value: number) => {
          this.brushController?.setBrushSize(value);
        });

      brushFolder.add(this.controls, 'brushStrength', 0.01, 0.5, 0.01)
        .name('Strength')
        .onChange((value: number) => {
          this.brushController?.setBrushStrength(value);
        });

      brushFolder.add(this.controls, 'brushOperation', {
        Add: 0,
        Subtract: 1
      })
        .name('Operation')
        .onChange((value: number) => {
          this.brushController?.setBrushOperation(value);
        });

      brushFolder.open();
    }
  }

  private updateConfig(newConfig: Partial<SimulationConfig>): void {
    this.simulationEngine.updateConfig(newConfig);
  }

  public show(): void {
    this.gui.show();
  }

  public hide(): void {
    this.gui.hide();
  }

  public destroy(): void {
    this.gui.destroy();
  }
}
