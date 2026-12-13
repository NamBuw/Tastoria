"""Build the combined English ML report (Word) from ``report_en.md``.

Only the cover artwork (frame, logo) is reused from ``report/Bao-cao-Mobile-App-Tastoria.docx``; everything after the
cover is removed and rebuilt here in the layout of a LaTeX course report (chapter openers, running headers, booktabs
tables, numbered equations). ``{rule:path}`` placeholders are filled from the Module B rule-baseline result file.

    python report/ml/build_docx.py            # -> report/Tastoria-ML-Report-Group1.docx
"""

from __future__ import annotations

import copy
import json
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor, Twips
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
SRC = HERE / "report_en.md"
COVER = REPO / "report" / "Bao-cao-Mobile-App-Tastoria.docx"
OUT = REPO / "report" / "Tastoria-ML-Report-Group1.docx"
RULE = REPO / "data" / "processed" / "pantry_match" / "rule_baseline.json"

FONT, MONO = "Times New Roman", "Consolas"
TEXT_W = 9071  # twips between margins (A4, 3 cm left, 2 cm right)
RUNNING = "Machine Learning Report – PTIT"
GREY = RGBColor(0x55, 0x55, 0x55)
M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'

REFS = {
    "trattner2017": "C. Trattner and D. Elsweiler, “Food recommender systems: Important contributions, challenges and future research directions,” arXiv:1711.02760, 2017.",
    "majumder2019": "B. P. Majumder, S. Li, J. Ni and J. McAuley, “Generating personalized recipes from historical user preferences,” in Proc. EMNLP-IJCNLP, 2019, pp. 5976–5982.",
    "kuznetsova2020": "A. Kuznetsova et al., “The Open Images Dataset V4,” International Journal of Computer Vision, vol. 128, no. 7, pp. 1956–1981, 2020.",
    "gupta2019": "A. Gupta, P. Dollár and R. Girshick, “LVIS: A dataset for large vocabulary instance segmentation,” in Proc. CVPR, 2019, pp. 5356–5364.",
    "fct2007": "National Institute of Nutrition, Ministry of Health, Vietnamese Food Composition Table (FCT 2007). Hanoi: Medical Publishing House, 2007.",
    "meng2020": "Z. Meng, R. McCreadie, C. Macdonald and I. Ounis, “Exploring data splitting strategies for the evaluation of recommendation models,” in Proc. ACM RecSys, 2020, pp. 681–686.",
    "krichene2020": "W. Krichene and S. Rendle, “On sampled metrics for item recommendation,” in Proc. ACM SIGKDD, 2020, pp. 1748–1757.",
    "efron1993": "B. Efron and R. J. Tibshirani, An Introduction to the Bootstrap. New York: Chapman & Hall, 1993.",
    "wilson1927": "E. B. Wilson, “Probable inference, the law of succession, and statistical inference,” Journal of the American Statistical Association, vol. 22, no. 158, pp. 209–212, 1927.",
    "schuirmann1987": "D. J. Schuirmann, “A comparison of the two one-sided tests procedure and the power approach for assessing the equivalence of average bioavailability,” Journal of Pharmacokinetics and Biopharmaceutics, vol. 15, no. 6, pp. 657–680, 1987.",
    "wang2023": "Y. Wang et al., “Do low-light image enhancements actually help deep object detectors?,” Computer Vision and Image Understanding, vol. 232, 103698, 2023.",
    "liu2022convnext": "Z. Liu, H. Mao, C.-Y. Wu, C. Feichtenhofer, T. Darrell and S. Xie, “A ConvNet for the 2020s,” in Proc. CVPR, 2022, pp. 11976–11986.",
    "guo2017": "C. Guo, G. Pleiss, Y. Sun and K. Q. Weinberger, “On calibration of modern neural networks,” in Proc. ICML, PMLR 70, 2017, pp. 1321–1330.",
    "picek2022": "L. Picek et al., “Danish Fungi 2020 – Not just another image recognition dataset,” in Proc. WACV, 2022, pp. 1525–1535.",
    "liu2020energy": "W. Liu, X. Wang, J. Owens and Y. Li, “Energy-based out-of-distribution detection,” in Advances in NeurIPS, vol. 33, 2020, pp. 21464–21475.",
    "cao2020": "W. Cao, V. Mirjalili and S. Raschka, “Rank consistent ordinal regression for neural networks with application to age estimation,” Pattern Recognition Letters, vol. 140, pp. 325–331, 2020.",
    "tschannen2025": "M. Tschannen et al., “SigLIP 2: Multilingual vision-language encoders with improved semantic understanding, localization, and dense features,” arXiv:2502.14786, 2025.",
    "angelopoulos2021": "A. N. Angelopoulos, S. Bates, J. Malik and M. I. Jordan, “Uncertainty sets for image classifiers using conformal prediction,” in Proc. ICLR, 2021.",
    "thames2021": "Q. Thames et al., “Nutrition5k: Towards automatic nutritional understanding of generic food,” in Proc. CVPR, 2021, pp. 8903–8911.",
    "peng2024": "Y. Peng et al., “D-FINE: Redefine regression task in DETRs as fine-grained distribution refinement,” arXiv:2410.13842, 2024.",
    "rendle2009": "S. Rendle, C. Freudenthaler, Z. Gantner and L. Schmidt-Thieme, “BPR: Bayesian personalized ranking from implicit feedback,” in Proc. UAI, 2009, pp. 452–461.",
    "steck2019": "H. Steck, “Embarrassingly shallow autoencoders for sparse data,” in Proc. The Web Conference (WWW), 2019, pp. 3251–3257.",
    "mikolov2013": "T. Mikolov, I. Sutskever, K. Chen, G. S. Corrado and J. Dean, “Distributed representations of words and phrases and their compositionality,” in Advances in NeurIPS, vol. 26, 2013.",
    "perron2024": "L. Perron and F. Didier, “CP-SAT,” Google OR-Tools, 2024. [Online]. Available: https://developers.google.com/optimization",
    "sparck1972": "K. Spärck Jones, “A statistical interpretation of term specificity and its application in retrieval,” Journal of Documentation, vol. 28, no. 1, pp. 11–21, 1972.",
    "liu2009ltr": "T.-Y. Liu, “Learning to rank for information retrieval,” Foundations and Trends in Information Retrieval, vol. 3, no. 3, pp. 225–331, 2009.",
    "liu1989": "D. C. Liu and J. Nocedal, “On the limited memory BFGS method for large scale optimization,” Mathematical Programming, vol. 45, pp. 503–528, 1989.",
    "breiman2001": "L. Breiman, “Random forests,” Machine Learning, vol. 45, pp. 5–32, 2001.",
    "ke2017": "G. Ke et al., “LightGBM: A highly efficient gradient boosting decision tree,” in Advances in NeurIPS, vol. 30, 2017.",
    "chen2016": "T. Chen and C. Guestrin, “XGBoost: A scalable tree boosting system,” in Proc. ACM SIGKDD, 2016, pp. 785–794.",
    "kingma2015": "D. P. Kingma and J. Ba, “Adam: A method for stochastic optimization,” in Proc. ICLR, 2015.",
    "pedregosa2011": "F. Pedregosa et al., “Scikit-learn: Machine learning in Python,” Journal of Machine Learning Research, vol. 12, pp. 2825–2830, 2011.",
    "voorhees1999": "E. M. Voorhees, “The TREC-8 question answering track report,” in Proc. TREC-8, 1999, pp. 77–82.",
    "lewis2020": "P. Lewis et al., “Retrieval-augmented generation for knowledge-intensive NLP tasks,” in Advances in NeurIPS, vol. 33, 2020.",
    "yao2023": "S. Yao et al., “ReAct: Synergizing reasoning and acting in language models,” in Proc. ICLR, 2023.",
    "schick2023": "T. Schick et al., “Toolformer: Language models can teach themselves to use tools,” in Advances in NeurIPS, vol. 36, 2023.",
    "clopper1934": "C. J. Clopper and E. S. Pearson, “The use of confidence or fiducial limits illustrated in the case of the binomial,” Biometrika, vol. 26, no. 4, pp. 404–413, 1934.",
    "nvidia_kv": "NVIDIA, “KV cache reuse,” NIM for LLMs documentation, version 1.13.0. [Online]. Available: https://docs.nvidia.com/nim/large-language-models/1.13.0/kv-cache-reuse.html",
}


