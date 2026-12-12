---
layout: article
project: doom3
description: "Replacing Doom 3's rasterizer with a CUDA path tracer: scene extraction, GPU BVH construction, material translation, and the development images that exposed the mistakes."
image: /assets/img/posts/d3pt_pathtraced.png
title: "Implementing a CUDA Path Tracer Inside Doom 3"
tags: cuda path-tracing doom3 idtech4 rendering dhewm3
categories: graphics
---

> I've wanted to do this since 2004. It turned out to be both easier and harder than I expected.

The idea was simple: keep *Doom 3*'s world, lights, and gameplay, but replace the code that draws the frame. Built on the [dhewm3](https://dhewm3.org/) source port, my CUDA renderer takes geometry and lights from idTech 4, builds a bounding volume hierarchy on the GPU, traces rays, and presents the result through OpenGL.

Getting a recognizable image was the first milestone. Making that image still look like *Doom 3* was the project.

<figure class="pt-figure">
  <img src="{{ '/assets/img/posts/d3pt_gl_vs_cuda.png' | relative_url }}" width="2048" height="768" alt="The same Enpro doorway beneath overhead pipes, rendered by OpenGL on the left and the CUDA path tracer on the right">
  <figcaption><strong>Two renderers, different lighting setups.</strong> Look at the wall above the door and the ceiling around the pipes. More of both is visible in the CUDA capture on the right.</figcaption>
</figure>

