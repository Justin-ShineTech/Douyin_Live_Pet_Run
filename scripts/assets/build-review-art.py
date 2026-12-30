"""Lay out existing original artwork for the icon, cover and introduction draft."""
import argparse
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[2]
RUNTIME = ROOT / "assets" / "original" / "runtime"


def pet(name):
    with Image.open(RUNTIME / "characters" / f"{name}_poses.png") as atlas:
        frame = atlas.crop((0, 256, 256, 512)).convert("RGBA")
        return frame.crop(frame.getbbox())


def place(canvas, sprite, center, feet, height):
    width = round(sprite.width * height / sprite.height)
    rendered = sprite.resize((width, height), Image.Resampling.LANCZOS)
    canvas.alpha_composite(rendered, (round(center - width / 2), feet - height))


def background(size, position):
    with Image.open(RUNTIME / "maps" / "adventure_grove.webp") as forest:
        return ImageOps.fit(forest, size, Image.Resampling.LANCZOS, centering=position).convert("RGBA")


def banner(size, positions, heading_top, font_path):
    canvas = background(size, (.43, .53))
    overlay = Image.new("RGBA", size)
    draw = ImageDraw.Draw(overlay)
    midpoint = size[0] // 2
    panel_width = size[0] - 132
    draw.rounded_rectangle(
        (midpoint - panel_width // 2, heading_top, midpoint + panel_width // 2, heading_top + 216),
        32, fill=(250, 240, 217, 246), outline="#fff9e9", width=3,
    )
    draw.text((midpoint, heading_top + 80), "晨光森林跑团", anchor="mm",
              font=ImageFont.truetype(str(font_path), 92), fill="#234636")
    draw.text((midpoint, heading_top + 165), "免费加入萌宠队，一起探索五个区域", anchor="mm",
              font=ImageFont.truetype(str(font_path), 43), fill="#385c49")
    canvas.alpha_composite(overlay)
    for name, center, feet, height in positions:
        place(canvas, pet(name), center, feet, height)
    return canvas.convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--font", type=Path, default=Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/msyhbd.ttc")
    original = parser.parse_args()
    original.output.mkdir(parents=True, exist_ok=True)
    icon = background((512, 512), (.45, .59))
    place(icon, pet("fox_scarf"), 256, 446, 368)
    icon.convert("RGB").save(original.output / "morning-grove-icon.png", optimize=True)
    banner(
        (1280, 720), [("rabbit_plain", 323, 649, 250), ("cloud_plain", 945, 649, 238),
                      ("fox_scarf", 635, 661, 368)], 52, original.font,
    ).save(original.output / "morning-grove-cover.jpg", quality=91, optimize=True)
    banner(
        (1080, 1920), [("rabbit_plain", 246, 1510, 346), ("cloud_plain", 837, 1500, 332),
                       ("fox_scarf", 534, 1645, 570)], 300, original.font,
    ).save(original.output / "morning-grove-intro.jpg", quality=91, optimize=True)


if __name__ == "__main__":
    main()
