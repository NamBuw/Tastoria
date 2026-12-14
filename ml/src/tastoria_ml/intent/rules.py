"""Mốc đơn giản nhất: luật từ khóa viết tay (trước khi xem tập test). Luật nào khớp trước thì lấy; không khớp: goi_y_mon."""

from __future__ import annotations

import re

from tastoria_ml.intent.data import key

RULES: list[tuple[str, str]] = [
    ("hoi_chat", r"nay gio|luc nay|vua (bao|noi)|y la sao|y ban la|sao lai noi|cau truoc|ban noi"),
    ("suc_khoe", r"tieu duong|gout|huyet ap|da day|mang thai|bau|benh|mo mau|tim mach|than|bac si|nhin an|giam can nhanh"),
    ("khai_bao", r"di ung|vua mua|moi mua|an chay|an kieng|khong an duoc|ko an dc"),
    ("dinh_duong", r"calo|kcal|dam|protein|beo|dinh duong|tinh bot"),
    ("cach_nau", r"cach (nau|lam)|nau (sao|the nao|nhu the nao)|lam (sao|the nao)|may phut|bao lau|cac buoc|cong thuc|meo"),
    ("liet_ke_tu", r"(trong )?tu( lanh)? (con|co|dang co)|con (gi|nhung gi) trong tu|liet ke"),
    ("mon_ngoai", r"trang mieng|che|banh|kem|trai cay|do uong|an vat|mua ngoai|dat ve|an ngoai|an tiem|quan"),
    ("hoi_tiep", r"mon (do|nay|kia|thu|dau)|cai (do|thu|dau|kia)|thu (hai|2|ba|3)"),
    ("goi_y_mon", r"an gi|nau gi|goi y|mon gi|mon nao|co gi de nau"),
    ("mon_cu_the", r"muon (an|nau|lam)|them|con thieu|can (gi|mua)"),
    ("chao_hoi", r"^(hi|hello|chao|xin chao|alo|hey|cam on|thanks|tam biet|bye)|ban la ai|lam duoc gi"),
    ("khac", r"thoi tiet|bong da|hoc|python|phim|nhac|tinh yeu|may tinh|dien thoai"),
]
_COMPILED = [(label, re.compile(rf"\b(?:{p})\b" if not p.startswith("^") else p)) for label, p in RULES]


def predict(text: str) -> str:
    k = key(text)
    return next((label for label, p in _COMPILED if p.search(k)), "goi_y_mon")