# ------------------------------------------------------------------ equations: small LaTeX subset -> Word OMML

SYM = {"alpha": "α", "beta": "β", "gamma": "γ", "lambda": "λ", "mu": "μ", "sigma": "σ", "sum": "∑", "in": "∈",
       "cdot": "·", "ln": "ln", "exp": "exp", "max": "max", "le": "≤", "ge": "≥", "mid": "|", "log": "log"}  # fmt: skip


def _esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _run(t, plain=False):
    pr = '<m:rPr><m:sty m:val="p"/></m:rPr>' if plain else ""
    fonts = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>'
    return f'<m:r>{pr}{fonts}<m:t xml:space="preserve">{_esc(t)}</m:t></m:r>'


def omml(tex: str) -> str:
    toks = re.findall(r"\\[a-zA-Z]+|[{}_^]|[^\\{}_^\s]|\s+", tex)
    pos = 0

    def group():
        nonlocal pos
        while toks[pos].isspace():
            pos += 1
        if toks[pos] == "{":
            pos += 1
            out = seq("}")
            pos += 1
            return out
        return atom()

    def raw_group():
        nonlocal pos
        assert toks[pos] == "{"
        pos += 1
        buf = ""
        while toks[pos] != "}":
            buf += toks[pos]
            pos += 1
        pos += 1
        return buf

    def atom():
        nonlocal pos
        t = toks[pos]
        pos += 1
        if t == "\\frac":
            a, b = group(), group()
            return f"<m:f><m:num>{a}</m:num><m:den>{b}</m:den></m:f>"
        if t == "\\text":
            return _run(raw_group(), plain=True)
        if t.startswith("\\"):
            name = t[1:]
            op = name in ("ln", "exp", "max", "log")
            return _run(SYM[name] + ("\u2009" if op else ""), plain=op)
        if t == "{":
            out = seq("}")
            pos += 1
            return out
        if t in "+=−·≤≥|∈":
            return _run(f" {t} ")
        return _run(t if not t.isspace() else "")

    def seq(end=None):
        nonlocal pos
        out = ""
        while pos < len(toks) and toks[pos] != end:
            if toks[pos].isspace():
                pos += 1
                continue
            base = atom()
            sub = sup = None
            while pos < len(toks) and toks[pos] in "_^":
                k = toks[pos]
                pos += 1
                g = group()
                sub, sup = (g, sup) if k == "_" else (sub, g)
            if "∑" in base and base.count("<m:r>") == 1:
                pr = '<m:naryPr><m:chr m:val="∑"/><m:limLoc m:val="undOvr"/>' + (
                    "" if sup else '<m:supHide m:val="1"/>') + "</m:naryPr>"
                # everything up to the next top-level + or − belongs to the sum
                body = ""
                while pos < len(toks) and toks[pos] != end and toks[pos] not in ("+", "−", ")"):
                    if toks[pos].isspace():
                        pos += 1
                        continue
                    b = atom()
                    if pos < len(toks) and toks[pos] == "_":
                        pos += 1
                        b = f"<m:sSub><m:e>{b}</m:e><m:sub>{group()}</m:sub></m:sSub>"
                    body += b
                base = f"<m:nary>{pr}<m:sub>{sub or ''}</m:sub><m:sup>{sup or ''}</m:sup><m:e>{body}</m:e></m:nary>"
            elif sub and sup:
                base = f"<m:sSubSup><m:e>{base}</m:e><m:sub>{sub}</m:sub><m:sup>{sup}</m:sup></m:sSubSup>"
            elif sub:
                base = f"<m:sSub><m:e>{base}</m:e><m:sub>{sub}</m:sub></m:sSub>"
            elif sup:
                base = f"<m:sSup><m:e>{base}</m:e><m:sup>{sup}</m:sup></m:sSup>"
            out += base
        return out

    return f"<m:oMath {M} {nsdecls('w')}>{seq()}</m:oMath>"