This article follows the **staged CUDA implementation**. Unless stated otherwise, implementation details refer to [branch 5 at commit `72c7739`](https://github.com/d3ptmark/d3ptmark/tree/72c773945127290c851ecf3ee35af65b2a8411f1). The [follow-up article]({% post_url 2026-11-28-Refactoring-Path-tracer-for-Doom3 %}) covers the shared backend, OpenCL port, and later correctness work.

**Tutorial source:** [d3ptmark/d3ptmark, CUDA development branches](https://github.com/d3ptmark/d3ptmark/tree/cu-pathtracer-5).

> **About the captures:** These development records span different builds and lighting settings. Early experiments used ambient sky and ambient boosts absent from the original game. Sample counts and console configurations are not known for every capture, so the media are not controlled lighting comparisons, convergence tests, or timing results.

The implementation comes down to three questions:

1. What scene data can I reuse from the engine, and what does its visibility system leave out?
2. How can I intersect that scene efficiently on the GPU?
3. How do I translate materials and lights authored for a different rendering model?

## Why Doom 3?

*Doom 3* is a useful candidate because it has no baked lightmaps to undo. Its placed lights already carry positions, colors, radii, and projection parameters. The source is GPL, and dhewm3 provides a modern CMake build. Schied's [Q2VKPT](https://github.com/cschied/q2vkpt) had also shown that replacing a classic id engine's renderer with a real-time path tracer was practical.

There was a personal reason too. I first played *Doom 3* on an AMD Duron 700 MHz with a Radeon 9250, a machine I still keep in a closet. Its per-pixel lighting and stencil shadows stayed with me.

<details class="pt-aside">
  <summary>Before Doom 3: my early path tracers</summary>
  <p>By 2008 I was writing hobby engines against the Doom 3 SDK. Around 2009–2010 I was also experimenting with small sphere-based path tracers, closely following <a href="http://www.kevinbeason.com/smallpt/">smallpt</a> and <a href="https://github.com/JarkkoPFC/tokaspt">tokaspt</a>. Those experiments convinced me the technique was within reach.</p>
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_cornell-box-2010.png' | relative_url }}" width="960" height="540" loading="lazy" alt="An early Cornell-box-style render with red and green walls, a ceiling light, and two reflective spheres">
    <figcaption><strong>Around 2010.</strong> One of my early path-tracing approaches, long before the Doom 3 integration. Look for the colored walls reflected in the spheres and the repeated ceiling-light reflections.</figcaption>
  </figure>
</details>

<details class="pt-aside" id="six-development-snapshots" markdown="1">
  <summary>The development snapshots and source branches</summary>

I built up the backend, intersections, acceleration, textures, and lighting in separate steps:

| Branch | What the code establishes |
|---|---|
| [0 — CUDA backend](https://github.com/d3ptmark/d3ptmark/tree/cu-backend-0) | A CUDA kernel writes procedural RGB noise into the framebuffer. This proves the compute-to-display path; it does not trace scene geometry. |
| [1 — Triangle rendering](https://github.com/d3ptmark/d3ptmark/tree/cu-draw-tris-1) | Camera rays test every submitted triangle using Möller–Trumbore intersection. Hits receive deterministic per-triangle debug colors. |
| [2 — BVH](https://github.com/d3ptmark/d3ptmark/tree/cu-draw-bvh-2) | A CPU-built, 12-bin surface-area-heuristic BVH replaces the brute-force search in the accelerated path. The GPU traverses the uploaded tree. |
| [3 — Textured shading](https://github.com/d3ptmark/d3ptmark/tree/cu-draw-shading-3) | Barycentric interpolation supplies normals and UVs for texture lookup. A fixed light direction and a constant ambient term make the textured geometry readable before using the game's light setup. |
| [4 — Scene lights and material stages](https://github.com/d3ptmark/d3ptmark/tree/cu-draw-shading-lights-4) | Extracted lights and expanded material handling feed ray-traced shading. This branch also already contains an early multi-bounce path kernel with a synthetic sky gradient. |
| [5 — Path tracer](https://github.com/d3ptmark/d3ptmark/tree/cu-pathtracer-5) | The fuller PBR path tracer adds GPU LBVH construction, configurable sampling and accumulation, transparency handling, volumetrics, and capture tools. Sky intensity defaults to zero, and the path kernel has no global ambient fill. |

The branches are cumulative snapshots. Branch 4 already traces paths; branch 5 expands the path tracer and adds the GPU builder and capture tools described below.

</details>

## Replacing One Backend Call

The integration is deliberately conservative. The CUDA code lives in `renderer_cuda/` beside the stock renderer. At the backend handoff, `RB_CUDA_DrawView()` takes the place of `RB_DrawView()`. Gameplay and the engine's scene submission stay in place.

```text
                  engine submits a view
                           |
             +-------------+-------------+
             |                           |
        RB_DrawView()            RB_CUDA_DrawView()
             |                           |
      rasterize surfaces          flatten scene data       CPU
      stencil shadow volumes              |
      accumulate light passes      upload to device
             |                           |
             |                      build LBVH             GPU
             |                           |
             |                   trace + shade + accumulate
             |                           |
             |                   tone map HDR to RGBA8
             |                           |
             |                    read back pixels         CPU
             |                           |
             +-----------> OpenGL presentation
```

The important boundary is not “OpenGL versus CUDA everywhere.” OpenGL still presents the image. What changes is how the pixels are computed.

| Stage | Work in the CUDA path |
|---|---|
| Extract | Flatten submitted surfaces, evaluated materials, and lights |
| Upload | Copy scene arrays; reuse cached textures and materials |
| Build | Construct a linear BVH over the current triangles |
| Trace | Generate primary rays, evaluate hits, cast shadow and bounce rays |
| Accumulate | Add sample estimates to a persistent HDR buffer |
| Present | Tone map, copy back to the CPU, and draw with `glDrawPixels` |

That last readback is a compromise, not a feature. There is no GL–CUDA interop in this version.

<details class="pt-aside">
  <summary>Early in-game tests with experimental ambient lighting</summary>
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_early-development.png' | relative_url }}" width="2044" height="766" loading="lazy" alt="A Doom 3 doorway in OpenGL beside a pale, grainy path-tracing experiment using ambient sky and boosted ambient lighting">
    <figcaption><strong>Ambient-lighting experiment.</strong> Compare the door frame and first-person model across both halves. On the right, broad ambient illumination lifts the dark areas while sampling noise remains visible.</figcaption>
  </figure>
  <figure class="video-embed">
    <video controls playsinline preload="none" width="960" height="720" poster="{{ '/assets/img/posts/d3pt_early-ingame-poster.jpg' | relative_url }}" aria-label="Early in-game CUDA rendering test" aria-describedby="d3pt-early-ingame-caption">
      <source src="{{ '/assets/video/posts/d3pt/d3-cu-early-ingame-rendering-test.mp4' | relative_url }}" type="video/mp4">
      <a href="{{ '/assets/video/posts/d3pt/d3-cu-early-ingame-rendering-test.mp4' | relative_url }}">Watch the early in-game rendering test (MP4).</a>
    </video>
    <figcaption id="d3pt-early-ingame-caption"><strong>Early in-game lighting experiment.</strong> Follow the doors and corridors as the camera moves through the broadly lit interior. Silent recording, about 1 minute 50 seconds.</figcaption>
  </figure>
</details>

## Feeding the Tracer a Scene

The scene extractor walks `backEnd.viewDef->drawSurfs`, copying positions, normals, tangents, UVs, and indices into flat arrays. Entity transforms are baked into world space on the CPU. Materials are flattened from `idMaterial` stages into `cudaMaterial_t`; `viewLights` become `cudaLight_t` entries for point, parallel, and projected lights.

Those are convenient inputs, but they are **the engine's submitted view, not necessarily the complete world**.

The potentially visible set (PVS), portal visibility, and other culling decisions exist to reduce rasterization work. A surface that the primary camera does not need can still block a shadow ray or appear in a reflection. No intersection algorithm can recover a triangle that never entered its BVH.

```text
camera ----> visible floor ----> bounce toward an off-screen wall
                  |                         |
            in drawSurfs             absent from drawSurfs?
                                            |
                                 the BVH cannot intersect it
```

<figure class="video-embed">
  <video controls playsinline preload="none" width="960" height="720" poster="{{ '/assets/img/posts/d3pt_pvs-bvh-poster.jpg' | relative_url }}" aria-label="Early PVS-to-BVH geometry feed issue" aria-describedby="d3pt-pvs-bvh-caption">
    <source src="{{ '/assets/video/posts/d3pt/d3-cu-pvs-to-bvh-feed-issue.mp4' | relative_url }}" type="video/mp4">
    <a href="{{ '/assets/video/posts/d3pt/d3-cu-pvs-to-bvh-feed-issue.mp4' | relative_url }}">Watch the PVS-to-BVH feed issue (MP4).</a>
  </video>
  <figcaption id="d3pt-pvs-bvh-caption"><strong>A geometry-feed failure in Enpro.</strong> After the loading screen, watch the pale gaps between pieces of the level as the camera turns. This early PVS-to-BVH issue illustrates missing scene coverage, not an intended debug style. Silent recording, about 25 seconds.</figcaption>
</figure>

This is a limit of the integration strategy: reusing the draw list gets a renderer running quickly, but complete secondary-ray visibility requires a broader scene representation.

## Building and Traversing the GPU BVH

Testing every ray against every triangle quickly becomes impractical. A bounding volume hierarchy groups triangles under axis-aligned bounding boxes (AABBs). If a ray misses a parent box, it can skip every triangle below it.

The first acceleration milestone, [branch 2's builder](https://github.com/d3ptmark/d3ptmark/blob/40c3ea858da410f704483428ad0e1c9561d90539/neo/renderer_cuda/cu_renderer_bvh.cpp#L73), runs on the CPU. It evaluates candidate splits using 12 spatial bins per axis and a surface-area heuristic, then uploads the tree for GPU traversal. This establishes accelerated intersections before introducing a GPU builder.

By branch 5, the [builder has moved to a GPU LBVH](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_renderer_lbvh.cu#L285). It still rebuilds one tree each frame so moving entities can participate. Construction follows Karras's 2012 linear-BVH approach:

```text
triangle centroids
       |
normalize within scene bounds
       |
interleave x/y/z bits -> 30-bit Morton keys
       |
sort keys + triangle indices       Thrust sort_by_key
       |
shared key prefixes -> radix tree
       |
triangle bounds -> leaf nodes
       |
union child bounds upward -> complete BVH
```

Morton keys put nearby centroids near one another in a one-dimensional ordering. Each internal node finds a range and split from shared key prefixes, with an index tiebreaker for duplicate keys. Leaf boxes are epsilon-padded; a bottom-up pass combines them. The second child to signal completion triggers its parent's bounds calculation.

The main build path uses four custom kernels and a Thrust sort. Scene bounds are still computed on the CPU. The custom GPU work runs on a dedicated stream, but the sort uses the default stream with synchronization around it. “Built on the GPU” therefore does not mean “every preparation step is on the GPU” or “no host-side stalls.”

### Rejecting a Box Before Testing Its Triangles

A ray is $\mathbf{r}(t)=\mathbf{o}+t\mathbf{d}$. For a box with minimum corner $\mathbf{b}^{-}$ and maximum corner $\mathbf{b}^{+}$, each nonparallel axis gives an interval:

$$
t_a^-=\min\left(\frac{b_a^- - o_a}{d_a},\frac{b_a^+ - o_a}{d_a}\right),
\qquad
t_a^+=\max\left(\frac{b_a^- - o_a}{d_a},\frac{b_a^+ - o_a}{d_a}\right).
$$

The slab intervals must overlap the ray's valid distance range:

$$
\max\left(t_{\min},\max_a t_a^-\right)
\leq
\min\left(t_{\mathrm{closest}},\min_a t_a^+\right).
$$

For a parallel axis, test whether the ray origin lies inside that slab instead of dividing by zero. Once a triangle is hit, its distance tightens $t_{\mathrm{closest}}$, allowing more boxes to be rejected.

{% include d3pt-bvh-demo.html %}

The CUDA traversal uses a 128-entry stack. It estimates near/far order by projecting child-box centers onto the ray direction, then pushes the estimated farther child first so the nearer child is popped first. This is a useful heuristic, **not an exact ordering by box entry distance**.

The traversal idea, stripped of storage and overflow handling, is:

```text
push root
while work remains:
    pop node
    if box misses the ray before the closest hit: continue
    if leaf: test triangles and tighten the closest hit
    else: push estimated far child, then estimated near child
```

<figure class="pt-figure">
  <img src="{{ '/assets/img/posts/d3pt_bhvdebug.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="Doom 3 geometry rendered with random per-triangle colors in the BVH traversal debug mode">
  <figcaption><strong>Debug geometry before debugging light.</strong> <code>r_cuMode 1</code> colors triangles independently. Look for continuous silhouettes and intact surfaces; material appearance is deliberately irrelevant here. Missing geometry in this view points upstream of the BRDF.</figcaption>
</figure>

## Translating Materials, Not Just Textures

I underestimated this part. A Doom 3 material is a multi-stage program, not a single texture assignment. It can contain interaction stages, blend operations, alpha tests, vertex colors, and animated shader registers. The tracer wants a much flatter description.

| Engine input | Tracer interpretation | What to inspect |
|---|---|---|
| Diffuse stage | Albedo texture and color multiplier | Does the base color survive without lighting? |
| Bump stage | Tangent-space normal map | Are curved surfaces continuous, without flipped patches? |
| Specular stage | Specular tint plus heuristic roughness/metallic values | Do painted and bare metal retain different visual weight? |
| Coverage and blend state | Cutout, transmission, additive, or modulate behavior | Do grates have holes? Do decals remain overlays? |
| Non-interaction stages | Emissive contribution where appropriate | Do screens and light panels remain visible? |

The roughness/metallic conversion is a heuristic, not recovered physical data. These textures were authored for idTech 4's interaction shaders. Deriving physically meaningful PBR parameters from specular luminance alone is not possible.

For RXGB-compressed normal maps, X comes from alpha rather than red. That channel reconstruction is separate from the tangent-frame problem: some meshes have zero-length or collinear tangent vectors. A fallback orthonormal basis from the geometric normal prevents those frames from producing scrambled shading.

Texture scale, rotation, and scrolling are read from shader registers. Branch 5's [material cache](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_renderer_material.cpp#L13) is keyed by the `idMaterial` pointer. That is fast, but declaration identity is not the same as evaluated per-draw state; the [later material refactor]({% post_url 2026-11-28-Refactoring-Path-tracer-for-Doom3 %}#translating-a-draw-not-just-a-material-name) addresses that distinction.

<div class="pt-media-grid">
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_albedo.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="Unlit albedo textures in the Doom 3 diagnostic view">
    <figcaption><strong>Albedo, mode 4.</strong> Check texture placement and base colors without confusing them with illumination.</figcaption>
  </figure>
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_normal.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="Color-coded normal-map diagnostic for the same Doom 3 viewpoint">
    <figcaption><strong>Normals, mode 5.</strong> Look for abrupt orientation changes on pipes and trim that should shade continuously.</figcaption>
  </figure>
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_specular.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="Specular-map diagnostic showing the intensity pattern across Doom 3 surfaces">
    <figcaption><strong>Specular input, mode 6.</strong> This is a material input, not a rendered reflection or a roughness ground truth.</figcaption>
  </figure>
</div>

### A Decal Is Not Another Opaque Wall

The GL renderer handles overlapping layers through draw order and blending. A tracer encounters intersections along a ray instead. Each hit needs a behavioral classification:

```text
cutout hole       -> continue
additive layer    -> add radiance, continue
modulate layer    -> multiply throughput, continue
translucent layer -> composite/attenuate, continue
opaque surface   -> shade and spend a bounce
```

Transparent passes have their own iteration limit so a stack of overlays cannot loop forever, but they do not all consume opaque-bounce depth. Opaque `noShadows` decals need special treatment too: light the overlay and continue to the underlying surface instead of turning a blood splatter into a wall.

[Fully path-traced Enpro cinematic — material/decal issue](https://www.youtube.com/watch?v=HWzbplsBm0A)

**Development recording:** an Enpro cinematic rendered entirely by the path tracer, with a material/decal issue still present.

## Lighting the Surfaces

Once geometry and material inputs are believable, the target is the rendering equation:

$$
L_o(\mathbf{x},\omega_o)=L_e(\mathbf{x},\omega_o)+
\int_{\Omega^+}
f_r(\mathbf{x},\omega_i,\omega_o)\,
L_i(\mathbf{x},\omega_i)\,
(\mathbf{n}\cdot\omega_i)\,d\omega_i.
$$

$L_e$ is emission, $L_i$ is arriving radiance, and $f_r$ is the BRDF. The cosine measures projected area. In the implementation, direct-light evaluation already includes that cosine; multiplying it again at the BRDF call site would darken the result incorrectly.

### The BRDF and the Compatibility Knob

Branch 5's [opaque shading model](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_renderer_material.cuh#L120) combines Lambertian diffuse with Cook–Torrance specular:

$$
f_r=(1-F)(1-m)\frac{\mathbf{c}}{\pi}
+s\,\mathbf{c}_{\mathrm{spec}}\,
\frac{D_{\mathrm{GGX}}\,G\,F}
{4(\mathbf{n}\cdot\omega_i)(\mathbf{n}\cdot\omega_o)}.
$$

Here $\mathbf{c}$ is albedo, $m$ is metallic weight, $\mathbf{c}_{\mathrm{spec}}$ is the specular-map tint, and $s$ is `r_cuSpecularBoost`. The denominator is guarded in code near grazing angles.

For perceptual roughness $r$, the implementation uses $\alpha=r^2$:

$$
D_{\mathrm{GGX}}(\mathbf{h})=
\frac{\alpha^2}
{\pi\left[(\mathbf{n}\cdot\mathbf{h})^2(\alpha^2-1)+1\right]^2}.
$$

$\mathbf{h}$ is the normalized half-vector between the light and view directions. Smith's geometry term approximates microfacet masking and shadowing, and Schlick's Fresnel approximation raises reflectance toward grazing angles. Roughness changes the highlight's shape; it is not simply a brightness control.

The compatibility knob matters because Doom 3's original interaction shaders double their specular contribution. A default boost of 2 preserves some of that authored visual weight. It does **not** make a GGX BRDF mathematically equivalent to the original shader, and the boosted result should not be described as strictly energy-conserving.

### Sampling Placed Lights

Point-light falloff approximates the game's finite light volumes, rather than applying inverse-square attenuation to values authored for a different model:

$$
A(d)=
\begin{cases}
\left[1-(d/R)^2\right]^2, & 0\leq d<R,\\
0, & d\geq R.
\end{cases}
$$

$R$ is the light's effective falloff radius. The explicit cutoff matters: extending the polynomial beyond $R$ would make distant light grow again.

Projected lights carry texture-frustum planes. Dot products against these planes give projection and falloff coordinates; the light texture determines the pattern inside the volume. A featureless bright cone can therefore indicate a projection-coordinate bug, not insufficient samples.

For $M$ uniformly selected lights from a list of $N$, the direct-light sum is estimated as:

$$
\widehat{L}_{\mathrm{direct}}=\frac{N}{M}\sum_{j=1}^{M} C_{\ell_j}.
$$

$C_{\ell_j}$ includes the sampled light's BRDF, cosine, attenuation, and visibility contribution. The $N/M$ factor compensates for uniform light selection; it does not remove bias from clamps or other approximations elsewhere.

Shadow rays must evaluate cutouts and transmissive layers too. Otherwise a chain-link fence becomes a solid shadow caster. Jittering light positions produces soft-shadow estimates, with the scale exposed through `r_cuSoftShadowScale`.

### Bounce Light Without Washing Out the Corridors

The early lighting experiments added a synthetic ambient sky and boosted ambient illumination. Both lift the dark areas across an interior; their contributions need to be separated from light arriving through surface bounces.

The source makes the distinction concrete. Branch 3's [simple textured shader](https://github.com/d3ptmark/d3ptmark/blob/a31e84e6dde66e3307670177006e8a42eb6c717a/neo/renderer_cuda/cu_renderer_main.cu#L339) has a constant ambient term of `0.5`. Branch 4's [path kernel](https://github.com/d3ptmark/d3ptmark/blob/59d166784be523815d0275916d01ad4b2da42ebf/neo/renderer_cuda/cu_kernel_pathtracing.cuh#L76) adds a synthetic sky on ray misses, including bounce misses. That lets the artificial environment contribute to interior lighting, especially when geometry is missing from the submitted scene.

By branch 5, [`r_cuSkyIntensity` defaults to `0.0`](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_renderer.cpp#L47). The remaining optional sky is restricted to primary-ray misses, and the [path kernel explicitly has no ambient fill](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_kernel_pathtracing.cuh#L675). This brings the lighting back toward the game's placed sources, with emissive and bounced contributions rather than a blanket environment term. Ambient-only material stages, such as self-lit overlays, are a different concern from global ambient illumination.

The kernel has an iterative path loop and a separate primary-hit indirect-light helper. That helper samples one cosine-weighted direction, passes through a limited number of transparent surfaces, and evaluates direct lighting at the next opaque hit. **The helper's one-bounce estimate is not a statement that every path in the renderer is limited to one bounce.**

```text
camera -> floor -------------------------------> eye-path hit
            |
            +---- sampled direction -> wall ----> one indirect hit
                                         |
                                         +----> placed light
                                                (shadow test)
```

For cosine-weighted sampling, $p(\omega_i)=(\mathbf{n}\cdot\omega_i)/\pi$. The usual path-throughput update is:

$$
\boldsymbol{\beta}_{k+1}
=\boldsymbol{\beta}_k\,
\frac{f_r\,(\mathbf{n}\cdot\omega_i)}{p(\omega_i)}
=\boldsymbol{\beta}_k\,\pi f_r.
$$

This updates the path's weight, not its radiance; arriving light is accumulated separately. For a purely Lambertian BRDF, the update reduces to multiplication by albedo. Cosine sampling is less suitable for sharp glossy lobes, which need many samples to resolve.

The aim is to add bounce light while retaining the contrast of the authored lighting. More ambient energy is not automatically more faithful to Doom 3.

<div class="pt-media-grid">
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_raytraced.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="Doom 3 diagnostic view using Whitted-style direct lighting and reflections">
    <figcaption><strong>Whitted-style mode 7.</strong> Direct lighting, Blinn–Phong specular, and mirror reflections provide a useful intermediate check.</figcaption>
  </figure>
  <figure class="pt-figure">
    <img src="{{ '/assets/img/posts/d3pt_pathtraced.png' | relative_url }}" width="1024" height="770" loading="lazy" alt="The same Doom 3 viewpoint rendered in the PBR path-tracing mode">
    <figcaption><strong>PBR mode 0.</strong> Compare the shaded recesses and metal surfaces. These modes change both shading and light transport, so their difference does not isolate indirect illumination alone.</figcaption>
  </figure>
</div>

## Light Through the Air

I wanted to see a flashlight beam scattering through a dark corridor. That requires more than lighting the wall where the beam ends.

For sampled lights with volumetrics enabled, the [kernel marches along primary and first-secondary ray segments](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_kernel_pathtracing.cuh#L658), at path depths 0 and 1. At each step it evaluates a light, casts a shadow ray, and adds in-scattered radiance. Beer–Lambert transmittance reduces the light that survives a distance $s$ through a homogeneous medium:

$$
T(s)=e^{-\sigma_t s}.
$$

$\sigma_t$ is the extinction coefficient. A Henyey–Greenstein phase function controls scattering direction; projected light textures also tint the sampled light. More marching steps and shadow queries make this an expensive addition, separate from the number of surface bounces.

<figure class="pt-figure">
  <img src="{{ '/assets/img/posts/d3pt_volumetric.png' | relative_url }}" width="1024" height="768" loading="lazy" alt="Light shafts crossing a dark metal corridor through a noisy participating medium">
  <figcaption><strong>Look between the surfaces.</strong> The shafts are visible in the air before they reach the wall panels. Sampling noise remains; the haze is a volume contribution, not simply brighter albedo or a glow painted onto the final image.</figcaption>
</figure>

## Turning Noisy Samples into an Image

There is no denoiser in this CUDA snapshot. Each launch generates jittered primary rays in 16 × 16 thread blocks. Per-pixel estimates accumulate in an HDR buffer, then tone mapping and gamma correction produce the displayed image.

For a fixed view and unchanged scene, the running mean after $n$ equal-weight sample estimates is:

$$
\overline{L}_n=\frac{1}{n}\sum_{i=1}^{n}L_i
=\overline{L}_{n-1}+\frac{L_n-\overline{L}_{n-1}}{n}.
$$

Under independent sampling with finite variance, standard error decreases approximately as $1/\sqrt{n}$. Four times the samples therefore buys roughly half the sampling noise. Clamping can still introduce bias.

<figure class="pt-figure">
  <img src="{{ '/assets/img/posts/d3pt_early-noisy-sample.png' | relative_url }}" width="1021" height="768" loading="lazy" alt="An early Doom 3 path-traced interior with bright panels, a blue-white pool of floor light, and heavy sampling noise">
  <figcaption><strong>An early noisy sample.</strong> Follow the pool of light on the floor, then the darker surrounding surfaces where noise dominates.</figcaption>
</figure>

Camera movement resets the accumulation because a pixel now sees a different ray. Changing geometry, materials, or lighting can also invalidate history; averaging animated content without tracking those changes can smear it. This simple mean is not a temporal-reprojection system.

<figure class="video-embed">
  <video controls playsinline preload="none" width="960" height="722" poster="{{ '/assets/img/posts/d3pt_accumulation-poster.jpg' | relative_url }}" aria-label="Early progressive accumulation test" aria-describedby="d3pt-accumulation-caption">
    <source src="{{ '/assets/video/posts/d3pt/d3-cu-progressive-accumulation.mp4' | relative_url }}" type="video/mp4">
    <a href="{{ '/assets/video/posts/d3pt/d3-cu-progressive-accumulation.mp4' | relative_url }}">Watch the progressive accumulation test (MP4).</a>
  </video>
  <figcaption id="d3pt-accumulation-caption"><strong>Accumulation in motion.</strong> Compare quieter moments with camera movement and changing scene content. Silent recording, about 33 seconds.</figcaption>
</figure>

[Built-in GL-to-PT switching — progressive rendering on selected sequence frames](https://www.youtube.com/watch?v=w7ajJqKXxfA)

**What to watch:** the built-in mode swaps the GL renderer for progressive path tracing on selected frames of a rendering sequence. The [`r_cuSequence` state machine](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/tr_render_cu_stats.cpp#L259) advances to the requested range in GL, freezes game time, and accumulates a PT image before saving it and advancing again:

```text
GL: advance to requested start
               |
               v
       freeze game time <------------------+
               |                           |
       PT: reset + accumulate              |
               |                           |
          save image                       |
               |                           |
       advance game time one tick ---------+
                        (until end of range)
```

Holding those views for accumulation is different from computing every displayed frame at the sequence's playback rate. The sequence code counts accumulated renders toward its target; samples per pixel per render remain a separate setting.

## Limits of This First Version

This playable rendering experiment leaves several integration and sampling problems unresolved:

- **Scene coverage:** the submitted-view feed can omit geometry needed by secondary rays.
- **Construction and presentation:** rebuilding static geometry and reading pixels back through the CPU both add avoidable work.
- **Sampling:** cosine-weighted directions are inefficient for sharp specular lobes; there is no multiple importance sampling or denoiser here.
- **Bias and compatibility:** specular boosts, falloff approximations, finite transparency walks, throughput thresholds, and firefly clamps trade physical fidelity for stability or the intended look. Russian-roulette compensation does not make those other approximations unbiased.
- **Capacity policies:** geometry, texture, and light counts have compile-time limits, including 1M triangles, 2K textures, and 512 lights. The branch 5 [BVH output and scratch buffers grow when needed](https://github.com/d3ptmark/d3ptmark/blob/72c773945127290c851ecf3ee35af65b2a8411f1/neo/renderer_cuda/cu_renderer_bvh.cpp#L35); not every scene buffer is allocated once at a fixed size.
- **Material coverage:** flattened stages and pointer-keyed caching do not reproduce every animated, blended, or per-draw material behavior.

The build is gated by `-DCUDA_PATHTRACER=ON`, and `r_cuDraw 1` selects the CUDA path at runtime. Console controls expose sampling, bounce depth, shadows, fog, and tone mapping. With CUDA disabled at build time, the stock GL renderer remains available.

I can walk through the game with this renderer. A useful timing table still needs a named GPU, scene or demo frame, internal resolution, sample budget, and enabled effects, with BVH construction, tracing, and readback reported separately.

The next architectural steps were a shared scene/backend interface and an OpenCL port. Those are covered in [the follow-up]({% post_url 2026-11-28-Refactoring-Path-tracer-for-Doom3 %}); two-level acceleration, interop, and better sampling address different costs and need their own measurements.

The main lesson was not that path tracing replaces the old renderer's assumptions automatically. It was that those assumptions live in the scene feed, material stages, and light values as much as in the shader. Debug those inputs first. A plausible image can still be the wrong image.

## References

- **Implementation snapshot:** [d3ptmark/d3ptmark, `72c7739`](https://github.com/d3ptmark/d3ptmark/tree/72c773945127290c851ecf3ee35af65b2a8411f1), the `cu-pathtracer-5` branch tip used for the detailed explanations
- **Development stages:** the six linked branches in [Six Development Snapshots](#six-development-snapshots)
- Christoph Schied, [Q2VKPT — Quake 2 Vulkan Path Tracer](https://github.com/cschied/q2vkpt), 2019
- Tero Karras, [Maximizing Parallelism in the Construction of BVHs, Octrees, and k-d Trees](https://research.nvidia.com/publication/2012-06_maximizing-parallelism-construction-bvhs-octrees-and-k-d-trees), HPG 2012
- [dhewm3 — Doom 3 GPL Source Port](https://dhewm3.org/)
- id Software, [Doom 3 GPL Source Code](https://github.com/id-Software/DOOM-3), 2011
- Matt Pharr, Wenzel Jakob, Greg Humphreys, [Physically Based Rendering: From Theory to Implementation](https://pbr-book.org/4ed/), 4th Edition
- Brian Karis, [Real Shading in Unreal Engine 4](https://blog.selfshadow.com/publications/s2013-shading-course/karis/s2013_pbs_epic_notes_v2.pdf), 2013
- James T. Kajiya, *The Rendering Equation*, SIGGRAPH 1986
- Turner Whitted, *An Improved Illumination Model for Shaded Display*, Communications of the ACM, 1980
