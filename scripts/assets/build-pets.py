"""Pack the original 4×5 pose sheets into the game's fixed 256px atlas cells."""

from pathlib import Path
from argparse import ArgumentParser
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2] / "assets" / "original"
SPECIES = {
    # Matte floor, horizontal neck position, vertical neck positions by action.
    "fox": (155, 0.66, (0.54, 0.50, 0.54, 0.52, 0.51)),
    "rabbit": (215, 0.57, (0.64, 0.60, 0.65, 0.65, 0.61)),
    "cloud": (130, 0.62, (0.60, 0.62, 0.62, 0.61, 0.61)),
}
SIZE = 256
ORIGIN = (128, 224)


def isolate(cell, floor):
    alpha = cell.getchannel("A")
    opaque = alpha.point(lambda value: 255 if value >= 236 else 0)
    candidates = [(x, y) for y in range(65, 215, 8) for x in range(65, 225, 8)
                  if opaque.getpixel((x, y))]
    seed = min(candidates, key=lambda p: (p[0] - 146) ** 2 + (p[1] - 130) ** 2)
    ImageDraw.floodfill(opaque, seed, 128)
    silhouette = opaque.point(lambda value: 255 if value == 128 else 0)
    feather = silhouette.filter(ImageFilter.MaxFilter(3))
    matte = alpha.point(lambda value: min(255, max(0, round((value - floor) * 255 / (245 - floor)))))
    matte.paste(0, mask=feather.point(lambda value: 255 - value))
    cell.putalpha(matte)
    return cell.crop(matte.getbbox())


def scarf(scale, sway):
    # Original accessory, painted oversize so its curved edges downsample smoothly.
    layer = Image.new("RGBA", (110, 66))
    drawing = ImageDraw.Draw(layer)
    drawing.ellipse((17, 13, 60, 40), fill="#629b84")
    drawing.ellipse((6, 27 + sway, 47, 43 + sway), fill="#82bfa1")
    drawing.ellipse((5, 23 + sway, 35, 32 + sway), fill="#a9d2ad")
    drawing.polygon([(40, 14), (97, 13), (103, 23), (89, 43), (73, 57),
                     (65, 58), (44, 43), (32, 28)], fill="#548c79")
    drawing.polygon([(38, 14), (93, 12), (98, 22), (86, 39), (70, 52),
                     (60, 50), (41, 37), (33, 24)], fill="#87bfa7")
    drawing.line([(38, 19), (61, 22), (84, 19), (94, 15)], fill="#b2d7b3", width=6, joint="curve")
    drawing.line([(47, 30), (68, 38), (85, 30)], fill="#70ad97", width=4, joint="curve")
    return layer.resize((round(110 * scale), round(66 * scale)), Image.Resampling.LANCZOS)


def build(skin, settings, check):
    floor, neck_x, neck_rows = settings
    source = Image.open(ROOT / "source" / "characters" / skin / "v002" / f"{skin}_poses.png").convert("RGBA")
    cells = []
    for row in range(5):
        for column in range(4):
            box = (round(column * source.width / 4), round(row * source.height / 5),
                   round((column + 1) * source.width / 4), round((row + 1) * source.height / 5))
            cells.append(isolate(source.crop(box), floor))
    scale = min(197 / max(cell.height for cell in cells), 188 / max(cell.width for cell in cells))
    atlases = [Image.new("RGBA", (SIZE * 4, SIZE * 5)) for _ in range(2)]
    poses = set()
    for index, cell in enumerate(cells):
        width, height = round(cell.width * scale), round(cell.height * scale)
        pet = cell.resize((width, height), Image.Resampling.LANCZOS)
        # Put the torso over the root, with room for the fox/cloud silhouette on the left.
        left = ORIGIN[0] - round(width * neck_x)
        top = ORIGIN[1] - height
        frame = Image.new("RGBA", (SIZE, SIZE))
        frame.alpha_composite(pet, (left, top))
        bounds = frame.getbbox()
        assert bounds and bounds[0] >= 8 and bounds[1] >= 8 and bounds[2] <= 248
        assert bounds[3] == ORIGIN[1], (skin, index, bounds)
        assert frame.tobytes() not in poses, (skin, index, "duplicate pose")
        poses.add(frame.tobytes())
        location = (index % 4 * SIZE, index // 4 * SIZE)
        atlases[0].paste(frame, location)
        band = scarf(0.44 if skin != "cloud" else 0.49, (index % 4 - 1) * 2)
        y = top + round(height * neck_rows[index // 4])
        frame.alpha_composite(band, (ORIGIN[0] - round(band.width * 0.62), y - 5))
        atlases[1].paste(frame, location)
    for atlas, variant in zip(atlases, ("plain", "scarf")):
        destination = ROOT / "runtime" / "characters" / f"{skin}_{variant}_poses.png"
        if check:
            with Image.open(destination) as saved:
                assert saved.size == atlas.size and saved.mode == atlas.mode
                assert saved.tobytes() == atlas.tobytes(), destination
        else:
            atlas.save(destination, optimize=True)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify existing atlases without rewriting them.")
    args = parser.parse_args()
    for name, options in SPECIES.items():
        build(name, options, args.check)
