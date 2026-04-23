import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SimulationEngine } from '../simulation/SimulationEngine';
import { TerrainMesh } from '../rendering/TerrainMesh';
import { WaterMesh } from '../rendering/WaterMesh';
import {
  PostProcessDebugView,
  PostProcessPipeline
} from '../rendering/postprocessing/PostProcessPipeline';
import { BrushController } from '../interaction/BrushController';
import { DebugUI } from '../ui/DebugUI';
import { HelpUI } from '../ui/HelpUI';
import { FPSMonitor } from '../ui/FPSMonitor';

export class App {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;

  private simulationEngine!: SimulationEngine;
  private directionalLight!: THREE.DirectionalLight;

  private terrainMesh!: TerrainMesh;
  private waterMesh!: WaterMesh;

  private postProcess!: PostProcessPipeline;

  private brushController!: BrushController;
  private helpUI: HelpUI | null = null;
  private fpsMonitor!: FPSMonitor;

  private readonly clock: THREE.Clock;
  private postProcessDebugView: PostProcessDebugView = PostProcessDebugView.Final;

  constructor(canvas: HTMLCanvasElement) {
    this.clock = new THREE.Clock();

    this.initRenderer(canvas);
    this.initScene();
    this.initCamera();
    this.initLights();
    this.initSimulation();
    this.addTerrainMesh();
    this.initWaterRendering();
    this.initPostProcessing();
    this.initBrushController();
    this.initUI();
    this.setupEventListeners();
  }

