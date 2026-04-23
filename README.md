# Three.js Terrain Erosion Simulation

Real-time terrain erosion simulation rebuilt with Three.js, TypeScript, and WebGL2. This repository reconstructs and refactors the original WebGL implementation into a more modular and maintainable project structure.

## Project Overview

This project focuses on:

- hydraulic erosion simulation
- thermal erosion simulation
- sediment transport and deposition
- real-time terrain and water rendering
- post-processing based volumetric scattering and debug views

Compared with the original implementation, this version emphasizes:

- Three.js based scene and rendering management
- TypeScript based code organization
- more modular rendering and post-processing structure
- improved maintainability for debugging and future extension

## Credits

This project is based on the original [Webgl-Erosion](https://github.com/lanlou123/Webgl-Erosion) project by **Lan lou**.

The original project provided the core erosion simulation ideas and shader-based rendering foundation. This repository is a Three.js and TypeScript reconstruction / refactor built on top of that work.

Original project:

- Project: `Webgl-Erosion`
- Author: `Lan lou`
- License: `MIT`

See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the original license notice.

## Screenshots

![image-20251214144215971](README.assets/image-20251214144215971.png)

![image-20251214144233981](README.assets/image-20251214144233981.png)

![image-20251214144312452](README.assets/image-20251214144312452.png)

![image-20251214144346864](README.assets/image-20251214144346864.png)

## Features

- Pipe-model based hydraulic erosion simulation
- Thermal erosion (landslide) simulation
- Sediment transport and deposition
- MacCormack advection scheme
- Real-time brush editing (terrain/water)
- Multiple terrain generation modes (FBM, Domain Warping, Terrace, Voronoi)
- Various debug views (sediment, velocity field, flux, etc.)

## Tech Stack

- Three.js + WebGL2
- TypeScript
- Vite
- dat.GUI

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## Controls

- Left mouse drag: Rotate camera
- Right mouse drag: Pan camera
- Mouse wheel: Zoom
- Shift + Left click: Brush painting
- GUI panel: Adjust simulation parameters

## References

- [Fast Hydraulic Erosion Simulation and Visualization on GPU](http://www-ljk.imag.fr/Publications/Basilic/com.lmc.publi.PUBLI_Inproceedings@117681e94b6_fff75c/FastErosion_PG07.pdf)
- [Interactive Terrain Modeling Using Hydraulic Erosion](https://cgg.mff.cuni.cz/~jaroslav/papers/2008-sca-erosim/2008-sca-erosiom-fin.pdf)
- ShaderX7 Advanced Rendering Techniques

## License

This repository is licensed under the [MIT License](./LICENSE).

It also includes code and ideas derived from the original `Webgl-Erosion` project by `Lan lou`, which is also licensed under MIT.  
See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for attribution and the original license text.
