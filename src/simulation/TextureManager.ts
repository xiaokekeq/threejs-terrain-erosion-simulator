/**
 * 纹理管理器
 * 负责创建和管理单输出与 MRT 的 Ping-Pong 纹理对
 */

import * as THREE from 'three';

export type ManagedRenderTarget =
  | THREE.WebGLRenderTarget
  | THREE.WebGLMultipleRenderTargets;

interface TexturePair {
  read: ManagedRenderTarget;
  write: ManagedRenderTarget;
}

export class TextureManager {
  private resolution: number;
  private texturePairs: Map<string, TexturePair> = new Map();

  constructor(resolution: number) {
    this.resolution = resolution;
    this.initializeTextures();
  }

  /**
   * 初始化当前项目用到的状态纹理
   */
  private initializeTextures(): void {
    // 过渡期兼容：terrain 目前仍然保留单 RT ping-pong。
    // 当所有后续 pass 都直接读取 MRT 附件后，这个单独的 terrain 对可以删除。
    this.createTexturePair('terrain',THREE.RGBAFormat);

    
    // flux 目前仍是单输出 pass 的核心状态，暂时保留。
    this.createTexturePair('flux', THREE.RGBAFormat);

    // 过渡期兼容：velocity 当前仍保留单 RT ping-pong，
    // 主要用于承接 WaterUpdatePass / SedimentPass 的 copy-back 结果。
    // 当后续 pass 全部直接读取 MRT 附件后，这个单独的 velocity 对可以删除。
    this.createTexturePair('velocity', THREE.RGBAFormat);

    // WaterUpdatePass 的真正 MRT 输出：
    // attachment 0 -> terrain
    // attachment 1 -> velocity
    this.createMRTPair('waterUpdateMRT', 2, THREE.RGBAFormat);

    // 过渡期兼容：sediment 当前仍保留单 RT ping-pong，
    // 主要用于承接 SedimentPass 的 copy-back 结果，并兼容还未迁移的 pass。
    // 当 Advection / MacCormack / Flux / Average 等都改为直接读取 MRT 附件后，
    // 这个单独的 sediment 对可以删除。
    this.createTexturePair('sediment', THREE.RGBAFormat);

    // SedimentPass 的真正 MRT 输出：
    // attachment 0 -> terrain
    // attachment 1 -> sediment
    // attachment 2 -> terrainNormal
    // attachment 3 -> velocity
    this.createMRTPair('sedimentMRT', 4, THREE.RGBAFormat);

    //adectionPass
    this.createMRTPair('advectionMRT', 3, THREE.RGBAFormat)

    // sedimentBlend 目前仍是单输出链路，等 AdvectionPass 真正 MRT 化后再评估。
    this.createTexturePair('sedimentBlend', THREE.RGBAFormat);

    // terrainFlux / maxSlippage 目前仍是单输出链路，暂时保留。
    this.createTexturePair('terrainFlux', THREE.RGBAFormat);
    this.createTexturePair('maxSlippage', THREE.RGBAFormat);

    this.createTexturePair('average', THREE.RGBAFormat);

    // terrainNormal 现在仍作为单纹理目标保留。
    // 如果后续所有法线都直接从 sedimentMRT[2] 读取，这个单独目标也可以删除。
    this.createSingleTexture('terrainNormal', THREE.RGBAFormat);

    // MacCormack 中间纹理暂时仍是单目标，不属于 terrain/velocity/sediment 兼容层。
    this.createSingleTexture('sedimentAdvectA', THREE.RGBAFormat);
    this.createSingleTexture('sedimentAdvectB', THREE.RGBAFormat);


    console.log('TextureManager initialized');
  }

  /**
   * 统一的 RenderTarget 参数
   */
  private createRenderTargetOptions(
    format: THREE.PixelFormat
  ): THREE.RenderTargetOptions {
    return {
      format,
      type: THREE.FloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false
    };
  }

  /**
   * 创建普通单输出 Ping-Pong 纹理对
   */
  private createTexturePair(name: string, format: THREE.PixelFormat): void {
    const options = this.createRenderTargetOptions(format);

    const readTarget = new THREE.WebGLRenderTarget(
      this.resolution,
      this.resolution,
      options
    );

    const writeTarget = new THREE.WebGLRenderTarget(
      this.resolution,
      this.resolution,
      options
    );

    this.texturePairs.set(name, { read: readTarget, write: writeTarget });
  }

  /**
   * 创建真正的 MRT Ping-Pong 纹理对
   */
  public createMRTPair(
    name: string,
    count: number,
    format: THREE.PixelFormat = THREE.RGBAFormat
  ): void {
    const options = this.createRenderTargetOptions(format);

    const readTarget = new THREE.WebGLMultipleRenderTargets(
      this.resolution,
      this.resolution,
      count,
      options
    );

    const writeTarget = new THREE.WebGLMultipleRenderTargets(
      this.resolution,
      this.resolution,
      count,
      options
    );

    this.texturePairs.set(name, { read: readTarget, write: writeTarget });
  }