# ------------------------------------------------------------------ markdown-like source


def fill_rules(text: str) -> str:
    """``{rule:test.test.lr.mrr|3}`` mean, ``...|pm`` mean ± sd, ``...|ci`` confidence interval, ``...|+3`` signed."""
    data = json.loads(RULE.read_text(encoding="utf-8"))

    def sub(m):
        path, _, fmt = m.group(1).partition("|")
        v = data
        for k in path.split("."):
            v = v[int(k)] if isinstance(v, list) else v[k]
        if fmt == "pm":
            return f"{v[0]:.3f} ± {v[1]:.3f}"
        if fmt == "ci":
            return f"[{v['ci95_low']:.3f}, {v['ci95_high']:.3f}]".replace("-", "−")
        if isinstance(v, dict):
            v = v["mean_diff"]
        if isinstance(v, list):
            v = v[0]
        if fmt == "abs":
            return f"{abs(v):.3f}"
        if fmt == "g":
            return f"{v:g}"
        return (f"{v:+.3f}" if fmt.startswith("+") else f"{v:.3f}").replace("-", "−")

    return re.sub(r"\{rule:([^}]+)\}", sub, text)


def parse(text: str) -> list[tuple]:
    blocks: list[tuple] = []
    lines = text.splitlines()
    i = 0
    para: list[str] = []

    def flush():
        if para:
            blocks.append(("p", " ".join(x.strip() for x in para)))
            para.clear()

    while i < len(lines):
        ln = lines[i].rstrip()
        i += 1
        if not ln.strip():
            flush()
        elif ln.startswith("@"):
            flush()
            kw, _, rest = ln.partition(" ")
            blocks.append((kw[1:], rest.strip()))
        elif m := re.match(r"^(#{1,3}) (.*)$", ln):
            flush()
            blocks.append((f"h{len(m[1])}", m[2].strip()))
        elif m := re.match(r"^TABLE\[([\w-]+)((?: [\w=.,-]+)*)\]: (.*)$", ln):
            flush()
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append(lines[i].rstrip())
                i += 1
            opts = dict(o.split("=") for o in m[2].split())
            blocks.append(("table", m[1], m[3], rows, opts))
        elif m := re.match(r"^FIG\[([\w-]+)(?: w=([\d.]+))?\]: (.+?) \| (.*)$", ln):
            flush()
            blocks.append(("fig", m[1], m[3].strip(), m[4].strip(), float(m[2] or 6.28)))
        elif m := re.match(r"^EQ\[([\w-]+)\]: (.*)$", ln):
            flush()
            blocks.append(("eq", m[1], m[2].strip()))
        elif m := re.match(r"^(\d+\.|-) (.*)$", ln):
            flush()
            blocks.append(("li", m[1], m[2]))
        else:
            para.append(ln)
    flush()
    return blocks


