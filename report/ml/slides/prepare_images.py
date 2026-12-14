"""Chuẩn bị ảnh nền cho slide: ảnh bàn ăn và logo PTIT. Chạy từ gốc repo.

Ảnh điện thoại (kho, calo, mam, nhanh, troly) chụp từ app đang chạy ngày 14/12/2026, khung 390x844, bản web mới nhất.
"""

from pathlib import Path

from PIL import Image

OUT = Path("report/ml/slides/img")
OUT.mkdir(parents=True, exist_ok=True)
im = Image.open("landing/img/vietnamese-table.jpg").convert("RGB")
w, h = im.size
cw = int(h * 5.0 / 7.5)  # khung 5.0 x 7.5 inch ở nửa phải của bìa
x = int(w * 0.36)
im.crop((x, 0, x + cw, h)).save(OUT / "table.jpg", quality=90)
Image.open("docs/reports/pttkht/latex/assets/logo-ptit.png").save(OUT / "ptit.png")
