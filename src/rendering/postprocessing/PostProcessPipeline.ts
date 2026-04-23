import * as THREE from 'three';
import { SceneDepthPass } from './SceneDepthPass';
import { ShadowMapPass } from './ShadowMapPass';
import { BilateralBlurPass } from './BilateralBlurPass';
import { CombinePass } from './CombinePass';
import { DebugTextureMode, DebugTexturePass } from './DebugTexturePass';
import { FlatMesh } from '../FlatMesh';

export enum PostProcessDebugView {
  Final = 0,
  SceneDepth = 1,
  Scatter = 2,
  SceneColor = 3,
  Combine = 4
}

export class PostProcessPipeline {
  private readonly sceneDepthPass: SceneDepthPass;
  private readonly shadowMapPass: ShadowMapPass;
  private readonly bilateralBlurPass: BilateralBlurPass;
  private readonly combinePass: CombinePass;
  private readonly debugTexturePass: DebugTexturePass;
  private readonly flatMesh: FlatMesh;
  private readonly scatterScene: THREE.Scene;
  private readonly scatterCamera: THREE.OrthographicCamera;
  private readonly scatterShadowCamera: THREE.OrthographicCamera;
  private readonly scatterShadowTarget: THREE.Vector3;
  private readonly scatterShadowDirection: THREE.Vector3;

  private readonly sceneColorTarget: THREE.WebGLRenderTarget;
  private readonly scatterTarget: THREE.WebGLRenderTarget;
  private readonly blurTargetA: THREE.WebGLRenderTarget;
  private readonly blurTargetB: THREE.WebGLRenderTarget;

  constructor(width: number, height: number, shadowMapSize: number = 4096) {
    this.sceneDepthPass = new SceneDepthPass(width, height);
    this.shadowMapPass = new ShadowMapPass(shadowMapSize);
    this.bilateralBlurPass = new BilateralBlurPass(width, height);
    this.combinePass = new CombinePass();
    this.debugTexturePass = new DebugTexturePass();
    this.flatMesh = new FlatMesh(width, height, 1);
    this.scatterScene = new THREE.Scene();
    this.scatterCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scatterShadowCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 200);
    this.scatterShadowTarget = new THREE.Vector3();
    this.scatterShadowDirection = new THREE.Vector3(0.0, 1.0, 0.0);
    this.scatterScene.add(this.flatMesh.getMesh());