  /**
   * 创建单个纹理目标
   */
  private createSingleTexture(name: string, format: THREE.PixelFormat): void {
    const options = this.createRenderTargetOptions(format);

    const target = new THREE.WebGLRenderTarget(
      this.resolution,
      this.resolution,
      options
    );

    this.texturePairs.set(name, { read: target, write: target });
  }

  /**
   * 交换所有需要 Ping-Pong 的纹理
   */
  public swapTextures(): void {
    const swapList = [
      // 下面这几个名字里：
      // terrain / velocity / sediment 属于过渡期兼容单 RT。
      // 如果完整切到 MRT，后续应改为显式 swap 对应的 xxxMRT，
      // 并把这几个兼容名字从这里移除。
      'terrain',
      'flux',
      'velocity',
      'sediment',
      'sedimentBlend',
      'terrainFlux',
      'maxSlippage'
    ];

    swapList.forEach((name) => {
      this.swapTexture(name);
    });
  }

  /**
   * 交换单个纹理对
   */
  public swapTexture(name: string): void {
    const pair = this.texturePairs.get(name);
    if (pair && pair.read !== pair.write) {
      const temp = pair.read;
      pair.read = pair.write;
      pair.write = temp;
    }
  }

  /**
   * 兼容接口：
   * 获取“逻辑上单张”的读纹理；如果目标是 MRT，则默认返回第 0 个附件。
   *
   * 完整切到 MRT 后，建议逐步废弃这个默认行为，
   * 改为显式使用 getReadTextureAt(name, index)。
   */
  public getReadTexture(name: string): THREE.Texture | null {
    const pair = this.texturePairs.get(name);
    if (!pair) {
      return null;
    }

    const texture = pair.read.texture;
    return Array.isArray(texture) ? texture[0] || null : texture;
  }

  /**
   * 获取 MRT 的全部读附件
   *
   * 完整 MRT 化后，这类接口会成为主入口。
   */
  public getReadTextures(name: string): THREE.Texture[] | null {
    const pair = this.texturePairs.get(name);
    if (!pair) {
      return null;
    }

    return Array.isArray(pair.read.texture) ? pair.read.texture : null;
  }

  /**
   * 获取 MRT 指定读附件
   *
   * 完整 MRT 化后，建议优先使用这个接口，而不是 getReadTexture(name)。
   */
  public getReadTextureAt(name: string, index: number): THREE.Texture | null {
    const textures = this.getReadTextures(name);
    return textures?.[index] || null;
  }

  /**
   * 获取 MRT 的全部写附件
   *
   * 主要用于调试 / copy-back；完整 MRT 化后仍然保留价值。
   */
  public getWriteTextures(name: string): THREE.Texture[] | null {
    const pair = this.texturePairs.get(name);
    if (!pair) {
      return null;
    }

    return Array.isArray(pair.write.texture) ? pair.write.texture : null;
  }

  /**
   * 获取 MRT 指定写附件
   *
   * 主要用于调试 / copy-back；完整 MRT 化后仍然保留价值。
   */
  public getWriteTextureAt(name: string, index: number): THREE.Texture | null {
    const textures = this.getWriteTextures(name);
    return textures?.[index] || null;
  }

  /**
   * 兼容接口：仅返回单输出 RT。
   *
   * 它的主要用途是给仍未迁移的旧 pass 做 copy-back。
   * 当整条链路都切到 MRT 后，这个接口可以删除。
   */
  public getWriteTarget(name: string): THREE.WebGLRenderTarget | null {
    const target = this.texturePairs.get(name)?.write || null;
    if (!target || Array.isArray(target.texture)) {
      return null;
    }

    return target as THREE.WebGLRenderTarget;
  }

  /**
   * 兼容接口：仅返回单输出 RT。
   *
   * 当整条链路都切到 MRT 后，这个接口也可以删除。
   */
  public getReadTarget(name: string): THREE.WebGLRenderTarget | null {
    const target = this.texturePairs.get(name)?.read || null;
    if (!target || Array.isArray(target.texture)) {
      return null;
    }

    return target as THREE.WebGLRenderTarget;
  }

  /**
   * 获取原始写目标，可用于 MRT pass
   *
   * 完整 MRT 化后，这类 ManagedTarget 接口会成为主入口。
   */
  public getWriteManagedTarget(name: string): ManagedRenderTarget | null {
    return this.texturePairs.get(name)?.write || null;
  }

  /**
   * 获取原始读目标，可用于 MRT pass
   *
   * 完整 MRT 化后，这类 ManagedTarget 接口会成为主入口。
   */
  public getReadManagedTarget(name: string): ManagedRenderTarget | null {
    return this.texturePairs.get(name)?.read || null;
  }

  /**
   * 释放所有纹理资源
   */
  public dispose(): void {
    this.texturePairs.forEach((pair) => {
      pair.read.dispose();
      if (pair.write !== pair.read) {
        pair.write.dispose();
      }
    });

    this.texturePairs.clear();
    console.log('TextureManager disposed');
  }

  /**
   * 重建所有纹理
   */
  public resize(newResolution: number): void {
    this.dispose();
    this.resolution = newResolution;
    this.initializeTextures();

    console.log(`Texture resolution resized to ${newResolution}`);
  }
}