# ------------------------------------------------------------------ docx helpers


def clear(p):
    for el in list(p._p):
        if el.tag != qn("w:pPr"):
            p._p.remove(el)


def border(p, edge="bottom", sz=6, space=1, color="000000"):
    """Paragraph rule; pBdr must precede spacing/jc in pPr, so insert right after the style/keep elements."""
    pPr = p._p.get_or_add_pPr()
    bd = parse_xml(
        f'<w:pBdr {nsdecls("w")}><w:{edge} w:val="single" w:sz="{sz}" w:space="{space}" w:color="{color}"/></w:pBdr>'
    )
    before = {qn(f"w:{t}") for t in ("pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl",
                                     "numPr", "suppressLineNumbers")}  # fmt: skip
    idx = 0
    for k, el in enumerate(pPr):
        if el.tag in before:
            idx = k + 1
    pPr.insert(idx, bd)


def field(p, instr: str, shown: str = "", size=None):
    def add(el):
        r = p.add_run()
        if size:
            r.font.size = Pt(size)
        r._r.append(el)

    def fc(t):
        el = OxmlElement("w:fldChar")
        el.set(qn("w:fldCharType"), t)
        return el

    add(fc("begin"))
    it = OxmlElement("w:instrText")
    it.set(qn("xml:space"), "preserve")
    it.text = f" {instr} "
    add(it)
    add(fc("separate"))
    r = p.add_run(shown)
    if size:
        r.font.size = Pt(size)
    add(fc("end"))


def page_numbers(sec, fmt, start):
    sp = sec._sectPr
    for el in sp.findall(qn("w:pgNumType")):
        sp.remove(el)
    el = OxmlElement("w:pgNumType")
    el.set(qn("w:fmt"), fmt)
    if start is not None:
        el.set(qn("w:start"), str(start))
    for tag in ("cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter", "docGrid"):
        nxt = sp.find(qn(f"w:{tag}"))
        if nxt is not None:
            nxt.addprevious(el)
            return
    sp.append(el)


def set_fonts(style):
    f = style.element.get_or_add_rPr().get_or_add_rFonts()
    for k in list(f.attrib):
        del f.attrib[k]
    for a in ("ascii", "hAnsi", "cs", "eastAsia"):
        f.set(qn(f"w:{a}"), FONT)


