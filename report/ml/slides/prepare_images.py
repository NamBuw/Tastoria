"""Chuẩn bị ảnh cho slide: ảnh chụp app, ảnh bàn ăn và logo PTIT. Chạy từ gốc repo."""

from pathlib import Path

from PIL import Image

OUT = Path("report/ml/slides/img")
OUT.mkdir(parents=True, exist_ok=True)
for src, dst in (("12-kho", "kho"), ("12b-nau-nhanh", "nhanh"), ("14-mam-com-hom-nay", "mam")):
    im = Image.open(f"app/docs/screenshots/{src}-light.png").convert("RGB")
    im.resize((585, 1266), Image.Resampling.LANCZOS).save(OUT / f"{dst}.png")
im = Image.open("landing/img/vietnamese-table.jpg").convert("RGB")
w, h = im.size
cw = int(h * 5.0 / 7.5)  # khung 5.0 x 7.5 inch ở nửa phải của bìa
x = int(w * 0.36)
im.crop((x, 0, x + cw, h)).save(OUT / "table.jpg", quality=90)
Image.open("docs/reports/pttkht/latex/assets/logo-ptit.png").save(OUT / "ptit.png")
