import argparse
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT_DIR = REPO_ROOT / "apps" / "web" / "public" / "pets" / "items"
DEFAULT_PNG_DIR = Path(tempfile.gettempdir()) / "tmtoeic-pet-items-png"

ITEM_IDS = [
    "food-common",
    "food-rare",
    "food-epic",
    "food-legendary",
    "egg-common",
    "egg-rare",
    "egg-epic",
    "egg-legendary",
    "evo-stone",
]


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--png-dir", type=Path, default=DEFAULT_PNG_DIR)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--contact-sheet", type=Path, default=None)
    parser.add_argument("--size", type=int, default=128)
    parser.add_argument("--quality", type=int, default=85)
    return parser.parse_args()


def load_font(size: int):
    for p in (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def main():
    args = parse_args()
    png_dir = args.png_dir.resolve()
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    total = 0
    written = []
    for item_id in ITEM_IDS:
        src = png_dir / f"{item_id}.png"
        dst = out_dir / f"{item_id}.webp"
        im = Image.open(src).convert("RGBA")
        im.thumbnail((args.size, args.size), Image.Resampling.LANCZOS)
        im.save(dst, "WEBP", quality=args.quality, method=6)
        total += dst.stat().st_size
        written.append(dst)

    print(f"[OK] Saved {len(written)} item icons in {out_dir} | total={total/1024:.1f} KB")

    sheet_path = args.contact_sheet or (png_dir / "items_contact_sheet.png")
    cols, rows = 3, 3
    cell, pad = 210, 16
    w = cols * cell + (cols + 1) * pad
    h = rows * cell + (rows + 1) * pad
    canvas = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(canvas)
    font = load_font(14)

    for idx, wp in enumerate(written):
        r, c = divmod(idx, cols)
        x = pad + c * (cell + pad)
        y = pad + r * (cell + pad)
        draw.rounded_rectangle((x, y, x + cell, y + cell), radius=16, fill=(24, 34, 54), outline=(51, 65, 85))
        im = Image.open(wp).convert("RGBA")
        im.thumbnail((148, 148), Image.Resampling.LANCZOS)
        canvas.paste(im, (x + (cell - im.width) // 2, y + 16), im)
        label = f"{wp.stem} ({wp.stat().st_size/1024:.1f} KB)"
        bbox = draw.textbbox((0, 0), label, font=font)
        draw.text((x + (cell - (bbox[2] - bbox[0])) // 2, y + cell - 30), label, font=font, fill=(226, 232, 240))

    canvas.save(sheet_path, "PNG", optimize=True)
    print(f"[OK] Contact sheet saved to {sheet_path}")


if __name__ == "__main__":
    main()
