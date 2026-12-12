# Development scripts

Run commands from the repository root.

## Image previews

Generate WebP previews (max 960 px per side, no upscaling). Originals stay unchanged.

```powershell
python -m pip install -r _scripts\requirements.txt
python _scripts\build_previews.py
python -B -m unittest discover -s _scripts
```

Regenerate after changing gallery images and commit `assets/img/previews`.
For new project images, add paths relative to `assets/img` to `PROJECT_IMAGES`
in [build_previews.py](build_previews.py).

## Local Jekyll preview

```powershell
bundle install
bundle exec jekyll serve --unpublished --host localhost --port 4000
```

Open http://localhost:4000/ using HTTP. Changes rebuild automatically;
`--unpublished` includes draft articles.

## BVH article demo

The CUDA path-tracing article includes a standalone 2D BVH traversal demo with
example rays, step-through intersection tests, and an exhaustive-search comparison.
Its trace distinguishes box misses from pruning beyond the closest hit.
Run its intersection, pruning, and step-replay checks with Node's built-in test runner:

```sh
node --test _scripts/test_bvh_demo.mjs
```
