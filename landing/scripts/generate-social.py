"""Generate the 1200×630 social card from local Spendra assets.

Requires Pillow. Run from any directory with python scripts/generate-social.py.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ASSETS = Path(__file__).resolve().parents[1] / "assets"


def font(size, bold=False):
    names = (
        ["C:/Windows/Fonts/segoeuib.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
         "/System/Library/Fonts/Supplemental/Arial Bold.ttf"]
        if bold else
        ["C:/Windows/Fonts/segoeui.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
         "/System/Library/Fonts/Supplemental/Arial.ttf"]
    )
    for name in names:
        if Path(name).exists():
            return ImageFont.truetype(name, size)
    return ImageFont.load_default(size=size)


def phone(filename, width, angle=0):
    screen = Image.open(ASSETS / filename).convert("RGB")
    inner_width = width - 16
    height = round(inner_width * screen.height / screen.width) + 16
    frame = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(frame)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=30, fill="#14232a")
    screen = screen.resize((inner_width, height - 16), Image.Resampling.LANCZOS)
    mask = Image.new("L", screen.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, screen.width - 1, screen.height - 1), radius=23, fill=255)
    frame.paste(screen, (8, 8), mask)
    return frame.rotate(angle, Image.Resampling.BICUBIC, expand=True) if angle else frame


def place_phone(canvas, frame, position):
    shadow = Image.new("RGBA", canvas.size)
    alpha = frame.getchannel("A").point(lambda value: round(value * 0.28))
    shadow.paste((15, 37, 32, 255), (position[0] + 5, position[1] + 14), alpha)
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)))
    canvas.alpha_composite(frame, position)


def main():
    canvas = Image.new("RGBA", (1200, 630), "#f8f7f3")
    draw = ImageDraw.Draw(canvas)
    for x in range(680, 1200):
        t = (x - 680) / 520
        color = tuple(round(a + (b - a) * t) for a, b in zip((248, 247, 243), (209, 229, 214)))
        draw.line((x, 0, x, 630), fill=color)
    draw.ellipse((762, -140, 1370, 468), outline="#c0d9c8", width=2)
    draw.ellipse((812, -90, 1320, 418), outline="#c0d9c8", width=2)
    logo = Image.open(ASSETS / "logo-96.png").convert("RGBA").resize((68, 68), Image.Resampling.LANCZOS)
    canvas.alpha_composite(logo, (68, 65))
    draw = ImageDraw.Draw(canvas)
    draw.text((146, 72), "spendra.", font=font(43, True), fill="#13232e")
    draw.text((68, 181), "Expense tracker", font=font(65, True), fill="#13232e")
    draw.text((68, 258), "& budget planner", font=font(62, True), fill="#00855e")
    draw.text((72, 365), "Track spending and plan your month.", font=font(27), fill="#45565b")
    draw.rounded_rectangle((70, 480, 257, 531), radius=25, fill="#dcebe1")
    draw.text((91, 489), "ANDROID 10+", font=font(21, True), fill="#006b4d")
    place_phone(canvas, phone("budgets-2026-786.webp", 190, -7), (996, 137))
    place_phone(canvas, phone("expenses-2026-786.webp", 250), (770, 63))
    canvas.convert("RGB").save(ASSETS / "social.png", optimize=True)


if __name__ == "__main__":
    main()
