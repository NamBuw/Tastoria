#!/usr/bin/env python3
"""Harvest unique real photographs for Tastoria YAML recipes into dist/recipes/.

Strict rules:
- Real photographs ONLY (zero AI-generated images).
- Never bypass CAPTCHAs, anti-bot challenges, or access controls.
- Polite per-host rate limiting and standard HTTPS with SSL verification enabled.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import html as html_lib
import io
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
import time
import unicodedata
from typing import Any
from urllib.parse import parse_qsl, quote, unquote, urlencode, urljoin, urlparse, urlunparse

from bs4 import BeautifulSoup
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat
import requests
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
RECIPES_ROOT = REPO_ROOT / "data" / "kb" / "recipes"
OUT_DIR = REPO_ROOT / "dist" / "recipes"
MANIFEST_PATH = OUT_DIR / "manifest.json"
SOURCES_PATH = OUT_DIR / "sources.json"
FONT_PATH = REPO_ROOT / "app" / "assets" / "fonts" / "BeVietnamPro_600SemiBold.ttf"

TARGET_SIZE = 640
MIN_WIDTH = 320
MIN_HEIGHT = 240
MIN_ASPECT = 0.50
MAX_ASPECT = 2.10
MIN_STDDEV = 18.0
DHASH_MAX_DIST = 6
MAX_IMAGE_BYTES = 15 * 1024 * 1024
HTTP_TIMEOUT = 15
SLOT_ORDER = {"man": 0, "rau": 1, "canh": 2}

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.6,en;q=0.5",
}
IMAGE_HEADERS = {
    "User-Agent": BROWSER_HEADERS["User-Agent"],
    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.5",
}
WIKIMEDIA_HEADERS = {
    "User-Agent": "TastoriaRecipePhotoSync/1.0 (Vietnamese home-meal app; Python requests)",
    "Accept": "application/json",
    "Accept-Language": "vi,en;q=0.8",
}

ALLOWED_SOURCE_DOMAINS: dict[str, str] = {
    "www.dienmayxanh.com": "yaml_dienmayxanh",
    "vnexpress.net": "yaml_vnexpress",
    "cookbeo.com": "yaml_cookbeo",
    "www.bachhoaxanh.com": "yaml_bachhoaxanh",
    "fptshop.com.vn": "yaml_fptshop",
    "mytour.vn": "yaml_mytour",
    "dienmaycholon.com": "yaml_dienmaycholon",
    "hoanghamobile.com": "yaml_hoanghamobile",
    "kingfoodmart.com": "yaml_kingfoodmart",
    "ngoisao.vnexpress.net": "yaml_ngoisao",
}

SKIP_SOURCE_DOMAINS = {
    "viendinhduong.vn",
    "fao.org",
    "www.fao.org",
    "usda.gov",
    "www.usda.gov",
    "vinmec.com",
    "www.vinmec.com",
    "nhathuocankhang.com",
    "www.nhathuocankhang.com",
    "cooky.vn",
    "www.cooky.vn",
}

BLOCKED_IMAGE_SUBSTRINGS = (
    "pinterest",
    "pinimg",
    "fbsbx",
    "facebook.com",
    "fbcdn.net",
    "shopee",
    "lazada",
    "tiki.vn",
    "tikicdn",
    "shutterstock",
    "istockphoto",
    "istock",
    "alamy",
    "gettyimages",
    "getty",
    "dreamstime",
    "123rf",
    "vecteezy",
    "freepik",
    "ytimg",
    "tiktok",
    "pngtree",
)

BAD_IMAGE_PATH_SUBSTRINGS = (
    "/logo",
    "logo-",
    "logo.",
    "avatar",
    "placeholder",
    "no-image",
    "noimage",
    "default-image",
    "favicon",
    "/icons/",
    "/icon-",
    "banner-",
    "share-default",
    "watermark",
)

ROUNDUP_RE = re.compile(
    r"(?i)\b([4-9]|\d{2,})\s*(cách|gợi ý|món|công thức)|tổng hợp|top\s*\d+|thực đơn|mâm cơm|ngày đầu năm"
)

MULTI_DISH_RE = re.compile(
    r"(?i)\b(cơm nhà gồm|mâm cơm|bữa cơm|thực đơn|set cơm|mẹt cơm|khay cơm|hộp cơm gồm|combo)\b"
)

NON_RECIPE_TITLE_RE = re.compile(
    r"(?i)\b(mẹo chọn|cách chọn|cách bảo quản|cách sơ chế|phân biệt|tác dụng của|lợi ích của|giá bao nhiêu)\b"
)

NON_FOOD_FALLBACK_RE = re.compile(
    r"(?i)\b(chùa|pagoda|temple|shrine|monastery|toàn cảnh|phong cảnh|toan canh|phong canh|"
    r"landscape|street|building|bridge|portrait|logo|icon|map|bản đồ|flag|stamp|diagram|"
    r"herbarium|church|mosque|museum|statue|monument|tower|waterfall|mountain|river|beach)\b"
)

CHALLENGE_RE = re.compile(
    r"(?i)(cf-browser-verification|challenges\.cloudflare\.com|captcha|verify you are human|g-recaptcha|hcaptcha)"
)

CPCDN_IMG_RE = re.compile(
    r"https://img-global\.cpcdn\.com/recipes/([A-Za-z0-9_-]+)/[^\s\"'<>]+"
)

STOP_TOKENS = {
    "cách", "nấu", "làm", "chế", "biến", "món", "hướng", "dẫn", "công", "thức",
    "đơn", "giản", "tại", "nhà", "cực", "siêu", "tuyệt", "vời", "ngon",
    "chuẩn", "dẫn", "dễ", "nhanh", "gọn", "cho", "gia", "đình",
    "của", "và", "với", "từ", "ăn", "kèm", "bắt", "đậm", "đà", "mát",
    "thanh", "mềm", "truyền", "thống", "mới", "nhất", "hình", "ảnh", "bé",
    "bữa", "ngày", "mùa", "mọi", "người", "cả", "kỳ", "rất", "lại",
    "theo", "kiểu", "này", "nhé", "nè", "nha", "đỉnh", "bất", "bại",
    "quyết", "mẹo", "trong", "khi", "để", "hay", "hoặc", "tới", "cùng",
    "vừa", "không", "bị", "ra", "vào", "bằng", "như", "rồi", "được",
    "hơn", "thêm", "chút", "ít", "nhiều", "một", "hai", "nồi", "đĩa",
    "chén", "miền", "nếu", "phần", "cũng", "giúp", "thử", "lần",
    "dụng", "liệu",
}

COOKING_VERBS = {
    "canh", "xào", "kho", "rán", "chiên", "luộc", "hấp", "nướng", "om", "hầm",
    "rim", "rang", "nộm", "gỏi", "trộn", "cuộn", "nhồi", "sốt", "chưng", "tần",
    "nấu", "cháy", "lắc", "tẩm", "áp", "chảo", "xốt", "bóp", "chần", "muối",
}

# Canonical phrase replacements for token comparison (lowercase NFC).
CANONICAL_PHRASES: list[tuple[str, str]] = [
    ("rau ngót rừng", "rau sắng"),
    ("đậu cô ve", "đậu que"),
    ("đậu cove", "đậu que"),
    ("đọt bí", "rau bí"),
    ("ngọn bí", "rau bí"),
    ("bông cải xanh", "súp lơ xanh"),
    ("bông cải trắng", "súp lơ trắng"),
    ("bông cải", "súp lơ"),
    ("bí đao", "bí xanh"),
    ("khổ qua", "mướp đắng"),
    ("đậu phộng", "lạc"),
    ("đậu hũ", "đậu phụ"),
    ("đậu hủ", "đậu phụ"),
    ("tàu hũ", "đậu phụ"),
    ("tàu hủ", "đậu phụ"),
    ("chả giò", "nem rán"),
    ("dưa leo", "dưa chuột"),
    ("mùng tơi", "mồng tơi"),
    ("cá quả", "cá lóc"),
    ("cải chíp", "cải thìa"),
    ("hành khô", "hành tím"),
    ("ba rọi", "ba chỉ"),
    ("lợn", "heo"),
    ("nghêu", "ngao"),
    ("bằm", "băm"),
    ("cuốn", "cuộn"),
    ("mỳ", "mì"),
    ("xốt", "sốt"),
    ("rán", "chiên"),
    ("xả", "sả"),
]

# Bidirectional culinary swaps for Cookpad query ladder step 3.
SYNONYM_SWAPS: list[tuple[str, str]] = [
    ("đậu phụ", "đậu hũ"),
    ("bí xanh", "bí đao"),
    ("mướp đắng", "khổ qua"),
    ("đậu phộng", "lạc"),
    ("lợn", "heo"),
    ("súp lơ", "bông cải"),
    ("rau bí", "đọt bí"),
    ("ngao", "nghêu"),
    ("rau sắng", "rau ngót rừng"),
    ("đậu que", "đậu cô ve"),
    ("chả giò", "nem rán"),
    ("dưa chuột", "dưa leo"),
    ("mồng tơi", "mùng tơi"),
    ("cá lóc", "cá quả"),
    ("ba chỉ", "ba rọi"),
    ("cải thìa", "cải chíp"),
    ("băm", "bằm"),
    ("cuộn", "cuốn"),
]

# Safe plant / vegan-imitation phrases masked before meat-token rejection.
SAFE_VEG_PHRASES: list[str] = [
    "nấm đùi gà",
    "nấm gà",
    "đậu gà",
    "nấm mỡ",
    "nấm bào ngư",
    "nấm hải sản",
    "nấm hương",
    "nước mắm chay",
    "hạt nêm chay",
    "bột nêm chay",
    "dầu hào chay",
    "mắm nêm chay",
    "mắm tôm chay",
    "mắm ruốc chay",
    "sườn non chay",
    "sườn chay",
    "thịt băm chay",
    "thịt bằm chay",
    "thịt chay",
    "tôm chay",
    "cá thu chay",
    "cá kho chay",
    "cá chay",
    "bò lát chay",
    "bò chay",
    "gà xé chay",
    "gà chay",
    "heo quay chay",
    "heo chay",
    "lợn chay",
    "giò lụa chay",
    "giò chay",
    "chả lụa chay",
    "chả cá chay",
    "chả chay",
    "mực chay",
    "cua chay",
    "vịt chay",
    "hến chay",
    "ốc chay",
    "lươn chay",
    "xúc xích chay",
    "lạp xưởng chay",
    "ruốc nấm",
    "pate chay",
    "dăm bông chay",
    "dầu hào",
    "đầu cá",  # handled as meat, do NOT put here
]
SAFE_VEG_PHRASES = [p for p in SAFE_VEG_PHRASES if p != "đầu cá"]

CHAY_FORBIDDEN_SINGLE = {
    "thịt", "tôm", "cá", "gà", "bò", "heo", "lợn", "sườn", "xương", "mực",
    "cua", "vịt", "ngao", "nghêu", "hến", "trứng", "ốc", "ếch", "lươn", "hàu",
    "sò", "ghẹ", "cật", "gan", "lòng", "mề", "tim", "phổi", "ruốc", "chả",
    "giò", "bê", "dê", "cừu", "ngan", "ngỗng", "chim", "cút", "bề",
}
CHAY_FORBIDDEN_PHRASES = (
    "ba chỉ", "ba rọi", "xúc xích", "lạp xưởng", "hải sản", "mắm tôm",
    "mắm ruốc", "dạ dày", "bạch tuộc", "chả cá", "chả lụa", "giò lụa",
    "tôm khô", "tép khô", "mực khô", "cá khô", "thập cẩm",
)

RAU_FORBIDDEN_SINGLE = {
    "thịt", "tôm", "cá", "gà", "bò", "heo", "lợn", "sườn", "xương", "mực",
    "cua", "vịt", "ngao", "nghêu", "hến", "trứng", "ốc", "ếch", "lươn", "hàu",
    "sò", "ghẹ", "cật", "mề", "lòng", "ngan", "cút",
}
RAU_FORBIDDEN_PHRASES = (
    "ba chỉ", "ba rọi", "xúc xích", "lạp xưởng", "hải sản", "bạch tuộc",
    "chả cá", "chả lụa", "giò lụa", "dạ dày", "tôm khô",
)

MODIFIER_STRIP_RE = re.compile(
    r"(?i)\s+(chấm|kiểu|ăn kèm|cho bé|đơn giản|thơm ngon|dễ làm|tại nhà|"
    r"siêu ngon|nhanh gọn|bắt cơm|thanh mát|đậm đà|chuẩn vị|giòn ngon|béo ngậy)\b.*$"
)
PAREN_RE = re.compile(r"\([^)]*\)")
TOKEN_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def norm_nfc(text: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or "").strip().lower())


def strip_accents(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def apply_canonical_phrases(text: str) -> str:
    out = norm_nfc(text)
    for src, dst in CANONICAL_PHRASES:
        out = re.sub(rf"(?<!\w){re.escape(src)}(?!\w)", dst, out)
    # Swap sesame "vừng" -> "mè" only when not preceded by "cá " (to preserve fish "cá mè").
    out = re.sub(r"(?<!\bcá )(?<!\w)vừng(?!\w)", "mè", out)
    return re.sub(r"\s+", " ", out).strip()


def tokenize(text: str, *, canonical: bool = True) -> list[str]:
    base = apply_canonical_phrases(text) if canonical else norm_nfc(text)
    return [t for t in TOKEN_RE.findall(base) if len(t) >= 2 or t in {"cá", "gà", "bò", "sả", "ớt", "me", "mè", "bê", "dê", "ốc", "sò", "vị"}]


def core_tokens(text: str) -> list[str]:
    toks = tokenize(text, canonical=True)
    filtered = [t for t in toks if t not in STOP_TOKENS]
    return filtered if filtered else toks


def content_tokens(tokens: list[str]) -> set[str]:
    non_generic = {t for t in tokens if t not in COOKING_VERBS and t not in {"rau", "củ", "quả", "nấu", "chay"}}
    if non_generic:
        return non_generic
    return {t for t in tokens if t != "canh"}


def mask_safe_veg_phrases(text: str) -> str:
    out = norm_nfc(text)
    for phrase in sorted(SAFE_VEG_PHRASES, key=len, reverse=True):
        out = re.sub(rf"(?<!\w){re.escape(phrase)}(?!\w)", " ", out)
    return re.sub(r"\s+", " ", out).strip()


def has_forbidden_term(text: str, single_set: set[str], phrase_tuple: tuple[str, ...]) -> bool:
    masked = mask_safe_veg_phrases(text)
    for phrase in phrase_tuple:
        if re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", masked):
            return True
    toks = set(TOKEN_RE.findall(masked))
    return bool(toks & single_set)


def is_chay_recipe(recipe: dict[str, Any]) -> bool:
    name_toks = set(tokenize(recipe["name_vi"], canonical=False))
    tags = {str(t).strip().lower() for t in (recipe.get("tags") or [])}
    return "chay" in name_toks or "chay" in tags


def recipe_allowed_forbidden(recipe: dict[str, Any], base_single: set[str], base_phrases: tuple[str, ...]) -> tuple[set[str], tuple[str, ...]]:
    masked_name = mask_safe_veg_phrases(recipe["name_vi"])
    name_toks = set(TOKEN_RE.findall(masked_name))
    # Also check canonical synonym match (e.g. heo/lợn, nghêu/ngao)
    canon_toks = set(TOKEN_RE.findall(apply_canonical_phrases(masked_name)))
    allowed_single = base_single - name_toks - canon_toks
    if "lợn" in name_toks or "heo" in name_toks:
        allowed_single -= {"lợn", "heo"}
    if "ngao" in name_toks or "nghêu" in name_toks:
        allowed_single -= {"ngao", "nghêu"}
    allowed_phrases = tuple(p for p in base_phrases if not re.search(rf"(?<!\w){re.escape(p)}(?!\w)", masked_name))
    # Special case: "tôm khô" allowed if recipe says "tôm"
    if "tôm" in name_toks:
        allowed_phrases = tuple(p for p in allowed_phrases if p != "tôm khô")
    if "ba chỉ" in masked_name or "ba rọi" in masked_name:
        allowed_phrases = tuple(p for p in allowed_phrases if p not in {"ba chỉ", "ba rọi"})
    return allowed_single, allowed_phrases


def canonical_url_key(url: str) -> str:
    if not url:
        return ""
    m = CPCDN_IMG_RE.search(url)
    if m:
        return f"cookpad:{m.group(1)}"
    parsed = urlparse(url.strip())
    scheme = parsed.scheme.lower() or "https"
    netloc = parsed.netloc.lower()
    path = parsed.path
    # Keep query only if path looks like a generic script endpoint
    if any(tok in path.lower() for tok in ("/image", "/photo", "/get", "/thumb")) and parsed.query:
        keep = [(k, v) for k, v in parse_qsl(parsed.query) if not k.lower().startswith(("utm_", "fbclid", "gclid"))]
        return urlunparse((scheme, netloc, path, "", urlencode(sorted(keep)), ""))
    return urlunparse((scheme, netloc, path, "", "", ""))


def extract_cpcdn_hash(url: str) -> str | None:
    m = CPCDN_IMG_RE.search(url or "")
    return m.group(1) if m else None


def compute_dhash(img: Image.Image) -> str:
    small = img.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    px = list(small.get_flattened_data()) if hasattr(small, "get_flattened_data") else list(small.getdata())
    bits = 0
    for row in range(8):
        base = row * 9
        for col in range(8):
            bits = (bits << 1) | (1 if px[base + col] > px[base + col + 1] else 0)
    return f"{bits:016x}"


def dhash_distance(h1: str, h2: str) -> int:
    try:
        return (int(h1, 16) ^ int(h2, 16)).bit_count()
    except (ValueError, TypeError):
        return 64


def is_blocked_image_url(url: str) -> bool:
    if not url or not url.startswith(("http://", "https://")):
        return True
    lower = url.lower()
    parsed = urlparse(lower)
    netloc = parsed.netloc
    if any(b in netloc for b in BLOCKED_IMAGE_SUBSTRINGS):
        return True
    if any(b in lower for b in BAD_IMAGE_PATH_SUBSTRINGS):
        return True
    if parsed.path.endswith((".svg", ".gif", ".ico", ".pdf")):
        return True
    return False


def center_crop_square(img: Image.Image) -> Image.Image:
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return img.crop((left, top, left + side, top + side))


def decode_and_prepare_image(raw_bytes: bytes) -> tuple[Image.Image, str, str] | tuple[None, None, str]:
    """Decode raw bytes, run quality checks, center-crop to 640x640 RGB.

    Returns (prepared_img, dhash, sha256) on success or (None, None, reason) on failure.
    """
    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            img = ImageOps.exif_transpose(opened)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                bg = Image.new("RGBA", rgba.size, (250, 248, 244, 255))
                bg.alpha_composite(rgba)
                rgb = bg.convert("RGB")
            else:
                rgb = img.convert("RGB")
    except Exception as exc:
        return None, None, f"decode_error:{type(exc).__name__}"

    w, h = rgb.size
    if w < MIN_WIDTH or h < MIN_HEIGHT:
        return None, None, f"too_small:{w}x{h}"
    aspect = w / float(h)
    if aspect < MIN_ASPECT or aspect > MAX_ASPECT:
        return None, None, f"bad_aspect:{aspect:.2f}"
    stddev = ImageStat.Stat(rgb.convert("L")).stddev[0]
    if stddev < MIN_STDDEV:
        return None, None, f"flat_image:{stddev:.1f}"

    cropped = center_crop_square(rgb)
    resized = cropped.resize((TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS)
    sha256 = hashlib.sha256(f"{rgb.width}x{rgb.height}:".encode() + rgb.tobytes()).hexdigest()
    dhash = compute_dhash(resized)
    return resized, dhash, sha256


def save_webp_atomic(img: Image.Image, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{dest.stem}.", suffix=".webp.tmp", dir=str(dest.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as f:
            img.save(f, format="WEBP", quality=80, method=6)
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, dest)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise
    return dest.stat().st_size


def write_json_atomic(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.stem}.", suffix=".json.tmp", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def enforce_permissions() -> None:
    if not OUT_DIR.exists():
        return
    os.chmod(OUT_DIR, 0o755)
    for item in OUT_DIR.iterdir():
        if item.is_file() and item.suffix.lower() in {".webp", ".json"}:
            try:
                os.chmod(item, 0o644)
            except OSError:
                pass


class PoliteHttpClient:
    """Thread-safe HTTP client with per-host rate limiting, stats, and strict SSL."""

    def __init__(self, host_delay: float = 0.35) -> None:
        self.default_delay = max(0.20, host_delay)
        self._lock = threading.Lock()
        self._next_allowed: dict[str, float] = {}
        self._local = threading.local()
        self.stats: dict[str, Counter[str]] = defaultdict(Counter)
        self.blocked_hosts: set[str] = set()

    def _session(self) -> requests.Session:
        sess = getattr(self._local, "session", None)
        if sess is None:
            sess = requests.Session()
            self._local.session = sess
        return sess

    def _min_delay_for(self, host: str) -> float:
        if "wikimedia.org" in host:
            return max(0.85, self.default_delay)
        if "openverse.org" in host:
            return max(0.50, self.default_delay)
        return self.default_delay

    def _wait_turn(self, host: str) -> None:
        delay = self._min_delay_for(host)
        with self._lock:
            now = time.monotonic()
            allowed = self._next_allowed.get(host, now)
            scheduled = max(now, allowed)
            self._next_allowed[host] = scheduled + delay
            sleep_for = scheduled - now
        if sleep_for > 0:
            time.sleep(sleep_for)

    def _penalize_host(self, host: str, seconds: float) -> None:
        with self._lock:
            now = time.monotonic()
            self._next_allowed[host] = max(self._next_allowed.get(host, now), now + seconds)

    def _record(self, host: str, key: str) -> None:
        with self._lock:
            self.stats[host][key] += 1
            if key in {"403", "429", "captcha"} and self.stats[host][key] >= 5:
                self.blocked_hosts.add(host)

    def _is_circuit_open(self, host: str) -> bool:
        if "wikimedia.org" in host:
            with self._lock:
                return self.stats[host]["429"] >= 4
        return False

    def get(
        self,
        url: str,
        *,
        headers: dict[str, str] | None = None,
        params: dict[str, Any] | None = None,
        stream: bool = False,
        timeout: int = HTTP_TIMEOUT,
        allow_404: bool = False,
    ) -> requests.Response | None:
        parsed = urlparse(url)
        host = parsed.netloc.lower()
        if not host or parsed.scheme not in ("http", "https"):
            return None
        if host in SKIP_SOURCE_DOMAINS or self._is_circuit_open(host):
            self._record(host, "skipped_domain")
            return None

        sess = self._session()
        hdrs = headers or BROWSER_HEADERS

        for attempt in range(2):
            self._wait_turn(host)
            try:
                resp = sess.get(
                    url,
                    headers=hdrs,
                    params=params,
                    stream=stream,
                    timeout=timeout,
                    verify=True,
                    allow_redirects=True,
                )
            except requests.exceptions.SSLError:
                self._record(host, "ssl_error")
                return None
            except requests.exceptions.RequestException:
                self._record(host, "req_error")
                if attempt == 0:
                    continue
                return None

            code = resp.status_code
            self._record(host, str(code))

            if code in (429, 503) and attempt == 0:
                ra = resp.headers.get("Retry-After", "")
                wait = 4.0
                if ra.isdigit():
                    wait = min(8.0, max(1.0, float(ra)))
                resp.close()
                self._penalize_host(host, wait)
                time.sleep(wait)
                continue

            if code == 404 and allow_404:
                return resp

            if code != 200:
                if code in (403, 503):
                    try:
                        body_preview = resp.text[:2500] if not stream else ""
                    except Exception:
                        body_preview = ""
                    if body_preview and CHALLENGE_RE.search(body_preview):
                        self._record(host, "captcha")
                resp.close()
                return None

            if not stream:
                # Never attempt to bypass anti-bot interstitials returning 200.
                ct = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ct and len(resp.content) < 60000:
                    snippet = resp.text[:4000]
                    if CHALLENGE_RE.search(snippet):
                        self._record(host, "captcha")
                        resp.close()
                        return None
            return resp
        return None

    def download_image(self, url: str, *, referer: str | None = None) -> bytes | None:
        if is_blocked_image_url(url):
            return None
        hdrs = dict(IMAGE_HEADERS)
        if "wikimedia.org" in urlparse(url).netloc.lower():
            hdrs["User-Agent"] = WIKIMEDIA_HEADERS["User-Agent"]
        if referer:
            hdrs["Referer"] = referer
        resp = self.get(url, headers=hdrs, stream=True, timeout=HTTP_TIMEOUT)
        if resp is None:
            return None
        try:
            ct = (resp.headers.get("Content-Type") or "").lower()
            if ct and ("text/html" in ct or "application/json" in ct or "image/svg" in ct):
                return None
            cl = resp.headers.get("Content-Length")
            if cl and cl.isdigit() and int(cl) > MAX_IMAGE_BYTES:
                return None
            chunks: list[bytes] = []
            total = 0
            for chunk in resp.iter_content(chunk_size=32768):
                if not chunk:
                    continue
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    return None
                chunks.append(chunk)
            data = b"".join(chunks)
            return data if len(data) >= 1024 else None
        except requests.exceptions.RequestException:
            return None
        finally:
            resp.close()


class DedupRegistry:
    """Thread-safe deduplication across canonical URLs, Cookpad hashes, SHA-256, and dHash."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.used_urls: set[str] = set()
        self.used_sha256: set[str] = set()
        self.used_dhashes: dict[str, str] = {}  # slug -> dhash
        self.blacklisted_urls: set[str] = set()
        self.blacklisted_sha256: set[str] = set()
        self.blacklisted_dhashes: set[str] = set()

    def register_existing(self, slug: str, entry: dict[str, Any]) -> None:
        with self._lock:
            url = entry.get("image_url") or ""
            ck = canonical_url_key(url)
            if ck:
                self.used_urls.add(ck)
            sha = entry.get("sha256") or ""
            if sha:
                self.used_sha256.add(sha)
            dh = entry.get("dhash") or ""
            if dh:
                self.used_dhashes[slug] = dh
            for rurl in entry.get("rejected_urls") or []:
                rk = canonical_url_key(rurl)
                if rk:
                    self.blacklisted_urls.add(rk)
            for rdh in entry.get("rejected_dhashes") or []:
                if rdh:
                    self.blacklisted_dhashes.add(rdh)

    def blacklist_slug_previous(self, slug: str, entry: dict[str, Any]) -> tuple[list[str], list[str]]:
        rejected_urls = list(entry.get("rejected_urls") or [])
        rejected_dhashes = list(entry.get("rejected_dhashes") or [])
        prev_url = entry.get("image_url") or ""
        prev_sha = entry.get("sha256") or ""
        prev_dh = entry.get("dhash") or ""
        if prev_url and prev_url not in rejected_urls:
            rejected_urls.append(prev_url)
        if prev_dh and prev_dh not in rejected_dhashes:
            rejected_dhashes.append(prev_dh)
        with self._lock:
            # Remove slug's old entry from active used sets and move to blacklist
            self.used_dhashes.pop(slug, None)
            ck = canonical_url_key(prev_url)
            if ck:
                self.used_urls.discard(ck)
                self.blacklisted_urls.add(ck)
            if prev_sha:
                self.used_sha256.discard(prev_sha)
                self.blacklisted_sha256.add(prev_sha)
            if prev_dh:
                self.blacklisted_dhashes.add(prev_dh)
            for rurl in rejected_urls:
                rk = canonical_url_key(rurl)
                if rk:
                    self.blacklisted_urls.add(rk)
            for rdh in rejected_dhashes:
                if rdh:
                    self.blacklisted_dhashes.add(rdh)
        return rejected_urls, rejected_dhashes

    def is_url_taken(self, url: str) -> bool:
        ck = canonical_url_key(url)
        if not ck:
            return True
        with self._lock:
            return ck in self.used_urls or ck in self.blacklisted_urls

    def try_reserve(self, slug: str, url: str, sha256: str, dhash: str) -> tuple[bool, str]:
        ck = canonical_url_key(url)
        with self._lock:
            if ck and (ck in self.used_urls or ck in self.blacklisted_urls):
                return False, "dup_url"
            if sha256 in self.used_sha256 or sha256 in self.blacklisted_sha256:
                return False, "dup_sha256"
            for bdh in self.blacklisted_dhashes:
                if dhash_distance(dhash, bdh) <= DHASH_MAX_DIST:
                    return False, "blacklisted_dhash"
            for other_slug, other_dh in self.used_dhashes.items():
                if other_slug == slug:
                    continue
                if dhash_distance(dhash, other_dh) <= DHASH_MAX_DIST:
                    return False, f"dup_dhash:{other_slug}"
            # Atomically reserve
            if ck:
                self.used_urls.add(ck)
            self.used_sha256.add(sha256)
            self.used_dhashes[slug] = dhash
            return True, "ok"

    def release_slug(self, slug: str, entry: dict[str, Any] | None) -> None:
        with self._lock:
            self.used_dhashes.pop(slug, None)
            if entry:
                ck = canonical_url_key(entry.get("image_url") or "")
                if ck:
                    self.used_urls.discard(ck)
                sha = entry.get("sha256") or ""
                if sha:
                    self.used_sha256.discard(sha)


