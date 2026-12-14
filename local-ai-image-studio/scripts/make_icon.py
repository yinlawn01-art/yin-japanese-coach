"""Draw the app icon. Run once when the mark changes; the PNG and ICO are committed."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build"


def draw(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), (18, 16, 14, 255))
    draw = ImageDraw.Draw(image)
    pad = int(size * 0.16)
    draw.rounded_rectangle((pad, pad, size - pad, size - pad), radius=int(size * 0.08), fill=(28, 26, 23, 255))
    cx = size // 2
    cy = int(size * 0.46)
    radius = int(size * 0.16)
    draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(228, 160, 74, 255))
    bar_top = int(size * 0.7)
    draw.rectangle((pad + int(size * 0.08), bar_top, size - pad - int(size * 0.08), bar_top + int(size * 0.06)), fill=(244, 239, 230, 255))
    return image


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    image = draw(256)
    image.save(OUT / "icon.png")
    image.save(
        OUT / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )


if __name__ == "__main__":
    main()
