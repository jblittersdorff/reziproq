#!/usr/bin/env python3
"""Prepare local images and subset variable fonts from the approved website canvas.

Run with Python containing Pillow, fonttools and brotli:
    python scripts/prepare-assets.py
This tool downloads OFL texts only when they are absent. The website itself
never accesses the network for images or fonts.
"""
from __future__ import annotations

import hashlib
import html
import json
from pathlib import Path
import unicodedata
from urllib.request import urlopen

from PIL import Image
from fontTools import subset
from fontTools.ttLib import TTFont

WEBSITE = Path(__file__).resolve().parents[1]
REPOSITORY = WEBSITE.parents[1]
DESIGN = REPOSITORY / "docs" / "Website" / "design"
ASSETS = WEBSITE / "public" / "assets"
FONTS = WEBSITE / "public" / "fonts"

SOURCES = {
    "logo-light": ("1bd9832ee09c39c03e3f209545da76f1", (320, 634)),
    "logo-dark": ("de8dad1bb1a0cd058f120e97cc134687", (320, 643)),
    "founder": ("d2a883fc44087443296c8a71c40546c0", (240, 480)),
    "home-visual": ("f0df062171f973c0d7990ce0966956e6", (640, 1280)),
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare_images() -> dict:
    result = {}
    ASSETS.mkdir(parents=True, exist_ok=True)
    for name, (blob, widths) in SOURCES.items():
        source = DESIGN / "_blob" / blob
        variants = []
        with Image.open(source) as original:
            for width in widths:
                height = round(original.height * width / original.width)
                resized = original.resize((width, height), Image.Resampling.LANCZOS)
                filename = f"{name}-{width}.webp"
                # Logos are lossless to keep thin outlines and small typography crisp.
                resized.save(ASSETS / filename, "WEBP", lossless=name.startswith("logo-"), quality=90, method=6)
                with Image.open(ASSETS / filename) as check:
                    assert check.size == (width, height)
                variants.append({"src": f"/assets/{filename}", "width": width, "height": height})
        largest = variants[-1]
        result[name] = {
            **largest,
            "srcset": ", ".join(f"{v['src']} {v['width']}w" for v in variants),
            "variants": variants,
            "sourceSha256": sha256(source),
        }
    return result


def prepare_fonts() -> dict:
    FONTS.mkdir(parents=True, exist_ok=True)
    source_text = "".join(html.unescape(p.read_text()) for p in sorted((DESIGN / "project").glob("*.dc.html")))
    # Include every character in markup and executable text, not just the initial DOM.
    actual = {ord(char) for char in source_text if not unicodedata.category(char).startswith("C")}
    actual.add(0x00AD)  # Soft hyphens are used in the German copy.
    required = actual | set(range(0x20, 0x7F)) | set(range(0xA0, 0x100))
    required |= {ord(char) for char in '€ – — „ " ‚ \' … · → ✓ ×'}
    report = {"requiredCodepoints": [f"U+{code:04X}" for code in sorted(required)], "fonts": {}}
    covered_by_either = set()
    for name in ("Figtree", "Outfit"):
        source = DESIGN / "fonts" / f"{name}[wght].ttf"
        font = TTFont(source)
        original_map = font.getBestCmap()
        available = set(original_map)
        covered_by_either |= available
        expected = required & available
        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        options.name_languages = ["*"]
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=required)
        subsetter.subset(font)
        font.flavor = "woff2"
        target = FONTS / f"{name.lower()}-latin.woff2"
        font.save(target)
        checked = TTFont(target)
        assert expected <= set(checked.getBestCmap()), f"Lost supported glyphs in {name}"
        assert "fvar" in checked, f"Variable weight axis lost in {name}"
        license_path = FONTS / f"OFL-{name}.txt"
        license_url = f"https://raw.githubusercontent.com/google/fonts/main/ofl/{name.lower()}/OFL.txt"
        if not license_path.exists():
            with urlopen(license_url, timeout=30) as response:
                license_path.write_bytes(response.read())
        assert "SIL OPEN FONT LICENSE" in license_path.read_text(), "Unexpected font license"
        report["fonts"][name] = {
            "src": f"/fonts/{target.name}",
            "size": target.stat().st_size,
            "sourceSha256": sha256(source),
            "subsetSha256": sha256(target),
            "license": f"/fonts/{license_path.name}",
            "licenseSource": license_url,
            "supportedRequiredGlyphs": len(expected),
            "missingActualCodepoints": [f"U+{code:04X}" for code in sorted(actual - available)],
            "weightAxes": [{"tag": a.axisTag, "min": a.minValue, "max": a.maxValue} for a in checked["fvar"].axes],
        }
        checked.close()
        font.close()
    report["systemFallbackCodepoints"] = [f"U+{code:04X}" for code in sorted(actual - covered_by_either)]
    return report


def main() -> None:
    images = prepare_images()
    fonts = prepare_fonts()
    config = WEBSITE / "src" / "config"
    config.mkdir(parents=True, exist_ok=True)
    (config / "assets.json").write_text(json.dumps(images, ensure_ascii=False, indent=2) + "\n")
    (config / "font-coverage.json").write_text(json.dumps(fonts, ensure_ascii=False, indent=2) + "\n")
    print(f"Prepared {len(images)} images, {sum(len(v['variants']) for v in images.values())} WebP variants and 2 variable WOFF2 fonts.")
    print("Characters requiring system fallback:", ", ".join(fonts["systemFallbackCodepoints"]) or "none")


if __name__ == "__main__":
    main()