def load_recipes() -> list[dict[str, Any]]:
    paths = sorted(RECIPES_ROOT.glob("*/*.yaml"))
    recipes: list[dict[str, Any]] = []
    for p in paths:
        slot_dir = p.parent.name
        if slot_dir not in SLOT_ORDER:
            continue
        with open(p, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f)
        if not data or not data.get("slug") or not data.get("name_vi"):
            continue
        data["_yaml_path"] = str(p)
        data["slot"] = data.get("slot") or slot_dir
        recipes.append(data)
    recipes.sort(key=lambda r: (SLOT_ORDER.get(r["slot"], 9), r["slug"]))
    return recipes


def is_valid_existing_webp(path: Path) -> tuple[bool, int]:
    if not path.exists():
        return False, 0
    try:
        sz = path.stat().st_size
        if sz < 1024:
            return False, 0
        with Image.open(path) as img:
            w, h = img.size
            if w < MIN_WIDTH or h < MIN_HEIGHT:
                return False, 0
        return True, sz
    except Exception:
        return False, 0


def compute_match_metrics(recipe_name: str, candidate_title: str) -> tuple[float, float, bool, int]:
    """Compute (recall, jaccard, exact_phrase_hit, content_hits) using NFC Vietnamese tokens."""
    r_core = core_tokens(recipe_name)
    c_core = core_tokens(candidate_title)
    r_set = set(r_core)
    c_set = set(c_core)
    if not r_set or not c_set:
        return 0.0, 0.0, False, 0
    inter = r_set & c_set
    recall = len(inter) / float(len(r_set))
    jaccard = len(inter) / float(len(r_set | c_set))

    r_content = content_tokens(r_core)
    c_hits = len(r_content & c_set)

    r_canon = apply_canonical_phrases(PAREN_RE.sub("", recipe_name))
    c_canon = apply_canonical_phrases(candidate_title)
    exact_hit = bool(r_canon and r_canon in c_canon)
    return recall, jaccard, exact_hit, c_hits