    this.sceneColorTarget = this.createScreenRenderTarget(width, height, true);
    this.scatterTarget = this.createScreenRenderTarget(width, height, false);
    this.blurTargetA = this.createScreenRenderTarget(width, height, false);
    this.blurTargetB = this.createScreenRenderTarget(width, height, false);
  }

  private createScreenRenderTarget(
    width: number,
    height: number,
    depthBuffer: boolean
  ): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(width, height, {
      format: THREE.RGBAFormat,
      type: THREE.FloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer,
      stencilBuffer: false
    });
  }

  public setSize(width: number, height: number): void {
    this.sceneDepthPass.setSize(width, height);
    this.sceneColorTarget.setSize(width, height);
    this.scatterTarget.setSize(width, height);
    this.blurTargetA.setSize(width, height);
    this.blurTargetB.setSize(width, height);
    this.bilateralBlurPass.setSize(width, height);
    this.flatMesh.resize(width, height);
  }

  public setShadowMapSize(size: number): void {
    this.shadowMapPass.setSize(size);
  }

  private updateScatterShadowCamera(
    directionalLight: THREE.DirectionalLight,
    terrainMesh: THREE.Mesh
  ): void {
    terrainMesh.updateMatrixWorld(true);
    directionalLight.updateMatrixWorld(true);
    directionalLight.target.updateMatrixWorld(true);

    const geometry = terrainMesh.geometry as THREE.BufferGeometry;
    if (geometry.boundingBox === null) {
      geometry.computeBoundingBox();
    }

    const localBounds = geometry.boundingBox;
    if (localBounds === null) {
      return;
    }

    // Build a light camera used only by the scatter pass. It only needs to
    // cover the terrain bounds that can occlude or receive light shafts.
    const worldBounds = localBounds.clone().applyMatrix4(terrainMesh.matrixWorld);
    worldBounds.getCenter(this.scatterShadowTarget);

    this.scatterShadowDirection
      .copy(directionalLight.position)
      .sub(directionalLight.target.position);

    if (this.scatterShadowDirection.lengthSq() === 0) {
      this.scatterShadowDirection.set(0.4, 0.8, 0.0);
    }

    this.scatterShadowDirection.normalize();

    const terrainSize = worldBounds.getSize(new THREE.Vector3());
    // Scatter intensity is scene-scale sensitive, so derive a scale from the
    // terrain bounds instead of assuming the original tiny 1x1 world.
    const scatterWorldScale = Math.max(terrainSize.x, terrainSize.z, 1.0);
    this.flatMesh.setScatterWorldScale(scatterWorldScale);
    this.flatMesh.setScatterHeightFalloff(scatterWorldScale * 0.16);
    this.flatMesh.setScatterBackgroundStepSize(scatterWorldScale * 0.04);

    const terrainExtent = Math.max(terrainSize.x, terrainSize.z) * 1.6;
    const distance = Math.max(terrainSize.x, terrainSize.z);
    const far = Math.max(terrainSize.x, terrainSize.z) * 100.0;

    this.scatterShadowCamera.position
      .copy(this.scatterShadowTarget)
      .addScaledVector(this.scatterShadowDirection, distance);
    this.scatterShadowCamera.up.set(0, 1, 0);
    this.scatterShadowCamera.lookAt(this.scatterShadowTarget);
    this.scatterShadowCamera.left = -terrainExtent;
    this.scatterShadowCamera.right = terrainExtent;
    this.scatterShadowCamera.bottom = -terrainExtent;
    this.scatterShadowCamera.top = terrainExtent;
    this.scatterShadowCamera.near = 0.1;
    this.scatterShadowCamera.far = far;
    this.scatterShadowCamera.updateProjectionMatrix();
    this.scatterShadowCamera.updateMatrixWorld(true);
  }

  public renderSceneDepth(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    terrainMesh: THREE.Mesh
  ): THREE.Texture {
    this.sceneDepthPass.render(renderer, scene, camera, terrainMesh);
    return this.sceneDepthPass.getTexture();
  }

  public renderShadowMap(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    directionalLight: THREE.DirectionalLight,
    terrainMesh: THREE.Mesh
  ): THREE.Texture {
    this.updateScatterShadowCamera(directionalLight, terrainMesh);
    this.shadowMapPass.render(renderer, scene, this.scatterShadowCamera, terrainMesh);
    return this.shadowMapPass.getTexture();
  }

  public getSceneColorTarget(): THREE.WebGLRenderTarget {
    return this.sceneColorTarget;
  }

  public getScatterTarget(): THREE.WebGLRenderTarget {
    return this.scatterTarget;
  }

  public setScatteringEnabled(mode: number): void {
    this.flatMesh.setShowScattering(mode);
  }

  public renderScatter(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    directionalLight: THREE.DirectionalLight,
    sceneDepthTexture: THREE.Texture,
    shadowMapTexture: THREE.Texture | null
  ): THREE.Texture {
    // This is a fullscreen pass. Push camera/light matrices into FlatMaterial
    // so the fragment shader can reconstruct rays and transform samples.
    this.flatMesh.setEye(camera.position);

    const ref = new THREE.Vector3();
    camera.getWorldDirection(ref);
    ref.multiplyScalar(100);
    ref.add(camera.position);

    this.flatMesh.setRef(ref);
    this.flatMesh.setUp(camera.up);
    this.flatMesh.setFar(camera.far);
    this.flatMesh.setNear(camera.near);
    this.flatMesh.setDimensions(new THREE.Vector2(this.scatterTarget.width, this.scatterTarget.height));
    this.flatMesh.setLightPos(directionalLight.position);

    const viewProj = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );

    this.flatMesh.setSproj(this.scatterShadowCamera.projectionMatrix.clone());
    this.flatMesh.setSview(this.scatterShadowCamera.matrixWorldInverse.clone());
    this.flatMesh.setViewProj(viewProj);
    this.flatMesh.updateTexture({
      sceneDepth: sceneDepthTexture,
      shadowMap: shadowMapTexture
    });

    const originalClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const originalClearAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(this.scatterTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scatterScene, this.scatterCamera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(originalClearColor, originalClearAlpha);

    return this.scatterTarget.texture;
  }

  public blurScatter(
    renderer: THREE.WebGLRenderer,
    scatterTexture: THREE.Texture,
    sceneDepthTexture: THREE.Texture,
    near: number,
    far: number,
    blurPassCount: number
  ): THREE.Texture {
    if (blurPassCount <= 0) {
      return scatterTexture;
    }

    // Bilateral blur uses scene depth as an edge guide, so fog gets smoother
    // without blurring straight across geometry silhouettes.
    let currentTexture = scatterTexture;

    for (let i = 0; i < blurPassCount; i++) {
      const isHorizontal = i % 2 === 0;
      const target = isHorizontal ? this.blurTargetA : this.blurTargetB;

      this.bilateralBlurPass.render(
        renderer,
        currentTexture,
        sceneDepthTexture,
        isHorizontal,
        near,
        far,
        target
      );

      currentTexture = target.texture;
    }

    return currentTexture;
  }

  public combine(
    renderer: THREE.WebGLRenderer,
    colorTexture: THREE.Texture,
    scatterTexture: THREE.Texture,
    sceneDepthTexture: THREE.Texture,
    target: THREE.WebGLRenderTarget | null = null
  ): void {
    // Composition is intentionally simple: sharp scene color + soft scatter.
    this.combinePass.render(
      renderer,
      colorTexture,
      scatterTexture,
      sceneDepthTexture,
      target
    );
  }

  public renderDebugView(
    renderer: THREE.WebGLRenderer,
    debugView: PostProcessDebugView,
    sceneDepthTexture: THREE.Texture,
    scatterTexture: THREE.Texture,
    sceneColorTexture: THREE.Texture,
    near: number,
    far: number
  ): boolean {
    switch (Number(debugView)) {
      case PostProcessDebugView.SceneDepth:
        this.debugTexturePass.render(
          renderer,
          sceneDepthTexture,
          DebugTextureMode.Depth,
          near,
          far
        );
        return true;
      case PostProcessDebugView.Scatter:
        this.debugTexturePass.render(
          renderer,
          scatterTexture,
          DebugTextureMode.Color,
          near,
          far
        );
        return true;
      case PostProcessDebugView.SceneColor:
        this.debugTexturePass.render(
          renderer,
          sceneColorTexture,
          DebugTextureMode.Color,
          near,
          far
        );
        return true;
      case PostProcessDebugView.Combine:
        this.combine(
          renderer,
          sceneColorTexture,
          scatterTexture,
          sceneDepthTexture
        );
        return true;
      case PostProcessDebugView.Final:
      default:
        return false;
    }
  }

  public dispose(): void {
    this.sceneDepthPass.dispose();
    this.shadowMapPass.dispose();
    this.bilateralBlurPass.dispose();
    this.combinePass.dispose();
    this.debugTexturePass.dispose();
    this.flatMesh.dispose();
    this.sceneColorTarget.dispose();
    this.scatterTarget.dispose();
    this.blurTargetA.dispose();
    this.blurTargetB.dispose();
  }
}
