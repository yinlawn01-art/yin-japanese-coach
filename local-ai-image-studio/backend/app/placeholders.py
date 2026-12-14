"""Dry-run images. Labeled placeholders for UI work, never passed off as model output."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFont


def render_placeholder(
    path: Path,
    *,
    width: int,
    height: int,
    lines: list[str],
    source: Path | None = None,
    scale: int = 1,
) -> None:
    canvas = Image.new("RGB", (width, height), (28, 26, 23))
    if source is not None and source.is_file():
        try:
            photo = Image.open(source).convert("RGB")
            if scale > 1:
                photo = photo.resize((photo.width * scale, photo.height * scale), Image.Resampling.LANCZOS)
            photo.thumbnail((width, height))
            canvas.paste(photo, ((width - photo.width) // 2, (height - photo.height) // 2))
            veil = Image.new("RGB", canvas.size, (18, 16, 14))
            canvas = Image.blend(canvas, veil, 0.55)
            canvas = ImageEnhance.Color(canvas).enhance(0.7)
        except OSError:
            pass
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, width, max(72, height // 10)), fill=(232, 160, 74))
    banner = _text_image("DRY RUN - not a model image", ink=(28, 26, 23), paper=(232, 160, 74))
    banner.thumbnail((width - 48, max(48, height // 12)))
    canvas.paste(banner, (24, 16))
    y = banner.height + 36
    for line in lines:
        if not line:
            continue
        row = _text_image(line[:180], ink=(243, 239, 230), paper=(28, 26, 23))
        row.thumbnail((width - 48, 42))
        if y + row.height > height - 16:
            break
        canvas.paste(row, (24, y))
        y += row.height + 8
    path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(path, "PNG")


def _text_image(text: str, ink: tuple[int, int, int], paper: tuple[int, int, int]) -> Image.Image:
    font = ImageFont.load_default()
    probe = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    left, top, right, bottom = probe.textbbox((0, 0), text, font=font)
    image = Image.new("RGB", (max(1, right - left + 8), max(1, bottom - top + 8)), paper)
    ImageDraw.Draw(image).text((4, 4), text, fill=ink, font=font)
    return image.resize((image.width * 3, image.height * 3), Image.Resampling.NEAREST)
