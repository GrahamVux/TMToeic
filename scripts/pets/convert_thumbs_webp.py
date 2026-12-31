import argparse
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_THUMBS_DIR = REPO_ROOT / "apps" / "web" / "public" / "pets" / "thumbs"
DEFAULT_MANIFEST = REPO_ROOT / "apps" / "web" / "public" / "pets" / "models" / "manifest.json"
DEFAULT_PNG_DIR = Path(tempfile.gettempdir()) / "tmtoeic-pet-build-pngs"


def parse_args():
    parser = argparse.ArgumentParser(description="Convert rendered pet PNGs to 256x256 transparent WebP thumbnails.")
    parser.add_argument("--png-dir", type=Path, default=DEFAULT_PNG_DIR)
    parser.add_argument("--thumbs-dir", type=Path, default=DEFAULT_THUMBS_DIR)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--contact-sheet", type=Path, default=None)
    parser.add_argument("--size", type=int, default=256)
    parser.add_argument("--quality", type=int, default=82)
    return parser.parse_args()


def load_font(size: int):
    for p in (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def build_contact_sheet(webp_files: list[Path], out_path: Path):
    # Pick 12 evenly spaced thumbnails spanning multiple species and stages 1-3.
    step = max(1, len(webp_files) // 12)
    picked = webp_files[::step][:12]
    cols, rows = 4, 3
    cell_w, cell_h = 220, 220
    pad = 16
    w = cols * cell_w + (cols + 1) * pad
    h = rows * cell_h + (rows + 1) * pad
    canvas = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(canvas)
    font = load_font(12)

    for idx, wp in enumerate(picked):
        r, c = divmod(idx, cols)
        x = pad + c * (cell_w + pad)
        y = pad + r * (cell_h + pad)
        draw.rounded_rectangle((x, y, x + cell_w, y + cell_h), radius=14, fill=(24, 34, 54), outline=(51, 65, 85))
        im = Image.open(wp).convert("RGBA")
        im.thumbnail((170, 170), Image.Resampling.LANCZOS)
        canvas.paste(im, (x + (cell_w - im.width) // 2, y + 12), im)
        kb = wp.stat().st_size / 1024.0
        label = f"{wp.stem} ({kb:.1f} KB)"
        bbox = draw.textbbox((0, 0), label, font=font)
        tw = bbox[2] - bbox[0]
        draw.text((x + (cell_w - tw) // 2, y + cell_h - 28), label, font=font, fill=(226, 232, 240))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, "PNG", optimize=True)
    print(f"[OK] Contact sheet saved to {out_path}")


def main():
    args = parse_args()
    png_dir = args.png_dir.resolve()
    thumbs_dir = args.thumbs_dir.resolve()
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    manifest_data = json.loads(args.manifest.read_text(encoding="utf-8"))
    expected_stems = sorted(Path(m).stem for m in manifest_data.get("models", []))
    if not expected_stems:
        print("[ERROR] Empty manifest.json", file=sys.stderr)
        sys.exit(1)

    total_bytes = 0
    written: list[Path] = []
    missing = []

    for stem in expected_stems:
        src_png = png_dir / f"{stem}.png"
        if not src_png.exists():
            missing.append(stem)
            continue
        dst_webp = thumbs_dir / f"{stem}.webp"
        im = Image.open(src_png).convert("RGBA")
        im.thumbnail((args.size, args.size), Image.Resampling.LANCZOS)
        im.save(dst_webp, "WEBP", quality=args.quality, method=6)
        size = dst_webp.stat().st_size
        total_bytes += size
        written.append(dst_webp)

    if missing:
        print(f"[ERROR] Missing {len(missing)} rendered PNGs: {missing[:10]}", file=sys.stderr)
        sys.exit(1)

    print(
        f"[OK] Generated {len(written)} WebP thumbnails in {thumbs_dir} | "
        f"total={total_bytes/1024:.1f} KB ({total_bytes/1024/1024:.2f} MB) | "
        f"avg={total_bytes/len(written)/1024:.1f} KB"
    )

    contact_out = args.contact_sheet or (png_dir / "thumbs_contact_sheet.png")
    build_contact_sheet(written, contact_out)


if __name__ == "__main__":
    main()