class Builder:
    def __init__(self):
        self.doc = Document(COVER)
        self.labels: dict[str, str] = {}
        self.cites: list[str] = []
        self.chapter = self.h2 = self.h3 = self.eq_n = 0
        self.after_heading = False

    # ---------- cover
    def cover(self):
        d, body = self.doc, self.doc.element.body
        kids = list(body.iterchildren())
        frame = copy.deepcopy(kids[0])  # paragraph that carries the anchored full-page artwork
        for el in kids:
            if el.tag != qn("w:sectPr"):
                body.remove(el)
        body.insert(0, frame)
        first = Paragraph(frame, d._body)
        for r in list(first.runs):
            if not r._r.findall(".//" + qn("w:drawing")) and not r._r.findall(".//" + qn("w:pict")):
                r._r.getparent().remove(r._r)
        pf = first.paragraph_format
        first.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pf.space_before, pf.space_after, pf.line_spacing = Pt(22), Pt(4), 1.15

        def line(text, size, before=0, after=4, bold=True, p=None):
            p = p or d.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            q = p.paragraph_format
            q.space_before, q.space_after, q.line_spacing = Pt(before), Pt(after), 1.15
            q.first_line_indent = Twips(0)
            r = p.add_run(text)
            r.bold, r.font.size, r.font.name = bold, Pt(size), FONT
            return p

        line("MINISTRY OF SCIENCE AND TECHNOLOGY", 13, before=22, p=first)
        line("POSTS AND TELECOMMUNICATIONS INSTITUTE OF TECHNOLOGY", 13)
        line("FACULTY OF INFORMATION TECHNOLOGY 1", 13)
        line("FINAL COURSE REPORT", 20, before=self.logo_gap, after=8)
        line("MACHINE LEARNING", 20, after=22)
        line("Topic:", 14, after=6)
        line("Tastoria: Food Recognition, Dish Recommendation and a", 14)
        line("Health-Constrained Kitchen Assistant for Vietnamese Family Meals", 14, after=22)
        line("Supervisor: Dr. Nguyễn Xuân Đức", 13, after=6)
        line("Class / Group: E23TTNT01 – Group 01", 13, after=12)
        rows = [["No.", "Student Name", "Student ID"], ["1", "Lê Duy Anh", "B23DCCN026"],
                ["2", "Nguyễn Trung Nam", "B23DCVT299"], ["3", "Phan Nguyễn Việt Dũng", "B23DCCN210"]]  # fmt: skip
        self.raw_table(rows, [700, 3000, 1900], size=12.5, grid=True, align=["c", "l", "c"])
        line("HANOI, 12/2026", 13, before=26)

    logo_gap = 196

    # ---------- styles
    def styles(self):
        st = self.doc.styles
        n = st["Normal"]
        set_fonts(n)
        n.font.size = Pt(12)
        pf = n.paragraph_format
        pf.space_before, pf.space_after, pf.line_spacing = Pt(0), Pt(5), 1.15
        rpr = n.element.get_or_add_rPr()
        for el in rpr.findall(qn("w:lang")):
            rpr.remove(el)
        lang = OxmlElement("w:lang")
        for a in ("val", "eastAsia"):
            lang.set(qn(f"w:{a}"), "en-US")
        rpr.append(lang)
        for name, size, before, after in (("Heading 1", 16, 0, 16), ("Heading 2", 13, 15, 6), ("Heading 3", 12, 11, 5)):
            h = st[name]
            set_fonts(h)
            h.font.size, h.font.bold, h.font.italic = Pt(size), True, False
            h.font.color.rgb = RGBColor(0, 0, 0)
            h.font.all_caps = False
            ppr = h.element.get_or_add_pPr()
            for t in ("numPr", "pBdr", "ind"):
                for el in ppr.findall(qn(f"w:{t}")):
                    ppr.remove(el)
            q = h.paragraph_format
            q.space_before, q.space_after, q.line_spacing = Pt(before), Pt(after), 1.1
            q.keep_with_next, q.page_break_before, q.alignment = True, False, WD_ALIGN_PARAGRAPH.LEFT
        have = {s.name for s in st}
        for name in ("Table Caption", "Figure Caption"):
            c = st[name] if name in have else st.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
            c.base_style = n
            c.font.size = Pt(10.5)
            q = c.paragraph_format
            q.line_spacing = 1.05
            q.keep_with_next = name == "Table Caption"
            q.space_before, q.space_after = (Pt(11), Pt(5)) if name == "Table Caption" else (Pt(5), Pt(12))
        for lvl, (left, size, before) in enumerate(((0, 12, 8), (360, 11.5, 1), (900, 11.5, 1), (0, 11, 2)), 1):
            t = st[f"toc {lvl}"]
            set_fonts(t)
            t.font.size, t.font.bold, t.font.italic, t.font.all_caps = Pt(size), lvl == 1, False, False
            ppr = t.element.get_or_add_pPr()
            for el in ppr.findall(qn("w:tabs")):
                ppr.remove(el)
            q = t.paragraph_format
            q.left_indent, q.first_line_indent = Twips(left), Twips(0)
            q.space_before, q.space_after, q.line_spacing = Pt(before), Pt(2), 1.05

    # ---------- sections
    def section(self, header: str | None, fmt: str, start=None):
        sec = self.doc.add_section(WD_SECTION.NEW_PAGE)
        sec.different_first_page_header_footer = True  # opener page: no running header
        for part in (sec.header, sec.footer, sec.first_page_header, sec.first_page_footer):
            part.is_linked_to_previous = False
            for p in part.paragraphs:
                clear(p)
        hp = sec.header.paragraphs[0]
        hp.paragraph_format.tab_stops.clear_all()
        hp.paragraph_format.tab_stops.add_tab_stop(Twips(TEXT_W), WD_TAB_ALIGNMENT.RIGHT)
        hp.paragraph_format.first_line_indent = Twips(0)
        hp.paragraph_format.space_after = Pt(10)
        for t, it in ((re.sub(r' \(Clusters? [^)]*\)', '', header).upper(), True), ("\t" + RUNNING, False)):
            r = hp.add_run(t)
            r.font.size, r.font.italic, r.font.color.rgb = Pt(9), it, GREY
        border(hp, sz=4, space=6, color="B8C0CC")
        for f in (sec.footer, sec.first_page_footer):
            fp = f.paragraphs[0]
            fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            field(fp, "PAGE", "1", size=10.5)
        page_numbers(sec, fmt, start)

    # ---------- text
    def resolve(self, text: str) -> str:
        def ref(m):
            if m[1] == "cite":
                if m[2] not in self.cites:
                    self.cites.append(m[2])
                return f"[{self.cites.index(m[2]) + 1}]"
            return self.labels[f"{m[1]}:{m[2]}"]

        text = re.sub(r"\} \{cite:", "}{cite:", text)
        text = re.sub(r"\{(cite|tab|fig|eq):([\w-]+)\}", ref, text)
        text = re.sub(r'(^|[\s(\[/*])"', r"\1“", text.replace("][", "], [")).replace('"', "”").replace("'", "’")
        # snake_case identifiers and file names in code font
        text = re.sub(r"(?<![\w`/.-])((?:[\w-]+[./])*[A-Za-z]\w*_[\w./-]*\w)", r"`\1`", text)
        return re.sub(r"(?<!\w)([\w′]{1,2}) ([=≤≥]) (?=[\d−+])", "\\1\u00a0\\2\u00a0", text)

    def runs(self, p, text, size=None, bold=False, italic=False):
        for part in re.split(r"(\*\*.+?\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*\*)", self.resolve(text)):
            if not part:
                continue
            b, i, mono = bold, italic, False
            if part.startswith("**") and part.endswith("**") and len(part) > 4:
                part, b = part[2:-2], True
            elif part.startswith("`") and part.endswith("`"):
                part, mono = part[1:-1], True
            elif part.startswith("*") and part.endswith("*") and len(part) > 2:
                part, i = part[1:-1], not italic
            for k, piece in enumerate(re.split(r"_\{([^}]+)\}", part)):  # x_{sub} inside running text
                if not piece:
                    continue
                r = p.add_run(piece)
                r.bold, r.italic = b or None, i or None
                if k % 2:
                    r.font.subscript = True
                if mono:
                    r.font.name = MONO
                if size or mono:
                    r.font.size = Pt((size or 12) - (1.5 if mono else 0))

    def para(self, text):
        p = self.doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.first_line_indent = Twips(0 if text.startswith("**Keywords") else 400)
        self.runs(p, text)

    def item(self, mark, text):
        p = self.doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        q = p.paragraph_format
        q.left_indent, q.first_line_indent, q.space_after = Twips(740), Twips(-400), Pt(4)
        q.tab_stops.add_tab_stop(Twips(740))
        p.add_run(("•" if mark == "-" else mark) + "\t")
        self.runs(p, text)

    def equation(self, key, tex):
        p = self.doc.add_paragraph()
        q = p.paragraph_format
        q.space_before, q.space_after = Pt(5), Pt(9)
        from docx.enum.text import WD_TAB_ALIGNMENT as T

        q.tab_stops.add_tab_stop(Twips(TEXT_W // 2), T.CENTER)
        q.tab_stops.add_tab_stop(Twips(TEXT_W), T.RIGHT)
        p.add_run("\t")
        p._p.append(parse_xml(omml(tex)))
        p.add_run("\t(" + self.labels[f"eq:{key}"].split()[-1] + ")")

    def heading(self, level, text, number=None, eyebrow=None):
        p = self.doc.add_paragraph(style=f"Heading {level}")
        if level == 1:
            if eyebrow:
                p.paragraph_format.space_before = Pt(14)
                r = p.add_run(eyebrow)
                r.font.size = Pt(13)
                r.add_break()
            p.add_run(text.upper())
            border(p, sz=8, space=6)
        else:
            p.add_run(f"{number}  {text}")
        return p

    # ---------- tables
    def raw_table(self, rows, widths, size=10.0, grid=False, align=None, header_rule=True, groups=()):
        """Booktabs table written with elements in schema order."""
        total = sum(widths)
        g = "".join(f'<w:gridCol w:w="{w}"/>' for w in widths)
        if grid:
            edges = "".join(f'<w:{e} w:val="single" w:sz="4" w:space="0" w:color="808080"/>'
                            for e in ("top", "left", "bottom", "right", "insideH", "insideV"))  # fmt: skip
        else:
            edges = ('<w:top w:val="single" w:sz="10" w:space="0" w:color="000000"/>'
                     '<w:bottom w:val="single" w:sz="10" w:space="0" w:color="000000"/>')  # fmt: skip
        tbl = parse_xml(
            f'<w:tbl {nsdecls("w")}><w:tblPr><w:tblW w:w="{total}" w:type="dxa"/><w:jc w:val="center"/>'
            f'<w:tblBorders>{edges}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'
            '<w:top w:w="35" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="35" w:type="dxa"/>'
            f'<w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>{g}</w:tblGrid>'
            + "".join(
                '<w:tr><w:trPr><w:cantSplit/>' + ("<w:tblHeader/>" if i == 0 else "") + "</w:trPr>"
                + "".join(
                    f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/>'
                    + ('<w:tcBorders><w:bottom w:val="single" w:sz="5" w:space="0" w:color="000000"/></w:tcBorders>'
                       if i == 0 and not grid else
                       '<w:tcBorders><w:top w:val="single" w:sz="3" w:space="0" w:color="999999"/></w:tcBorders>'
                       if i in groups else "")
                    + f'<w:vAlign w:val="{"bottom" if i == 0 else "top"}"/></w:tcPr><w:p/></w:tc>'
                    for w in widths)
                + "</w:tr>"
                for i in range(len(rows)))
            + "</w:tbl>"
        )  # fmt: skip
        self.doc.element.body.insert_element_before(tbl, "w:sectPr")
        t = Table(tbl, self.doc._body)
        for i, row in enumerate(rows):
            for j, (cell, txt) in enumerate(zip(t.rows[i].cells, row, strict=True)):
                p = cell.paragraphs[0]
                q = p.paragraph_format
                q.space_after, q.line_spacing = Pt(0), 1.0
                a = (align or ["l"] * len(row))[j]
                p.alignment = {"l": WD_ALIGN_PARAGRAPH.LEFT, "c": WD_ALIGN_PARAGRAPH.CENTER}[a]
                # keep short tables on one page, and at least the first two rows with the caption
                if i < len(rows) - 1 and (len(rows) <= 9 or i < 2 or i == len(rows) - 2):
                    q.keep_with_next = True
                self.runs(p, txt, size=size, bold=i == 0)
        return t

    def table(self, key, caption, rows, opts):
        cp = self.doc.add_paragraph(style="Table Caption")
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER if len(caption) < 85 else WD_ALIGN_PARAGRAPH.JUSTIFY
        cp.add_run(self.labels[f"tab:{key}"] + ". ").bold = True
        self.runs(cp, caption, italic=True)
        cells = [[c.strip() for c in re.split(r"(?<!\\)\|", r.strip()[1:-1])] for r in rows]
        ncol = len(cells[0])
        assert all(len(r) == ncol for r in cells), (key, [len(r) for r in cells])
        plain = [[re.sub(r"[*`]|_\{|\}", "", self.resolve(c)) for c in r] for r in cells]
        size = float(opts.get("size", 10 if ncol <= 5 else 9.5 if ncol <= 7 else 9))
        if "w" in opts:
            w = [float(x) for x in opts["w"].split(",")]
            assert len(w) == ncol, key
            widths = [int(TEXT_W * x / sum(w)) for x in w]
        else:
            # every column fits its longest word; the remaining width goes to the columns with the most text
            def wide(t, bold):
                if "_" in t and " " not in t:  # shown in the code font
                    return len(t) * 0.56 * (size - 1.5) * 20 + 170
                return sum(0.30 if c in "il.,:;|/'[]() " else 0.80 if c in "mwMW@%" else 0.68 if c.isupper() else 0.5
                           for c in t) * size * 20 * (1.07 if bold else 1) + 165  # fmt: skip

            def words(c):
                return re.split(r"(?<!±) (?!±)", c)  # keep "0.482 ± 0.011" on one line

            low = [max(wide(x, i == 0 or "**" in cells[i][j]) for i, r in enumerate(plain) for x in words(r[j]))
                   for j in range(ncol)]  # fmt: skip
            want = [max(wide(r[j], i == 0) for i, r in enumerate(plain)) for j in range(ncol)]
            if sum(low) >= TEXT_W:
                widths = [int(TEXT_W * x / sum(low)) for x in low]
            else:
                extra = [max(0.0, min(b, 5200) - a) ** 0.8 for a, b in zip(low, want, strict=True)]
                spare = TEXT_W - sum(low)
                widths = [int(a + spare * e / (sum(extra) or 1)) for a, e in zip(low, extra, strict=True)]
                if not sum(extra):
                    widths = [int(a + spare / ncol) for a in low]
        num = re.compile(r"^[-−+–\d.,%±×<≤≥/ ()kgMBsmx²→:]*$")
        align = [
            "c" if j and all(num.match(r[j]) or len(r[j]) <= 9 for r in plain[1:]) else "l" for j in range(ncol)
        ]
        groups = [i for i in range(2, len(cells)) if cells[i][0]] if any(not r[0] for r in cells[2:]) else ()
        self.raw_table(cells, widths, size=size, align=align, groups=groups)
        sp = self.doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(0)
        sp.paragraph_format.line_spacing = Pt(9)  # exact, so it never opens a page of its own

    def figure(self, key, path, caption, max_w=6.28):
        w, h = Image.open(HERE / path).size
        width = min(max_w, 7.6 * w / h)
        p = self.doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(0)
        pic = p.add_run().add_picture(str(HERE / path), width=Inches(width))
        pic._inline.docPr.set("descr", self.resolve(re.sub(r"\*", "", caption)))
        cp = self.doc.add_paragraph(style="Figure Caption")
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER if len(caption) < 85 else WD_ALIGN_PARAGRAPH.JUSTIFY
        cp.add_run(self.labels[f"fig:{key}"] + ". ").bold = True
        self.runs(cp, caption, italic=True)

    # ---------- build
    def number(self, blocks):
        ch, n = "", {"table": 0, "fig": 0, "eq": 0}
        chapters = 0
        for b in blocks:
            if b[0] in ("h1", "APPENDIX"):
                chapters += b[0] == "h1"
                ch = f"{chapters}." if b[0] == "h1" else "A."
                n = dict.fromkeys(n, 0)
            elif b[0] in n:
                n[b[0]] += 1
                name, k = {"table": ("Table", "tab"), "fig": ("Figure", "fig"), "eq": ("Eq.", "eq")}[b[0]]
                assert f"{k}:{b[1]}" not in self.labels, b[1]
                self.labels[f"{k}:{b[1]}"] = f"{name} {ch}{n[b[0]]}"

    def build(self):
        blocks = parse(fill_rules(SRC.read_text(encoding="utf-8")))
        self.number(blocks)
        self.styles()
        self.cover()
        sec0 = self.doc.sections[0]
        for part in (sec0.header, sec0.footer):
            part.is_linked_to_previous = False
            for p in part.paragraphs:
                clear(p)
        first = True
        for b in blocks:
            kind = b[0]
            if kind in ("FRONT", "TOC", "LOT", "LOF"):
                title = {"TOC": "Table of Contents", "LOT": "List of Tables", "LOF": "List of Figures"}.get(kind, b[1])
                self.section(title, "lowerRoman", 1 if first else None)
                first = False
                self.heading(1, title)
                instr = {"TOC": 'TOC \\o "1-3" \\h \\z', "LOT": 'TOC \\h \\z \\t "Table Caption,4"',
                         "LOF": 'TOC \\h \\z \\t "Figure Caption,4"'}.get(kind)  # fmt: skip
                if instr:
                    field(self.doc.add_paragraph(), instr, "Update this field in Word (F9).")
            elif kind == "h1":
                self.chapter += 1
                self.h2 = self.h3 = 0
                self.section(f"Chapter {self.chapter}. {b[1]}", "decimal", 1 if self.chapter == 1 else None)
                self.heading(1, b[1], eyebrow=f"CHAPTER {self.chapter}.")
            elif kind == "h2":
                self.h2, self.h3 = self.h2 + 1, 0
                self.heading(2, b[1], f"{self.chapter}.{self.h2}.")
            elif kind == "h3":
                self.h3 += 1
                self.heading(3, b[1], f"{self.chapter}.{self.h2}.{self.h3}.")
            elif kind == "p":
                self.para(b[1])
            elif kind == "li":
                self.item(b[1], b[2])
            elif kind == "eq":
                self.equation(b[1], b[2])
            elif kind == "table":
                self.table(*b[1:])
            elif kind == "fig":
                self.figure(*b[1:])
            elif kind == "REFERENCES":
                self.section("References", "decimal")
                self.heading(1, "References")
                for i, key in enumerate(self.cites, 1):
                    p = self.doc.add_paragraph()
                    q = p.paragraph_format
                    q.left_indent, q.first_line_indent, q.space_after = Twips(560), Twips(-560), Pt(5)
                    q.tab_stops.add_tab_stop(Twips(560))
                    r = p.add_run(f"[{i}]\t{REFS[key]}")
                    r.font.size = Pt(11)
                n_refs = len(self.cites)
            elif kind == "APPENDIX":
                self.section("Appendix A. " + b[1], "decimal")
                self.heading(1, b[1], eyebrow="APPENDIX A.")
            else:
                raise ValueError(kind)
        assert len(self.cites) == n_refs, "citation after the reference list"
        cp = self.doc.core_properties
        cp.title = "Tastoria: Food Recognition, Dish Recommendation and a Health-Constrained Kitchen Assistant"
        cp.author, cp.last_modified_by = "Group 1, E23TTNT01", "Group 1, E23TTNT01"
        cp.subject, cp.keywords, cp.comments, cp.language = "Machine Learning final course report", "", "", "en-US"
        self.doc.save(OUT)
        print(f"saved {OUT.name}: {n_refs} references, {len(self.labels)} labels; "
              f"unused refs: {sorted(set(REFS) - set(self.cites))}")  # fmt: skip


if __name__ == "__main__":
    Builder().build()
