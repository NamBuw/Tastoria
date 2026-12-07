"""Vẽ ERD cho báo cáo từ db/schema.sql: 1 hình tổng thể + 7 hình chi tiết (đủ cột).

Đường nối chỉ vẽ trong cùng nhóm để hình không rối; khoá ngoại sang nhóm khác ghi "→ tên_bảng".

Chạy ở gốc repo:  NODE_PATH=<thư mục có @viz-js/viz và @resvg/resvg-js> python report/erd/gen_erd_report.py
"""
import pathlib, re, subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "report/erd"

# Dùng lại bộ đọc DDL của docs/erd/gen_erd.py (nạp riêng hàm parse, không chạy phần còn lại).
src = (ROOT / "docs/erd/gen_erd.py").read_text(encoding="utf-8")
ns = {"re": re}
exec(src[src.index("def parse(sql):"):src.index("return tables") + len("return tables")], ns)
T = ns["parse"]((ROOT / "db/schema.sql").read_text(encoding="utf-8"))

GROUPS = [  # (tên tệp, tiêu đề, màu đậm, màu nhạt, bảng) — khớp Bảng 6 của báo cáo
    ("dinh-danh", "Định danh, quyền riêng tư", "#1f4e79", "#dce9f5",
     "users refresh_tokens email_verification_tokens password_resets idempotency_keys email_outbox "
     "consent_purposes policy_versions consent_events dsr_requests audit_log"),
    ("ho-so", "Hồ sơ", "#7a3e9d", "#efe3f5", "profiles user_settings user_allergens user_favorite_recipes"),
    ("danh-muc", "Danh mục", "#2e6b30", "#e2f1e2",
     "ingredients ingredient_synonyms ingredient_units ingredient_allergens ingredient_embeddings food_groups "
     "food_items nutrients food_nutrients nutrient_sources allergen_groups diets diet_exclusions qty_levels "
     "vision_classes vision_class_ingredients"),
    ("mon-an", "Món ăn", "#9c4a00", "#fbe8d6",
     "recipes recipe_ingredients recipe_steps recipe_tags recipe_sources recipe_nutrition recipe_make_ahead "
     "cooking_methods tags substitution_pairs"),
    ("kho-quet", "Kho và quét", "#006a6a", "#d9f0f0",
     "pantry_lots pantry_transactions scans scan_images detections scan_items shopping_items"),
    ("mam-nau", "Mâm và nấu", "#9b1c31", "#f8dfe3",
     "meal_plans meal_plan_items meal_plan_pins meal_plan_coeater_allergens meal_plan_item_substitutions "
     "cook_sessions cook_schedule_entries interactions meal_logs meal_log_items"),
    ("mo-hinh-khao-sat", "Mô hình, khảo sát", "#4d4d4d", "#ebebeb",
     "model_versions model_version_classes model_deployments survey_forms survey_form_anchors "
     "survey_respondents survey_assignments survey_ratings survey_favorites app_params"),
]
GROUP_OF = {t: g for g in GROUPS for t in g[4].split()}
assert sorted(GROUP_OF) == sorted(T) and sum(len(g[4].split()) for g in GROUPS) == len(T), set(T) ^ set(GROUP_OF)

FONT = 'fontname="Arial"'


def unique(t, cols):
    return set(T[t]["pk"]) <= set(cols) or any(set(u) <= set(cols) for u in T[t]["uq"])


def edge(child, fk, color):
    required = all(c["nn"] for c in T[child]["cols"] if c["name"] in fk["cols"])
    return (f'  {fk["ref"]} -> {child} [dir=both, color="{color}", '
            f'arrowtail={"teetee" if required else "teeodot"}, '
            f'arrowhead={"teeodot" if unique(child, fk["cols"]) else "crowodot"}];')


def external(name):
    """cột -> bảng ngoài nhóm mà cột đó tham chiếu (khoá đơn được ưu tiên hơn khoá ghép)."""
    ref = {}
    for f in sorted(T[name]["fks"], key=lambda f: len(f["cols"])):
        if GROUP_OF[f["ref"]] != GROUP_OF[name]:
            for c in f["cols"]:
                ref.setdefault(c, f["ref"])
    return ref


def colored(ref):
    return f'<FONT COLOR="{GROUP_OF[ref][2]}"><B>→ {ref}</B></FONT>'


def entity(name, full):
    _, _, dark, light, _ = GROUP_OF[name]
    t = T[name]
    fkc = {c for f in t["fks"] for c in f["cols"]}
    ext = external(name)
    rows = [f'<TR><TD COLSPAN="3" BGCOLOR="{dark}"><FONT COLOR="white"><B>{name}</B></FONT></TD></TR>']
    if not full:
        rows += [f'<TR><TD COLSPAN="3"><FONT POINT-SIZE="11">{colored(r)}</FONT></TD></TR>'
                 for r in dict.fromkeys(f["ref"] for f in t["fks"] if GROUP_OF[f["ref"]] != GROUP_OF[name])]
    for c in t["cols"] if full else []:
        key = " ".join(k for k, on in (("PK", c["name"] in t["pk"]), ("FK", c["name"] in fkc),
                                       ("UQ", [c["name"]] in t["uq"])) if on)
        label = c["name"] if c["nn"] else c["name"] + "?"
        if c["name"] in t["pk"]:
            label = f"<B>{label}</B>"
        kind = c["type"].replace("timestamp with time zone", "timestamptz")
        if c["name"] in ext:
            kind = colored(ext[c["name"]])
        rows.append(f'<TR><TD ALIGN="LEFT" BGCOLOR="{light}">{key or " "}</TD><TD ALIGN="LEFT">{label}</TD>'
                    f'<TD ALIGN="LEFT">{kind}</TD></TR>')
    return (f'  {name} [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="{2 if full else 4}" '
            f'COLOR="{dark}" BGCOLOR="white">{"".join(rows)}</TABLE>>];')