def passes_slot_and_diet_filters(recipe: dict[str, Any], candidate_title: str) -> tuple[bool, float]:
    """Apply hard diet/slot filters and return (allowed, score_adjustment)."""
    slot = recipe["slot"]
    c_norm = norm_nfc(candidate_title)
    bonus = 0.0

    if NON_RECIPE_TITLE_RE.search(c_norm):
        return False, -1.0

    chay = is_chay_recipe(recipe)
    if chay:
        forb_s, forb_p = recipe_allowed_forbidden(recipe, CHAY_FORBIDDEN_SINGLE, CHAY_FORBIDDEN_PHRASES)
        if has_forbidden_term(c_norm, forb_s, forb_p):
            return False, -1.0
        if re.search(r"(?<!\w)chay(?!\w)", c_norm):
            bonus += 0.18
    else:
        if re.search(r"(?<!\w)chay(?!\w)", c_norm):
            bonus -= 0.35

    if slot == "canh":
        if c_norm.startswith("canh ") or c_norm.startswith("món canh "):
            bonus += 0.25
        elif re.search(r"(?<!\w)canh(?!\w)", c_norm):
            bonus += 0.10
        else:
            if re.search(r"(?<!\w)(xào|chiên|rán|nướng|kho|luộc|gỏi|nộm)(?!\w)", c_norm):
                return False, -1.0
            if not re.search(r"(?<!\w)(súp|hầm|lẩu)(?!\w)", c_norm):
                bonus -= 0.35

    elif slot == "rau":
        forb_s, forb_p = recipe_allowed_forbidden(recipe, RAU_FORBIDDEN_SINGLE, RAU_FORBIDDEN_PHRASES)
        if has_forbidden_term(c_norm, forb_s, forb_p):
            return False, -1.0
        r_norm = norm_nfc(recipe["name_vi"])
        if c_norm.startswith("canh ") and not r_norm.startswith("canh "):
            return False, -1.0
        if re.search(r"(?<!\w)(chè|bánh ngọt|sinh tố|nước ép)(?!\w)", c_norm):
            return False, -1.0

    elif slot == "man":
        r_norm = norm_nfc(recipe["name_vi"])
        if c_norm.startswith("canh ") and "canh" not in r_norm:
            bonus -= 0.40
        if re.search(r"(?<!\w)(chè|sinh tố|nước ép|trà sữa|mứt|kẹo)(?!\w)", c_norm):
            return False, -1.0

    return True, bonus


