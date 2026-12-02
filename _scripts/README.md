# Image previews

Gallery cards and project examples use committed WebP previews, bounded to
960 pixels on each side without upscaling. The original images stay unchanged
and are used for full-size views and social sharing.

From the repository root:

```powershell
python -m pip install -r _scripts\requirements.txt
python _scripts\build_previews.py
python -B -m unittest discover -s _scripts
```

Run the generator after changing gallery images. For a new project image,
add its path relative to `assets/img` to `PROJECT_IMAGES` in the script.
Commit the generated files under `assets/img/previews` with the content change.
Pillow is only needed to regenerate previews, not to build or serve Jekyll.

Gallery entries marked `archive: true` appear under the expandable archive.
A `process` image, with `process_title` and `process_caption`, adds a full-size
process view alongside its finished piece without a second thumbnail.

Project writeups get a collapsible contents list when they contain at least
four second-level headings. Other articles keep their simpler layout.
