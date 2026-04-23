import * as THREE from 'three';
import { FlatMaterial } from './materials/FlatMaterial';

interface FlatTextures {
    shadowMap: THREE.Texture | null;
    sceneDepth: THREE.Texture | null;
}

export class FlatMesh {
    private mesh: THREE.Mesh;
    private geometry: THREE.PlaneGeometry;
    private material: FlatMaterial;
    constructor(width: number = 500, height: number = 500, subdivisions: number = 1) {
        // FlatMaterial writes clip-space positions directly, so this geometry must stay in [-1, 1].
        this.geometry = new THREE.PlaneGeometry(2, 2, subdivisions, subdivisions);
        this.material = new FlatMaterial();
        this.mesh = new THREE.Mesh(this.geometry, this.material);
        this.material.setDimensions(new THREE.Vector2(width, height));
    }

    public updateTexture(textures: Partial<FlatTextures>) {
        if (textures.shadowMap !== undefined) {
            this.material.uniforms.shadowMap.value = textures.shadowMap;
        }
        if (textures.sceneDepth !== undefined) {
            this.material.uniforms.sceneDepth.value = textures.sceneDepth;
        }
        this.material.needsUpdate = true;
    }

    public setEye(pos: THREE.Vector3): void {
        this.material.setEye(pos);
    }

    public setRef(pos: THREE.Vector3): void {
        this.material.setRef(pos);
    }

    public setUp(pos: THREE.Vector3): void {
        this.material.setUp(pos);
    }

    public setFar(far: number): void {
        this.material.setFar(far);
    }

    public setNear(near: number): void {
        this.material.setNear(near);
    }

    public setScatterWorldScale(scale: number): void {
        this.material.setScatterWorldScale(scale);
    }

    public setScatterDepthScale(scale: number): void {
        this.material.setScatterDepthScale(scale);
    }

    public setScatterHeightFalloff(falloff: number): void {
        this.material.setScatterHeightFalloff(falloff);
    }

    public setScatterFogStrength(strength: number): void {
        this.material.setScatterFogStrength(strength);
    }

    public setScatterBackgroundStepSize(stepSize: number): void {
        this.material.setScatterBackgroundStepSize(stepSize);
    }

    public setDimensions(dimensions: THREE.Vector2): void {
        this.material.setDimensions(dimensions);
    }

    public setLightPos(pos: THREE.Vector3): void {
        this.material.setLightPos(pos);
    }

    public setShowScattering(show: number): void {
        this.material.setShowScattering(show);
    }

    public setViewProj(proj: THREE.Matrix4): void {
        this.material.setViewProj(proj);
    }

    public setSproj(proj: THREE.Matrix4): void {
        this.material.setSproj(proj);
    }

    public setSview(view: THREE.Matrix4): void {
        this.material.setSview(view);
    }

    // 获取网格
    public getMesh(): THREE.Mesh {
        return this.mesh;
    }

    // 调整大小
    public resize(width: number, height: number) {
        if (this.material) {
            this.material.setDimensions(new THREE.Vector2(width, height));
        }
    }

    // 清理资源
    public dispose() {
        this.geometry.dispose();
        this.material.dispose();
    }
}