def diagram(group, full, rankdir="LR"):
    """Chỉ vẽ đường cho khoá ngoại trong cùng nhóm; khoá ngoại sang nhóm khác ghi chữ trong ô."""
    _, title, dark, light, names = group
    head = "" if full else f'label="{title}", labelloc=t, fontsize=20, fontcolor="{dark}", bgcolor="{light}", pad=0.2, '
    out = ["digraph {", f"  graph [{head}{FONT}, rankdir={rankdir}, nodesep=0.25, ranksep=0.6];",
           f"  node [shape=plain, {FONT}, fontsize={12 if full else 15}];", f'  edge [arrowsize=0.7, color="{dark}"];']
    out += [entity(n, full) for n in names.split()]
    out += [edge(t, f, dark) for t in names.split() for f in T[t]["fks"] if GROUP_OF[f["ref"]] == group]
    return chr(10).join(out + ["}"])


RENDER = """
const fs=require('fs'),{instance}=require('@viz-js/viz'),{Resvg}=require('@resvg/resvg-js');
instance().then(v=>{for(const f of process.argv.slice(1)){
  const src=fs.readFileSync(f,'utf8'),svg=f.endsWith('.svg')?src:v.renderString(src,{format:'svg',engine:'dot'});
  const w=+svg.match(/viewBox="\\S+ \\S+ (\\S+)/)[1];
  fs.writeFileSync(f.replace(/dot$/,'svg'),svg);
  fs.writeFileSync(f.replace(/(dot|svg)$/,'png'),new Resvg(svg,{background:'white',
    fitTo:{mode:'width',value:Math.round(Math.min(w*4,7000))},font:{defaultFontFamily:'Arial'}}).render().asPng());
}});
"""


def render(*paths):
    subprocess.run(["node", "-e", RENDER, *map(str, paths)], check=True)


def scale(path, page_w=453, page_h=640):
    """Hệ số thu nhỏ khi đặt hình vào khổ A4 dọc (1.0 = chữ giữ nguyên cỡ)."""
    w, h = map(float, re.search(r'viewBox="\S+ \S+ (\S+) (\S+)"', path.read_text(encoding="utf-8")).groups())
    return min(page_w / w, page_h / h)


def size(svg):
    return tuple(map(float, re.search(r'viewBox="\S+ \S+ (\S+) (\S+)"', svg).groups()))


def overview():
    """Mỗi nhóm một khung dựng riêng rồi xếp vào 2 cột, nên không có đường nào chạy xuyên khung."""
    panels = []
    for g in GROUPS:
        path = OUT / f"_{g[0]}.dot"
        path.write_text(diagram(g, False), encoding="utf-8")
        render(path)
        panels.append(path.with_suffix(".svg").read_text(encoding="utf-8"))
        for ext in ("dot", "svg", "png"):
            path.with_suffix("." + ext).unlink()
    cols, gap = [[0, []], [0, []]], 16
    for svg in sorted(panels, key=lambda x: -size(x)[1]):
        col = min(cols, key=lambda c: c[0])
        col[1].append((col[0], svg))
        col[0] += size(svg)[1] + gap
    widths = [max(size(svg)[0] for _, svg in c[1]) for c in cols]
    w, h, x, body = sum(widths) + gap, max(c[0] for c in cols), 0, []
    for width, (_, items) in zip(widths, cols):
        for y, svg in items:
            pw, ph = size(svg)
            svg = svg[svg.index("<svg"):]
            body.append(re.sub(r'<svg width="[^"]*" height="[^"]*"',
                               f'<svg x="{x + (width - pw) / 2}" y="{y}" width="{pw}" height="{ph}"', svg, count=1))
        x += width + gap
    return (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
            f'viewBox="0 0 {w} {h}">' + "".join(body) + "</svg>")


OUT.mkdir(exist_ok=True)
(OUT / "erd-0-tong-the.svg").write_text(overview(), encoding="utf-8")
(OUT / "erd-0-tong-the.dot").unlink(missing_ok=True)
render(OUT / "erd-0-tong-the.svg")
for i, group in enumerate(GROUPS, 1):
    path = OUT / f"erd-{i}-{group[0]}.dot"
    best = {}
    for rankdir in ("LR", "TB"):
        path.write_text(diagram(group, True, rankdir), encoding="utf-8")
        render(path)
        best[rankdir] = scale(path.with_suffix(".svg"))
    rankdir = max(best, key=best.get)
    path.write_text(diagram(group, True, rankdir), encoding="utf-8")
    render(path)
    print(path.stem, rankdir, "scale", round(best[rankdir], 2))
fks = [(t, f["ref"]) for t in T for f in T[t]["fks"]]
inner = sum(GROUP_OF[a] == GROUP_OF[b] for a, b in fks)
print(len(T), "bảng,", len(fks), "khoá ngoại:", inner, "vẽ đường,", len(fks) - inner, "ghi chữ")
assert len(fks) == 107
