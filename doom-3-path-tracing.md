---
layout: project
title: Doom 3 Path Tracing
subtitle: A GPU path tracer inside a game engine that was never designed for one.
description: "A personal rendering project integrating CUDA and OpenCL path tracing into Doom 3 through the dhewm3 source port."
image: /assets/img/posts/d3pt_pathtraced.png
permalink: /projects/doom-3-path-tracing/
nav_section: /projects/
project: doom3
image_caption: Doom 3 rendered through the custom path-tracing backend.
facts:
  - label: Context
    value: Personal rendering experiment
  - label: My work
    value: Engine integration, GPU backends, and renderer investigations
  - label: Built on
    value: dhewm3 / idTech 4
showcase:
  title: Two ways to draw the same scene.
  description: "Two captures from the same viewpoint. Lighting, material handling, and HUD output differ: this is a visual example, not an exposure-matched comparison or a performance benchmark."
  images:
    - image: /assets/img/posts/d3pt-refactor/compare_0003_opengl.png
      title: OpenGL rasterizer
      alt: Doom 3 corridor rendered with OpenGL, with a bright orange fire and dark walls
      caption: The original rendering path.
    - image: /assets/img/posts/d3pt-refactor/compare_0003_pt_32spp.png
      title: GPU path tracer
      alt: The same Doom 3 corridor in the path tracer, with illuminated wall panels and indirect light
      caption: A 32-sample-per-pixel path-traced capture.
---
## The project

I wanted to keep Doom 3's world, lights, and gameplay, but replace the way it draws a frame. Built on the dhewm3 source port, this personal project takes the geometry and lights submitted by the engine and feeds them into a GPU path tracer instead of the stock rasterizer.

## What I built

- Engine-side scene extraction and conversion of Doom 3 materials.
- GPU BVH construction and ray traversal, starting with a CUDA backend.
- Direct and indirect lighting, soft shadows, and volumetric rendering.
- A shared renderer interface and an OpenCL backend.
- Denoising investigations and fixed-sample demo captures for comparing results.

## What came out of it

The work grew from a first playable renderer into a study of material fidelity, backend portability, and renderer correctness. The articles cover both the implementation and the mistakes that shaped it, including the limits of individual benchmark and image-quality comparisons.

The writeups also describe the AI-assisted parts of development, particularly the backend refactor and material-rendering work.

The demo-capture experiments also led to [d3ptmark](https://d3ptmark.github.io/), using recorded Doom 3 views with a controlled sample budget.

## Code and demos

- [Renderer source code and build instructions](https://github.com/aknavj/dhewm3-cupt)
- [Watch the path-tracer renderer](https://www.youtube.com/watch?v=XF_veOHkVfI)
- [Browse more realtime rendering]({{ '/realtime-art/' | relative_url }})