  private initRenderer(canvas: HTMLCanvasElement): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const gl = this.renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) {
      throw new Error('WebGL2 is required.');
    }

    const ext = gl.getExtension('EXT_color_buffer_float');
    if (!ext) {
      console.warn('EXT_color_buffer_float is not available; post-processing may be degraded.');
    }
  }

  private initScene(): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x211d25);
  }

  private initCamera(): void {
    this.camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      500
    );
    this.camera.position.set(30, 20, 30);
    this.camera.lookAt(0, 0, 0);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 100;
    this.controls.maxPolarAngle = Math.PI;
  }

  private initSimulation(): void {
    this.simulationEngine = new SimulationEngine(this.renderer, {
      resolution: 1024,
      speed: 1
    });
  }

  private addTerrainMesh(): void {
    this.terrainMesh = new TerrainMesh(256, 1024);
    this.scene.add(this.terrainMesh.getMesh());
  }

  private initWaterRendering(): void {
    this.waterMesh = new WaterMesh(256, 1024);
    this.scene.add(this.waterMesh.getMesh());
  }

  private initPostProcessing(): void {
    this.postProcess = new PostProcessPipeline(
      window.innerWidth,
      window.innerHeight,
      this.directionalLight.shadow.mapSize.width
    );
    this.postProcess.setScatteringEnabled(this.simulationEngine.getConfig().scatteringMode ?? 0);
  }

  private initBrushController(): void {
    this.brushController = new BrushController(
      this.camera,
      this.terrainMesh.getMesh()
    );
  }

  private initLights(): void {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    this.scene.add(ambientLight);

    this.directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    this.directionalLight.position.set(40, 80, 0);
    this.directionalLight.castShadow = true;

    this.directionalLight.shadow.mapSize.width = 4096;
    this.directionalLight.shadow.mapSize.height = 4096;
    this.directionalLight.shadow.camera.near = 0.5;
    this.directionalLight.shadow.camera.far = 200;
    this.directionalLight.shadow.camera.left = -50;
    this.directionalLight.shadow.camera.right = 50;
    this.directionalLight.shadow.camera.top = 50;
    this.directionalLight.shadow.camera.bottom = -50;

    this.scene.add(this.directionalLight);
    this.scene.add(this.directionalLight.target);
  }

  private initUI(): void {
    new DebugUI(
      this.simulationEngine,
      this.terrainMesh,
      this.waterMesh,
      this.brushController,
      {
        setPostProcessDebugView: (view: number) => {
          this.postProcessDebugView = Number(view) as PostProcessDebugView;
        },
        setScatteringEnabled: (mode: number) => {
          this.postProcess.setScatteringEnabled(Number(mode));
        },
        getDirectionalLightPosition: () => this.directionalLight.position.clone(),
        setDirectionalLightPosition: (x: number, y: number, z: number) => {
          this.setDirectionalLightPosition(x, y, z);
        }
      }
    );

    this.helpUI = new HelpUI();
    this.fpsMonitor = new FPSMonitor();
  }

  private setupEventListeners(): void {
    window.addEventListener('resize', this.onWindowResize.bind(this));

    window.addEventListener('mousemove', (e) => {
      this.brushController.onMouseMove(e);
    });
    window.addEventListener('mousedown', (e) => {
      this.brushController.onMouseDown(e);
    });
    window.addEventListener('mouseup', (e) => {
      this.brushController.onMouseUp(e);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        this.togglePause();
      } else if (e.code === 'KeyR' && !e.ctrlKey && !e.shiftKey) {
        this.brushController.onKeyDown(e);
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        this.helpUI?.toggle();
      } else if (e.code === 'KeyC' || e.code === 'KeyP') {
        this.brushController.onKeyDown(e);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.brushController.onKeyUp(e);
    });
  }

  private onWindowResize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.postProcess.setSize(width, height);

    this.waterMesh.setScreenDimensions(width, height);
  }

  private setDirectionalLightPosition(x: number, y: number, z: number): void {
    // Move the directional light itself. In this project we treat the light's
    // position as the input that defines the lighting/shadow direction.
    this.directionalLight.position.set(x, y, z);

    // Keep the light looking at the terrain center. DirectionalLight direction
    // is derived from `position -> target`, so moving the light alone is not enough.
    this.directionalLight.target.position.set(0, 0, 0);

    // Force Three.js to refresh the target world matrix immediately so any
    // later pass in the same frame reads the updated light direction.
    this.directionalLight.target.updateMatrixWorld();

    // Refresh the built-in shadow camera after changing light setup. The custom
    // scatter pipeline also reads light-related matrices derived from this state.
    this.directionalLight.shadow.camera.updateProjectionMatrix();

    // Push the same light position into custom terrain/water shaders. Those
    // materials do not automatically read DirectionalLight like built-in materials.
    this.terrainMesh.setLightPosition(this.directionalLight.position);
    this.waterMesh.setLightPosition(this.directionalLight.position);
  }

  public start(): void {
    this.setDirectionalLightPosition(
      this.directionalLight.position.x,
      this.directionalLight.position.y,
      this.directionalLight.position.z
    );
    this.animate();
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);

    this.fpsMonitor.update();
    this.controls.update();

    const delta = this.clock.getDelta();
    this.simulationEngine.update(delta);

    const brushParams = this.brushController.getBrushParams();
    if (brushParams.active) {
      this.simulationEngine.applyBrush(brushParams);
    }

    this.terrainMesh.setBrushParams(brushParams);

    const textures = this.simulationEngine.getTextures();
    this.terrainMesh.updateTextures({
      heightMap: textures.terrain.read || undefined,
      normalMap: textures.terrainNormal.read || undefined,
      sedimentMap: textures.sediment.read || undefined,
      velocityMap: textures.velocity.read || undefined,
      fluxMap: textures.flux.read || undefined,
      terrainFluxMap: textures.terrainFlux.read || undefined,
      maxSlippageMap: textures.maxSlippage.read || undefined,
      sedimentBlendMap: textures.sedimentBlend.read || undefined
    });

    this.directionalLight.updateMatrixWorld();
    this.directionalLight.target.updateMatrixWorld();

    // Input A for volumetric scatter: camera-space scene depth.
    // The scatter shader uses it to know where the current view ray hits geometry.
    const sceneDepthTexture = this.postProcess.renderSceneDepth(
      this.renderer,
      this.scene,
      this.camera,
      this.terrainMesh.getMesh()
    );

    // Input B for volumetric scatter: light-space depth.
    // The scatter shader uses it like a shadow map for marched samples.
    const shadowMapTexture = this.postProcess.renderShadowMap(
      this.renderer,
      this.scene,
      this.directionalLight,
      this.terrainMesh.getMesh()
    );

    this.waterMesh.updateTextures({
      heightMap: textures.terrain.read || undefined,
      sedimentMap: textures.sediment.read || undefined,
      sceneDepth: sceneDepthTexture
    });

    this.waterMesh.setCameraParams(
      this.camera.position,
      this.camera.near,
      this.camera.far
    );

    // Base color pass: render sharp terrain/water without volumetric light.
    const sceneColorTarget = this.postProcess.getSceneColorTarget();
    this.renderSceneSubset(
      sceneColorTarget,
      [this.terrainMesh.getMesh(), this.waterMesh.getMesh()],
      true
    );

    // Scatter pass: fullscreen ray-march using scene depth + light depth.
    const scatterTextureRaw = this.postProcess.renderScatter(
      this.renderer,
      this.camera,
      this.directionalLight,
      sceneDepthTexture,
      shadowMapTexture
    );

    const scatteringEnabled = (this.simulationEngine.getConfig().scatteringMode ?? 0) === 1;
    // Blur only the scatter buffer. Geometry stays sharp; the noisy volumetric
    // contribution gets softened.
    const scatterTexture = this.postProcess.blurScatter(
      this.renderer,
      scatterTextureRaw,
      sceneDepthTexture,
      this.camera.near,
      this.camera.far,
      scatteringEnabled ? 4 : 0
    );

    if (this.postProcess.renderDebugView(
      this.renderer,
      this.postProcessDebugView,
      sceneDepthTexture,
      scatterTexture,
      sceneColorTarget.texture,
      this.camera.near,
      this.camera.far
    )) {
      return;
    }

    // Final composition: add blurred scatter back on top of scene color.
    this.postProcess.combine(
      this.renderer,
      sceneColorTarget.texture,
      scatterTexture,
      sceneDepthTexture
    );
  };

  private renderSceneSubset(
    target: THREE.WebGLRenderTarget,
    visibleMeshes: THREE.Object3D[],
    updateShadows: boolean
  ): void {
    const visibleSet = new Set(visibleMeshes);
    const visibilityMap = new Map<THREE.Object3D, boolean>();
    const originalBackground = this.scene.background;
    const originalClearColor = this.renderer.getClearColor(new THREE.Color()).clone();
    const originalClearAlpha = this.renderer.getClearAlpha();
    const originalShadowAutoUpdate = this.renderer.shadowMap.autoUpdate;

    this.scene.traverse((obj) => {
      visibilityMap.set(obj, obj.visible);
      if (obj instanceof THREE.Mesh) {
        obj.visible = visibleSet.has(obj);
      }
    });

    this.scene.background = null;
    this.renderer.shadowMap.autoUpdate = updateShadows;
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);

    this.scene.traverse((obj) => {
      const originalVisibility = visibilityMap.get(obj);
      if (originalVisibility !== undefined) {
        obj.visible = originalVisibility;
      }
    });

    this.scene.background = originalBackground;
    this.renderer.setClearColor(originalClearColor, originalClearAlpha);
    this.renderer.shadowMap.autoUpdate = originalShadowAutoUpdate;
  }

  public togglePause(): void {
    this.simulationEngine.togglePause();
  }

  public getSimulationEngine(): SimulationEngine {
    return this.simulationEngine;
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  public getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  public dispose(): void {
    this.simulationEngine.dispose();
    this.terrainMesh.dispose();
    this.waterMesh.dispose();
    this.postProcess.dispose();
    this.brushController.dispose();
    this.renderer.dispose();
    this.controls.dispose();
  }
}
