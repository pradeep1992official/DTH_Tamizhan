"""Regenerate responsive WebP assets with Pillow: python scripts/optimize-images.py."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sources = [
    (path, [320, min(640, Image.open(path).width)])
    for path in (ROOT / "public/package-images").glob("*.png")
]
sources += [
    (ROOT / "public/images/dth-family-hero.webp", [480, 768, 1280]),
    (ROOT / "public/dth-tamizhan-logo.png", [64, 128]),
]
for path, widths in sources:
    with Image.open(path) as original:
        for width in sorted(set(widths)):
            target = path.with_name(f"{path.stem}-{width}.webp")
            resized = original.resize(
                (width, round(original.height * width / original.width)),
                Image.Resampling.LANCZOS,
            )
            resized.save(target, "WEBP", quality=80, method=6)
            print(f"{target.relative_to(ROOT)}: {target.stat().st_size:,} bytes")