def is_multi_dish_title(recipe_name: str, title: str) -> bool:
    t = norm_nfc(title)
    if MULTI_DISH_RE.search(t):
        return True
    has_plus = "+" in t
    comma_count = t.count(",")
    if t.count("+") >= 2 or comma_count >= 3:
        return True
    if has_plus or comma_count >= 2 or ("#eatclean" in t and comma_count >= 1):
        # Allow only if target dish is the primary first clause.
        primary = re.split(r"[+,]", t, maxsplit=1)[0].strip()
        primary = PAREN_RE.sub("", primary).strip()
        recall, _, _, c_hits = compute_match_metrics(recipe_name, primary)
        if recall < 0.65 or c_hits < 1:
            return True
    return False


def extract_json_ld_recipes(soup: BeautifulSoup) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []

    def walk(node: Any) -> None:
        if isinstance(node, list):
            for item in node:
                walk(item)
        elif isinstance(node, dict):
            typ = node.get("@type")
            is_recipe = False
            if isinstance(typ, str) and typ.lower() == "recipe":
                is_recipe = True
            elif isinstance(typ, list) and any(str(x).lower() == "recipe" for x in typ):
                is_recipe = True
            if is_recipe:
                results.append(node)
            if "@graph" in node:
                walk(node["@graph"])

    for script in soup.find_all("script", attrs={"type": re.compile(r"ld\+json", re.I)}):
        raw = script.string or script.get_text() or ""
        raw = raw.strip()
        if not raw:
            continue
        try:
            data = json.loads(raw)
        except Exception:
            continue
        walk(data)
    return results


