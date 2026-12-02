from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / "assets" / "img"
PREVIEWS = IMAGES / "previews"
PROJECT_IMAGES = (
    "posts/d3pt_pathtraced.png",
    "posts/d3pt-refactor/compare_0003_opengl.png",
    "posts/d3pt-refactor/compare_0003_pt_32spp.png",
    "posts/scgmap/nodsdk-tools.jpg",
    "posts/scgmap/radiant-entity-templates.png",
    "posts/scgmap/scghost-lightmap-calc-2.png",
)


def build_previews():
    sources = {
        image
        for folder in ("renders-rt", "renders-stills")
        for image in (IMAGES / folder).iterdir()
        if image.suffix.lower() in (".png", ".jpg", ".jpeg")
    }
    sources.update(IMAGES.joinpath(*name.split("/")) for name in PROJECT_IMAGES)
    original_bytes = 0
    preview_bytes = 0

    for source in sorted(sources):
        destination = PREVIEWS / source.relative_to(IMAGES)
        destination = destination.with_name(destination.name + ".webp")
        with Image.open(source) as original:
            image = ImageOps.exif_transpose(original)
            image.thumbnail((960, 960), Image.Resampling.LANCZOS)
            image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            output = BytesIO()
            image.save(output, format="WEBP", quality=84, method=6)
        content = output.getvalue()
        destination.parent.mkdir(parents=True, exist_ok=True)
        if not destination.exists() or destination.read_bytes() != content:
            destination.write_bytes(content)
        original_bytes += source.stat().st_size
        preview_bytes += len(content)

    reduction = 100 * (1 - preview_bytes / original_bytes)
    print(
        f"{len(sources)} previews: {original_bytes / 1024:.0f} KiB originals -> "
        f"{preview_bytes / 1024:.0f} KiB WebP ({reduction:.1f}% smaller)."
    )


if __name__ == "__main__":
    build_previews()