def extract_recipe_images_from_ld(node: dict[str, Any], page_url: str) -> list[str]:
    raw_imgs = node.get("image")
    urls: list[str] = []

    def collect(item: Any) -> None:
        if isinstance(item, str) and item.strip():
            urls.append(urljoin(page_url, html_lib.unescape(item.strip())))
        elif isinstance(item, dict):
            u = item.get("url") or item.get("contentUrl")
            if isinstance(u, str) and u.strip():
                urls.append(urljoin(page_url, html_lib.unescape(u.strip())))
        elif isinstance(item, list):
            for sub in item:
                collect(sub)

    collect(raw_imgs)
    # Prioritize DMX clean square CookDishThumb / CookProductThumb photos
    def rank(u: str) -> tuple[int, int]:
        lu = u.lower()
        if "cookdishthumb" in lu or "cookproductthumb" in lu:
            return (0, 0)
        if re.search(r"620x620|600x600|680x680|800x800", lu):
            return (0, 1)
        if "cookproduct" in lu or "cookdish" in lu:
            return (1, 0)
        return (2, 0)

    seen: set[str] = set()
    ordered: list[str] = []
    for u in sorted(urls, key=rank):
        if u not in seen and not is_blocked_image_url(u):
            seen.add(u)
            ordered.append(u)
    return ordered


def extract_og_images(soup: BeautifulSoup, page_url: str) -> list[str]:
    out: list[str] = []
    for attr_name in ("property", "name"):
        for val in ("og:image", "og:image:secure_url", "twitter:image"):
            for tag in soup.find_all("meta", attrs={attr_name: re.compile(rf"^{re.escape(val)}$", re.I)}):
                content = tag.get("content") or ""
                content = html_lib.unescape(content.strip())
                if content:
                    full = urljoin(page_url, content)
                    if full not in out and not is_blocked_image_url(full):
                        out.append(full)
    return out


def try_commit_candidate(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    *,
    image_urls: list[str],
    source_kind: str,
    page_url: str,
    candidate_title: str,
    referer: str | None,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    slug = recipe["slug"]
    dest = OUT_DIR / f"{slug}.webp"
    for img_url in image_urls:
        if is_blocked_image_url(img_url):
            continue
        if dedup.is_url_taken(img_url):
            continue
        raw = http.download_image(img_url, referer=referer)
        if not raw:
            continue
        prepared, dhash, sha_or_reason = decode_and_prepare_image(raw)
        if prepared is None or dhash is None:
            continue
        ok, _ = dedup.try_reserve(slug, img_url, sha_or_reason, dhash)
        if not ok:
            continue
        try:
            nbytes = save_webp_atomic(prepared, dest)
        except Exception:
            dedup.release_slug(slug, {"image_url": img_url, "sha256": sha_or_reason})
            raise
        return {
            "name_vi": recipe["name_vi"],
            "slot": recipe["slot"],
            "source_kind": source_kind,
            "page_url": page_url,
            "image_url": img_url,
            "candidate_title": candidate_title,
            "dhash": dhash,
            "sha256": sha_or_reason,
            "bytes": nbytes,
            "rejected_urls": rejected_urls,
            "rejected_dhashes": rejected_dhashes,
        }
    return None


def fetch_source_1_yaml(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    sources = recipe.get("sources") or []
    for src in sources:
        if isinstance(src, dict):
            url = str(src.get("url") or "").strip()
            yaml_title = str(src.get("title") or "").strip()
        else:
            url = str(src).strip()
            yaml_title = ""
        if not url.startswith("http"):
            continue
        dom = urlparse(url).netloc.lower()
        source_kind = ALLOWED_SOURCE_DOMAINS.get(dom)
        if not source_kind:
            continue
        if yaml_title and ROUNDUP_RE.search(yaml_title):
            continue

        resp = http.get(url, headers=BROWSER_HEADERS)
        if resp is None:
            continue
        try:
            raw_html = resp.content.decode("utf-8", errors="replace")
            final_url = resp.url
        finally:
            resp.close()

        soup = BeautifulSoup(raw_html, "html.parser")
        page_title = ""
        if soup.title and soup.title.string:
            page_title = html_lib.unescape(re.sub(r"\s+", " ", soup.title.get_text()).strip())

        if page_title and ROUNDUP_RE.search(page_title):
            continue

        ld_recipes = extract_json_ld_recipes(soup)
        ld_names = [html_lib.unescape(str(n.get("name") or "").strip()) for n in ld_recipes]
        if any(ROUNDUP_RE.search(n) for n in ld_names if n):
            continue

        # Check title / Recipe.name recall >= 0.65 and safety filters.
        best_title = ""
        best_recall = 0.0
        for cand_t in [t for t in ([page_title] + ld_names) if t]:
            rec, _, _, c_hits = compute_match_metrics(recipe["name_vi"], cand_t)
            if rec < 0.65 or c_hits < 1:
                continue
            allowed, _ = passes_slot_and_diet_filters(recipe, cand_t)
            if not allowed:
                continue
            if rec > best_recall:
                best_recall = rec
                best_title = cand_t

        if not best_title:
            continue

        candidate_imgs: list[str] = []
        for node in ld_recipes:
            for u in extract_recipe_images_from_ld(node, final_url):
                if u not in candidate_imgs:
                    candidate_imgs.append(u)
        for u in extract_og_images(soup, final_url):
            if u not in candidate_imgs:
                candidate_imgs.append(u)

        if not candidate_imgs:
            continue

        entry = try_commit_candidate(
            recipe,
            http,
            dedup,
            image_urls=candidate_imgs,
            source_kind=source_kind,
            page_url=final_url,
            candidate_title=best_title,
            referer=final_url,
            rejected_urls=rejected_urls,
            rejected_dhashes=rejected_dhashes,
        )
        if entry:
            return entry
    return None


def simplify_dish_name(name: str) -> str:
    s = PAREN_RE.sub(" ", name)
    s = MODIFIER_STRIP_RE.sub("", s)
    return re.sub(r"\s+", " ", s).strip(" ,.-")


def build_cookpad_queries(recipe: dict[str, Any]) -> list[tuple[int, str]]:
    """Return list of (tier_idx, query_str) following the Cookpad 4-step ladder."""
    name = recipe["name_vi"].strip()
    queries: list[tuple[int, str]] = []
    seen: set[str] = set()

    def add(tier: int, q: str) -> None:
        qn = norm_nfc(q)
        if not qn or len(qn) < 3 or qn in seen:
            return
        seen.add(qn)
        queries.append((tier, re.sub(r"\s+", " ", q).strip()))

    # 1. Exact recipe.name_vi
    add(0, name)

    # 2. Simplified name
    simp = simplify_dish_name(name)
    add(1, simp)

    # 3. Vietnamese regional/culinary synonym swaps
    base_lower = norm_nfc(simp)
    swapped_all = base_lower
    swapped_any = False
    for a, b in SYNONYM_SWAPS:
        if re.search(rf"(?<!\w){re.escape(a)}(?!\w)", swapped_all):
            swapped_all = re.sub(rf"(?<!\w){re.escape(a)}(?!\w)", b, swapped_all)
            swapped_any = True
        elif re.search(rf"(?<!\w){re.escape(b)}(?!\w)", swapped_all):
            swapped_all = re.sub(rf"(?<!\w){re.escape(b)}(?!\w)", a, swapped_all)
            swapped_any = True
    if re.search(r"(?<!\bcá )(?<!\w)vừng(?!\w)", swapped_all):
        swapped_all = re.sub(r"(?<!\bcá )(?<!\w)vừng(?!\w)", "mè", swapped_all)
        swapped_any = True
    elif re.search(r"(?<!\bcá )(?<!\w)mè(?!\w)", swapped_all):
        swapped_all = re.sub(r"(?<!\bcá )(?<!\w)mè(?!\w)", "vừng", swapped_all)
        swapped_any = True
    if swapped_any:
        add(2, swapped_all)

    # 4. Core 2-4 word natural Vietnamese query (preserve "áp chảo", "rán", "băm", etc.)
    raw_toks = [t for t in tokenize(simp, canonical=False) if t not in STOP_TOKENS]
    if not raw_toks:
        raw_toks = core_tokens(simp)
    if recipe["slot"] == "canh":
        non_canh = [t for t in raw_toks if t != "canh"]
        if len(non_canh) >= 2:
            add(3, "canh " + " ".join(non_canh[:3]))
        if non_canh:
            add(3, "canh " + " ".join(non_canh[:2]))
        if len(non_canh) >= 3:
            add(3, "canh " + " ".join(non_canh[:2]))
    else:
        short = raw_toks[:3]
        if short and short[-1] == "áp" and len(raw_toks) >= 4 and raw_toks[3] == "chảo":
            short = raw_toks[:4]
        if len(short) >= 2:
            add(3, " ".join(short))
        # Also main ingredient + cooking method
        verbs = [t for t in raw_toks if t in COOKING_VERBS]
        nouns = [t for t in raw_toks if t not in COOKING_VERBS]
        if verbs and nouns:
            v_str = "áp chảo" if ("áp" in raw_toks and "chảo" in raw_toks) else verbs[0]
            nouns_clean = [n for n in nouns if n not in {"chảo"}] if v_str == "áp chảo" else nouns
            add(3, " ".join(nouns_clean[:2] + [v_str]))
        if len(raw_toks) >= 2:
            add(3, " ".join(raw_toks[:2]))

    # If the simplified form itself had >=3 tokens, ensure a shorter 2-3 token tier-3 query exists
    return queries


def parse_cookpad_candidates(raw_html: str, search_url: str) -> list[dict[str, str]]:
    soup = BeautifulSoup(raw_html, "html.parser")
    results: list[dict[str, str]] = []
    seen_hashes: set[str] = set()

    for img in soup.find_all("img"):
        src = img.get("src") or img.get("data-src") or ""
        m = CPCDN_IMG_RE.search(src)
        if not m:
            continue
        h = m.group(1)
        if h in seen_hashes:
            continue
        alt = img.get("alt") or img.get("title") or ""
        alt = html_lib.unescape(alt).strip()
        alt = re.sub(r"^Hình của món\s+", "", alt, flags=re.I)
        alt = alt.rstrip(". ").strip()
        if not alt:
            continue
        seen_hashes.add(h)
        link = img.find_parent("a", href=True)
        page_url = search_url
        if link:
            href = link.get("href", "")
            if "/cong-thuc/" in href or "/recipes/" in href:
                page_url = urljoin("https://cookpad.com", href)
        results.append({
            "hash": h,
            "src": html_lib.unescape(src),
            "title": alt,
            "page_url": page_url,
        })

    # Fallback regex pass if any img sits outside BeautifulSoup's tree nicely
    if not results:
        for tag_m in re.finditer(r"<img\b[^>]*>", raw_html, re.I):
            tag = tag_m.group(0)
            src_m = re.search(r'(?:src|data-src)=["\']([^"\']*img-global\.cpcdn\.com/recipes/([A-Za-z0-9_-]+)/[^"\']+)["\']', tag, re.I)
            if not src_m:
                continue
            src, h = html_lib.unescape(src_m.group(1)), src_m.group(2)
            if h in seen_hashes:
                continue
            alt_m = re.search(r'alt=["\']([^"\']+)["\']', tag, re.I)
            if not alt_m:
                continue
            alt = html_lib.unescape(alt_m.group(1)).strip()
            alt = re.sub(r"^Hình của món\s+", "", alt, flags=re.I).rstrip(". ").strip()
            if not alt:
                continue
            seen_hashes.add(h)
            results.append({"hash": h, "src": src, "title": alt, "page_url": search_url})
    return results


def fetch_source_2_cookpad(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    queries = build_cookpad_queries(recipe)
    for tier, query in queries:
        search_url = f"https://cookpad.com/vn/tim-kiem/{quote(query, safe='')}"
        resp = http.get(search_url, headers=BROWSER_HEADERS, allow_404=True)
        if resp is None:
            continue
        if resp.status_code == 404:
            resp.close()
            continue
        try:
            raw_html = resp.content.decode("utf-8", errors="replace")
            final_url = resp.url
        finally:
            resp.close()

        raw_cands = parse_cookpad_candidates(raw_html, final_url)
        if not raw_cands:
            continue

        min_recall = 0.50 if tier <= 1 else 0.40
        scored: list[tuple[float, dict[str, str]]] = []
        for cand in raw_cands:
            title = cand["title"]
            if is_multi_dish_title(recipe["name_vi"], title):
                continue
            allowed, adj = passes_slot_and_diet_filters(recipe, title)
            if not allowed:
                continue
            recall, jaccard, exact_hit, c_hits = compute_match_metrics(recipe["name_vi"], title)
            if recall < min_recall or c_hits < 1:
                continue
            score = 0.52 * recall + 0.25 * jaccard + (0.22 if exact_hit else 0.0) + adj
            # Slight bonus for matching the query itself closely on synonym swaps
            if tier == 2:
                q_rec, _, _, _ = compute_match_metrics(query, title)
                score += 0.08 * q_rec
            if score < 0.30:
                continue
            scored.append((score, cand))

        if not scored:
            continue
        scored.sort(key=lambda pair: pair[0], reverse=True)

        for _, cand in scored[:12]:
            h = cand["hash"]
            if dedup.is_url_taken(f"https://img-global.cpcdn.com/recipes/{h}/680x680cq80/photo.jpg"):
                continue
            upgraded_urls = [
                f"https://img-global.cpcdn.com/recipes/{h}/680x680cq80/photo.jpg",
                f"https://img-global.cpcdn.com/recipes/{h}/1200x630cq80/photo.jpg",
                cand["src"],
            ]
            entry = try_commit_candidate(
                recipe,
                http,
                dedup,
                image_urls=upgraded_urls,
                source_kind="cookpad",
                page_url=cand["page_url"],
                candidate_title=cand["title"],
                referer="https://cookpad.com/",
                rejected_urls=rejected_urls,
                rejected_dhashes=rejected_dhashes,
            )
            if entry:
                return entry
    return None


def fallback_queries(recipe: dict[str, Any]) -> list[str]:
    name = recipe["name_vi"].strip()
    simp = simplify_dish_name(name)
    out: list[str] = []
    seen: set[str] = set()
    for q in [name, simp, f"món {simp}"]:
        qn = norm_nfc(q)
        if qn and qn not in seen:
            seen.add(qn)
            out.append(q)
    # Also try swapped synonym name
    sw = norm_nfc(simp)
    for a, b in SYNONYM_SWAPS:
        if re.search(rf"(?<!\w){re.escape(a)}(?!\w)", sw):
            sw = re.sub(rf"(?<!\w){re.escape(a)}(?!\w)", b, sw)
            break
    if sw and sw not in seen:
        seen.add(sw)
        out.append(sw)
    return out


def is_clean_fallback_title(recipe: dict[str, Any], title: str) -> tuple[bool, float]:
    t_norm = norm_nfc(title)
    if NON_FOOD_FALLBACK_RE.search(t_norm):
        return False, -1.0
    # Avoid accentless "canh chua" matching pagoda "toan canh chua"
    if "canh" in t_norm and "chua" in t_norm:
        raw_low = title.lower()
        if re.search(r"(toan|toàn|phong|dinh|đình|den|đền)\s+canh\s+chua", raw_low):
            return False, -1.0
    allowed, adj = passes_slot_and_diet_filters(recipe, title)
    if not allowed:
        return False, -1.0
    recall, jaccard, exact_hit, c_hits = compute_match_metrics(recipe["name_vi"], title)
    if recall < 0.50 or c_hits < 1:
        return False, -1.0
    score = 0.55 * recall + 0.25 * jaccard + (0.20 if exact_hit else 0.0) + adj
    return score >= 0.35, score


def fetch_source_3_wikimedia(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    api_url = "https://commons.wikimedia.org/w/api.php"
    for query in fallback_queries(recipe):
        resp = http.get(
            api_url,
            headers=WIKIMEDIA_HEADERS,
            params={
                "action": "query",
                "generator": "search",
                "gsrsearch": query,
                "gsrnamespace": "6",
                "gsrlimit": "8",
                "prop": "imageinfo",
                "iiprop": "url|size|mime",
                "iiurlwidth": "1024",
                "format": "json",
            },
        )
        if resp is None:
            continue
        try:
            payload = resp.json()
        except Exception:
            continue
        finally:
            resp.close()

        pages = list((payload.get("query") or {}).get("pages", {}).values())
        scored: list[tuple[float, str, str, list[str]]] = []
        for pg in pages:
            title = str(pg.get("title") or "").removeprefix("File:")
            title_clean = re.sub(r"\.[A-Za-z0-9]{3,4}$", "", title).replace("_", " ")
            info_list = pg.get("imageinfo") or []
            if not info_list:
                continue
            info = info_list[0]
            mime = str(info.get("mime") or "").lower()
            if mime not in {"image/jpeg", "image/png", "image/webp"}:
                continue
            w = int(info.get("width") or 0)
            h = int(info.get("height") or 0)
            if w < MIN_WIDTH or h < MIN_HEIGHT:
                continue
            ok, score = is_clean_fallback_title(recipe, title_clean)
            if not ok:
                continue
            urls: list[str] = []
            thumb = info.get("thumburl")
            orig = info.get("url")
            if thumb:
                urls.append(str(thumb))
            if orig and str(orig) not in urls:
                urls.append(str(orig))
            if not urls:
                continue
            curid = pg.get("pageid")
            page_url = f"https://commons.wikimedia.org/?curid={curid}" if curid else f"https://commons.wikimedia.org/wiki/File:{quote(title)}"
            scored.append((score, title_clean, page_url, urls))

        scored.sort(key=lambda x: x[0], reverse=True)
        for _, title_clean, page_url, urls in scored[:6]:
            entry = try_commit_candidate(
                recipe,
                http,
                dedup,
                image_urls=urls,
                source_kind="wikimedia",
                page_url=page_url,
                candidate_title=title_clean,
                referer="https://commons.wikimedia.org/",
                rejected_urls=rejected_urls,
                rejected_dhashes=rejected_dhashes,
            )
            if entry:
                return entry
    return None


def fetch_source_3_openverse(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    api_url = "https://api.openverse.org/v1/images/"
    for query in fallback_queries(recipe):
        resp = http.get(
            api_url,
            headers=BROWSER_HEADERS,
            params={"q": query, "page_size": "10", "mature": "false"},
        )
        if resp is None:
            continue
        try:
            payload = resp.json()
        except Exception:
            continue
        finally:
            resp.close()

        results = payload.get("results") or []
        scored: list[tuple[float, str, str, str]] = []
        for item in results:
            img_url = str(item.get("url") or "").strip()
            if not img_url or is_blocked_image_url(img_url):
                continue
            title = str(item.get("title") or "").strip()
            landing = str(item.get("foreign_landing_url") or img_url).strip()
            if any(b in landing.lower() for b in BLOCKED_IMAGE_SUBSTRINGS):
                continue
            ok, score = is_clean_fallback_title(recipe, title)
            if not ok:
                continue
            scored.append((score, title, landing, img_url))

        scored.sort(key=lambda x: x[0], reverse=True)
        for _, title, landing, img_url in scored[:6]:
            entry = try_commit_candidate(
                recipe,
                http,
                dedup,
                image_urls=[img_url],
                source_kind="openverse",
                page_url=landing,
                candidate_title=title,
                referer=landing,
                rejected_urls=rejected_urls,
                rejected_dhashes=rejected_dhashes,
            )
            if entry:
                return entry
    return None


def harvest_recipe(
    recipe: dict[str, Any],
    http: PoliteHttpClient,
    dedup: DedupRegistry,
    rejected_urls: list[str],
    rejected_dhashes: list[str],
) -> dict[str, Any] | None:
    for fn in (
        fetch_source_1_yaml,
        fetch_source_2_cookpad,
        fetch_source_3_wikimedia,
        fetch_source_3_openverse,
    ):
        entry = fn(recipe, http, dedup, rejected_urls, rejected_dhashes)
        if entry:
            return entry
    return None


def build_and_flush_metadata(recipes: list[dict[str, Any]], sources: dict[str, dict[str, Any]]) -> dict[str, Any]:
    by_name: dict[str, str] = {}
    valid_sources: dict[str, dict[str, Any]] = {}
    for recipe in recipes:
        slug = recipe["slug"]
        webp = OUT_DIR / f"{slug}.webp"
        if webp.exists() and webp.stat().st_size >= 1024:
            by_name[norm_nfc(recipe["name_vi"])] = f"{slug}.webp"
        if slug in sources:
            valid_sources[slug] = sources[slug]

    manifest = {
        "v": datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ"),
        "count": len(by_name),
        "by_name": dict(sorted(by_name.items())),
    }
    write_json_atomic(SOURCES_PATH, dict(sorted(valid_sources.items())))
    write_json_atomic(MANIFEST_PATH, manifest)
    enforce_permissions()
    return manifest


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_width: int, max_lines: int = 2) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for w in words:
        cand = f"{current} {w}".strip()
        if draw.textlength(cand, font=font) <= max_width:
            current = cand
        else:
            if current:
                lines.append(current)
            current = w
            if len(lines) == max_lines - 1:
                break
    if current:
        used_words = sum(len(ln.split()) for ln in lines)
        leftover = " ".join(words[used_words:])
        if draw.textlength(leftover, font=font) > max_width:
            while leftover and draw.textlength(leftover + "…", font=font) > max_width:
                leftover = leftover[:-1]
            leftover = leftover.rstrip() + "…"
        lines.append(leftover)
    return lines[:max_lines]


def generate_contact_sheets(
    recipes: list[dict[str, Any]],
    sources: dict[str, dict[str, Any]],
    sheets_dir: Path,
    slug_filter: set[str] | None = None,
) -> list[Path]:
    sheets_dir.mkdir(parents=True, exist_ok=True)
    cols, rows = 5, 6
    per_sheet = cols * rows
    thumb = 240
    pad = 8
    text_h = 56
    tile_w = thumb + pad * 2
    tile_h = thumb + text_h + pad * 2
    margin = 16
    header_h = 34

    font_title = ImageFont.truetype(str(FONT_PATH), 13)
    font_meta = ImageFont.truetype(str(FONT_PATH), 10)
    font_hdr = ImageFont.truetype(str(FONT_PATH), 16)

    items = [r for r in recipes if (slug_filter is None or r["slug"] in slug_filter)]
    items.sort(key=lambda r: (SLOT_ORDER.get(r["slot"], 9), r["slug"]))

    written: list[Path] = []
    if not items:
        return written

    total_sheets = (len(items) + per_sheet - 1) // per_sheet
    for s_idx in range(total_sheets):
        chunk = items[s_idx * per_sheet : (s_idx + 1) * per_sheet]
        sheet_w = margin * 2 + cols * tile_w
        sheet_h = margin * 2 + header_h + rows * tile_h
        canvas = Image.new("RGB", (sheet_w, sheet_h), (247, 244, 238))
        draw = ImageDraw.Draw(canvas)

        hdr = (
            f"Tastoria Recipe Photo QA — Sheet {s_idx + 1:02d}/{total_sheets:02d} "
            f"({len(chunk)} items)"
        )
        draw.text((margin, margin + 4), hdr, fill=(38, 35, 32), font=font_hdr)

        for i, recipe in enumerate(chunk):
            r_i = i // cols
            c_i = i % cols
            x0 = margin + c_i * tile_w
            y0 = margin + header_h + r_i * tile_h
            slug = recipe["slug"]
            slot = recipe["slot"]
            src_kind = (sources.get(slug) or {}).get("source_kind", "MISSING")

            # Tile card
            draw.rectangle([x0 + 2, y0 + 2, x0 + tile_w - 2, y0 + tile_h - 2], fill=(255, 255, 255), outline=(222, 216, 206), width=1)
            webp = OUT_DIR / f"{slug}.webp"
            px, py = x0 + pad, y0 + pad
            if webp.exists():
                try:
                    with Image.open(webp) as im:
                        tile_im = im.convert("RGB").resize((thumb, thumb), Image.Resampling.LANCZOS)
                        canvas.paste(tile_im, (px, py))
                except Exception:
                    draw.rectangle([px, py, px + thumb, py + thumb], fill=(210, 80, 80))
                    draw.text((px + 10, py + 110), "CORRUPT", fill=(255, 255, 255), font=font_title)
            else:
                draw.rectangle([px, py, px + thumb, py + thumb], fill=(235, 224, 220))
                draw.text((px + 75, py + 110), "MISSING", fill=(160, 50, 50), font=font_title)

            # Labels below photo
            ty = py + thumb + 5
            lines = wrap_text(draw, recipe["name_vi"], font_title, thumb, max_lines=2)
            for li, line in enumerate(lines):
                draw.text((px, ty + li * 16), line, fill=(28, 25, 23), font=font_title)
            meta = f"[{slot}] {slug} | {src_kind}"
            if draw.textlength(meta, font=font_meta) > thumb:
                while meta and draw.textlength(meta + "…", font=font_meta) > thumb:
                    meta = meta[:-1]
                meta += "…"
            meta_color = (160, 40, 40) if src_kind == "MISSING" else (96, 88, 80)
            draw.text((px, ty + 35), meta, fill=meta_color, font=font_meta)

        out_path = sheets_dir / f"sheet_{s_idx + 1:02d}.jpg"
        canvas.save(out_path, format="JPEG", quality=88, optimize=True)
        written.append(out_path)
    return written


def load_existing_sources() -> dict[str, dict[str, Any]]:
    if not SOURCES_PATH.exists():
        return {}
    try:
        with open(SOURCES_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="Harvest unique real photographs for Tastoria recipes.")
    parser.add_argument("--refresh", action="store_true", help="Re-fetch target recipes even if valid webp exists.")
    parser.add_argument("--slugs", nargs="+", default=None, help="Process only specified slugs.")
    parser.add_argument("--replace", nargs="+", default=None, help="Re-fetch slugs while blacklisting previous image_url and dhash.")
    parser.add_argument("--set-url", nargs=2, metavar=("SLUG", "IMAGE_URL"), default=None, help="Manually assign a verified real image URL to a slug.")
    parser.add_argument("--sheets-dir", type=str, default=None, help="Generate labeled 5x6 QA contact sheets into DIR.")
    parser.add_argument("--sheets-only", action="store_true", help="Only generate QA contact sheets; do not fetch.")
    parser.add_argument("--sheets-slugs", nargs="+", default=None, help="Limit QA contact sheets to specified slugs.")
    parser.add_argument("--workers", type=int, default=4, help="Concurrent worker count (default: 4).")
    parser.add_argument("--host-delay", type=float, default=0.35, help="Min seconds between requests per host (default: 0.35).")
    parser.add_argument("--flush-every", type=int, default=40, help="Flush manifest.json every N newly saved recipes.")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    enforce_permissions()

    recipes = load_recipes()
    by_slug = {r["slug"]: r for r in recipes}
    sources = load_existing_sources()
    dedup = DedupRegistry()

    if args.sheets_only:
        if not args.sheets_dir:
            print("ERROR: --sheets-only requires --sheets-dir", file=sys.stderr)
            return 2
        filt = set(args.sheets_slugs) if args.sheets_slugs else None
        sheets = generate_contact_sheets(recipes, sources, Path(args.sheets_dir), filt)
        print(f"Generated {len(sheets)} QA contact sheet(s) in {args.sheets_dir}")
        for s in sheets:
            print(f"  {s}")
        return 0

    http = PoliteHttpClient(host_delay=args.host_delay)

    # Mode: --set-url SLUG IMAGE_URL
    if args.set_url:
        slug, img_url = args.set_url
        if slug not in by_slug:
            print(f"ERROR: Unknown slug: {slug}", file=sys.stderr)
            return 2
        recipe = by_slug[slug]
        for other_slug, entry in sources.items():
            if other_slug == slug:
                continue
            dedup.register_existing(other_slug, entry)
        prev = sources.get(slug) or {}
        rej_urls = list(prev.get("rejected_urls") or [])
        rej_dhashes = list(prev.get("rejected_dhashes") or [])
        # Do not blacklist the explicitly requested URL even if retrying
        raw = http.download_image(img_url)
        if not raw:
            print(f"ERROR: Failed to download {img_url}", file=sys.stderr)
            return 1
        prepared, dhash, sha_or_reason = decode_and_prepare_image(raw)
        if prepared is None or dhash is None:
            print(f"ERROR: Invalid image ({sha_or_reason})", file=sys.stderr)
            return 1
        ok, reason = dedup.try_reserve(slug, img_url, sha_or_reason, dhash)
        if not ok:
            print(f"ERROR: Image rejected by dedup ({reason})", file=sys.stderr)
            return 1
        dest = OUT_DIR / f"{slug}.webp"
        nbytes = save_webp_atomic(prepared, dest)
        sources[slug] = {
            "name_vi": recipe["name_vi"],
            "slot": recipe["slot"],
            "source_kind": "manual_url",
            "page_url": img_url,
            "image_url": img_url,
            "candidate_title": recipe["name_vi"],
            "dhash": dhash,
            "sha256": sha_or_reason,
            "bytes": nbytes,
            "rejected_urls": rej_urls,
            "rejected_dhashes": rej_dhashes,
        }
        manifest = build_and_flush_metadata(recipes, sources)
        print(f"Assigned {slug} -> {dest} ({nbytes} bytes, dhash={dhash}, manifest={manifest['count']})")
        if args.sheets_dir:
            filt = set(args.sheets_slugs) if args.sheets_slugs else {slug}
            generate_contact_sheets(recipes, sources, Path(args.sheets_dir), filt)
        return 0

    replace_set = set(args.replace or [])
    slug_set = set(args.slugs or [])
    if replace_set or slug_set:
        unknown = (replace_set | slug_set) - set(by_slug.keys())
        if unknown:
            print(f"ERROR: Unknown slug(s): {sorted(unknown)}", file=sys.stderr)
            return 2

    target_slugs = set(by_slug.keys())
    if slug_set and replace_set:
        target_slugs = slug_set | replace_set
    elif replace_set:
        target_slugs = replace_set
    elif slug_set:
        target_slugs = slug_set

    # Populate dedup registry with existing valid files (unless --refresh all)
    pending: list[tuple[dict[str, Any], list[str], list[str]]] = []
    skipped_valid = 0
    for recipe in recipes:
        slug = recipe["slug"]
        webp = OUT_DIR / f"{slug}.webp"
        valid_file, _ = is_valid_existing_webp(webp)
        prev_entry = sources.get(slug)

        if slug in replace_set:
            if prev_entry:
                rej_u, rej_d = dedup.blacklist_slug_previous(slug, prev_entry)
            else:
                rej_u, rej_d = [], []
            pending.append((recipe, rej_u, rej_d))
            continue

        should_refresh = args.refresh and slug in target_slugs
        if valid_file and not should_refresh:
            if prev_entry:
                dedup.register_existing(slug, prev_entry)
            else:
                # Re-index existing orphaned webp hash so dedup protects it
                try:
                    with Image.open(webp) as im:
                        rgb = im.convert("RGB")
                        dh = compute_dhash(rgb)
                        sha = hashlib.sha256(f"{rgb.width}x{rgb.height}:".encode() + rgb.tobytes()).hexdigest()
                        dedup.try_reserve(slug, "", sha, dh)
                except Exception:
                    pass
            if slug in target_slugs:
                skipped_valid += 1
            continue

        if slug in target_slugs:
            rej_u = list((prev_entry or {}).get("rejected_urls") or [])
            rej_d = list((prev_entry or {}).get("rejected_dhashes") or [])
            pending.append((recipe, rej_u, rej_d))

    print(
        f"Recipes total: {len(recipes)} | Target: {len(target_slugs)} | "
        f"Skipped valid: {skipped_valid} | To fetch: {len(pending)} | "
        f"Workers: {args.workers} | Host delay: {args.host_delay:.2f}s",
        flush=True,
    )

    state_lock = threading.Lock()
    saved_new = 0
    missing: list[str] = []
    t0 = time.monotonic()

    def worker(item: tuple[dict[str, Any], list[str], list[str]]) -> tuple[str, dict[str, Any] | None]:
        rec, rej_u, rej_d = item
        entry = harvest_recipe(rec, http, dedup, rej_u, rej_d)
        return rec["slug"], entry

    if pending:
        workers = max(1, min(args.workers, len(pending)))
        with ThreadPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(worker, item) for item in pending]
            done = 0
            for fut in as_completed(futs):
                done += 1
                slug, entry = fut.result()
                flush_now = False
                with state_lock:
                    if entry is not None:
                        sources[slug] = entry
                        saved_new += 1
                        if saved_new == 20 or (args.flush_every > 0 and saved_new % args.flush_every == 0):
                            flush_now = True
                    else:
                        missing.append(slug)
                if entry is not None:
                    if done <= 15 or done % 25 == 0 or done == len(pending):
                        elapsed = time.monotonic() - t0
                        print(
                            f"[{done}/{len(pending)} {elapsed:5.1f}s] OK {slug} "
                            f"({entry['source_kind']}) -> {entry['candidate_title'][:55]}",
                            flush=True,
                        )
                else:
                    print(f"[{done}/{len(pending)}] MISS {slug} ({by_slug[slug]['name_vi']})", flush=True)

                if flush_now:
                    with state_lock:
                        snap = dict(sources)
                    manifest = build_and_flush_metadata(recipes, snap)
                    print(f"  [flush] manifest.json updated: {manifest['count']} recipes", flush=True)

    manifest = build_and_flush_metadata(recipes, sources)
    elapsed = time.monotonic() - t0

    # Summary stats
    kind_counts = Counter((sources.get(r["slug"]) or {}).get("source_kind", "MISSING") for r in recipes)
    total_bytes = sum((OUT_DIR / f"{r['slug']}.webp").stat().st_size for r in recipes if (OUT_DIR / f"{r['slug']}.webp").exists())
    print(f"\n=== DONE in {elapsed:.1f}s ===")
    print(f"Manifest count: {manifest['count']}/{len(recipes)} | Newly saved: {saved_new} | Missing this run: {len(missing)}")
    print(f"Total WebP disk size: {total_bytes / (1024 * 1024):.2f} MB")
    print("Counts by source_kind:", dict(kind_counts.most_common()))
    if missing:
        print("Missing slugs:", missing)

    # Report repeated domain blocks / errors
    print("Domain HTTP stats (notable blocks/errors):")
    any_blocks = False
    for host, cnt in sorted(http.stats.items()):
        errs = {k: v for k, v in cnt.items() if k in {"403", "429", "503", "captcha", "ssl_error", "req_error"}}
        if errs:
            any_blocks = True
            print(f"  {host}: 200={cnt.get('200',0)} 404={cnt.get('404',0)} errors={errs}")
    if not any_blocks:
        print("  None")

    if args.sheets_dir:
        filt = set(args.sheets_slugs) if args.sheets_slugs else None
        sheets = generate_contact_sheets(recipes, sources, Path(args.sheets_dir), filt)
        print(f"Generated {len(sheets)} QA contact sheet(s) in {args.sheets_dir}")

    return 0 if not missing else 1


if __name__ == "__main__":
    raise SystemExit(main())
