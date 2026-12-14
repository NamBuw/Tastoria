// Slide thuyết trình (tiếng Việt) cho báo cáo học máy Tastoria.
//   node report/ml/slides/build_slides.js     (cần: npm install pptxgenjs; đặt APPLY_THEME để ghi màu chủ đề vào file)
const path = require("path");
const PptxGenJS = require("pptxgenjs");
const IMG = (f) => path.join(__dirname, "img", f);
const OUT = path.join(__dirname, "..", "..", "Tastoria-ML-Slides-Group1.pptx");

const THEME = {
  name: "Tastoria",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "2A211B", lt1: "FFFFFF", dk2: "7A1F2B", lt2: "F6F1EC",
    accent1: "B63922", accent2: "2D6A3E", accent3: "2F5597", accent4: "D9822B", accent5: "C9BEB4", accent6: "64574A",
    hlink: "2F5597", folHlink: "7A1F2B",
  },
};
const HEX = THEME.colors;
const pres = new PptxGenJS();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Tastoria: báo cáo cuối kỳ môn Học máy";
pres.author = "Nhóm 1, E23TTNT01";
const C = pres.SchemeColor;
const INK = C.text1, MAROON = C.text2, WHITE = C.background1, SOFT = C.background2;
const RED = C.accent1, GREEN = C.accent2, BLUE = C.accent3, ORANGE = C.accent4, SAND = C.accent5, MUTED = C.accent6;

const ph = (name, type, x, y, w, h, o) => ({ placeholder: { options: { name, type, x, y, w, h, margin: 0, ...o }, text: "" } });
pres.defineSlideMaster({
  title: "BIA", background: { color: "FFFFFF" },
  objects: [
    { image: { x: 8.33, y: 0, w: 5.0, h: 7.5, path: IMG("table.jpg") } },
    { image: { x: 0.7, y: 0.55, w: 0.85, h: 1.08, path: IMG("ptit.png") } },
    ph("title", "title", 0.7, 2.0, 7.2, 1.75, { fontSize: 36, bold: true, color: MAROON, align: "left", valign: "top" }),
    ph("sub", "body", 0.7, 3.85, 7.2, 0.5, { fontSize: 17, italic: true, color: MUTED, align: "left", valign: "top" }),
  ],
});
pres.defineSlideMaster({
  title: "NOI_DUNG", background: { color: "FFFFFF" },
  objects: [
    { image: { x: 12.18, y: 0.35, w: 0.6, h: 0.763, path: IMG("ptit.png") } },
    ph("kicker", "body", 0.55, 0.38, 6.6, 0.3, { fontSize: 13, bold: true, color: RED, align: "left", valign: "middle" }),
    ph("title", "title", 0.55, 0.7, 11.4, 0.65, { fontSize: 28, bold: true, color: INK, align: "left", valign: "middle" }),
    { text: { text: "PTIT  ·  Học máy  ·  E23TTNT01 – Nhóm 1", options: { x: 0.55, y: 7.02, w: 7, h: 0.28, margin: 0, fontSize: 11, color: MUTED, isTextBox: true } } },
  ],
  slideNumber: { x: 12.18, y: 7.02, w: 0.6, h: 0.28, fontSize: 11, color: MUTED, align: "right" },
});

// ---------- helpers
const txt = (s, t, x, y, w, h, o = {}) =>
  s.addText(t, { x, y, w, h, margin: 0, isTextBox: true, fontSize: 15, color: INK, valign: "top", align: "left", ...o });
const card = (s, x, y, w, h, fill = SOFT, o = {}) =>
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.09, fill: { color: fill }, line: { type: "none" }, ...o });
const box = (s, t, x, y, w, h, fill, color = WHITE, o = {}) =>
  s.addText(t, { x, y, w, h, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08, fill: { color: fill }, color, align: "center", valign: "middle", fontSize: 14, margin: 5, ...o });
const arrow = (s, x1, y1, x2, y2, o = {}) =>
  s.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipV: y2 < y1, flipH: x2 < x1,
    line: { color: MUTED, width: 1.5, endArrowType: "triangle", ...o },
  });
const two = (a, b, fa = 16, fb = 14) => [{ text: a, options: { bold: true, fontSize: fa, breakLine: true } }, { text: b, options: { fontSize: fb } }];
const bullets = (items, gap = 4) => items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: gap } }));
const stat = (s, num, label, sub, x, y, w, color) => {
  txt(s, num, x, y, w, 0.62, { fontSize: 34, bold: true, color, fontFace: "+mj-lt", valign: "middle" });
  txt(s, [{ text: label, options: { bold: true, breakLine: true } }, { text: sub, options: { color: MUTED, fontSize: 14 } }], x, y + 0.66, w, 0.8);
};
const phone = (s, f, x, y, h, alt) => {
  const w = (h * 585) / 1266;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - 0.08, y: y - 0.08, w: w + 0.16, h: h + 0.16, rectRadius: 0.12, fill: { color: INK }, line: { type: "none" }, objectName: "Khung điện thoại" });
  s.addImage({ path: IMG(f), x, y, w, h, altText: alt });
};
const bars = (s, labels, values, colors, x, y, w, h, o = {}) =>
  s.addChart(pres.charts.BAR, [{ name: "Giá trị", labels, values }], {
    x, y, w, h, barDir: "bar", barGapWidthPct: 45, chartColors: colors, showLegend: false, showValue: true, dataLabelPosition: "outEnd",
    valAxisHidden: true, valAxisLineShow: false, valGridLine: { style: "none" }, catGridLine: { style: "none" }, catAxisOrientation: "maxMin",
    valAxisMinVal: 0, catAxisLineShow: false, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt",
    catAxisLabelColor: INK, catAxisLabelFontSize: 13, dataLabelColor: INK, dataLabelFontSize: 14, dataLabelFontBold: true, ...o,
  });
const NO = { type: "none" };
const rule = (pt, color) => ({ border: [NO, NO, { type: "solid", pt, color }, NO] });
const head = (t, o = {}) => ({ text: t, options: { bold: true, color: MUTED, fontSize: 14, ...rule(1, HEX.accent6), ...o } });
// steps: các phần đang nói tới, tô đậm trên thanh "Bài toán, Dữ liệu, Phương pháp, Kết quả"
const STEPS = ["Bài toán", "Dữ liệu", "Phương pháp", "Kết quả"];
const content = (section, kicker, title, notes, steps) => {
  const s = pres.addSlide({ masterName: "NOI_DUNG", sectionTitle: section });
  s.addText(kicker, { placeholder: "kicker" });
  s.addText(title, { placeholder: "title" });
  if (steps)
    STEPS.forEach((t, i) => {
      const on = steps.includes(i);
      box(s, t, 7.3 + i * 1.16, 0.36, 1.1, 0.32, on ? MAROON : SOFT, on ? WHITE : MUTED, { fontSize: 12, bold: on, margin: 0 });
    });
  s.addNotes(notes);
  return s;
};
const NAM = "NGUYỄN TRUNG NAM", DUNG = "PHAN NGUYỄN VIỆT DŨNG", ANH = "LÊ DUY ANH";

// ---------- 1. Bìa
pres.addSection({ title: "Mở đầu" });
{
  const s = pres.addSlide({ masterName: "BIA", sectionTitle: "Mở đầu" });
  txt(s, [
    { text: "HỌC VIỆN CÔNG NGHỆ BƯU CHÍNH VIỄN THÔNG", options: { bold: true, color: MAROON, breakLine: true } },
    { text: "Khoa Công nghệ thông tin 1  ·  Báo cáo cuối kỳ môn Học máy", options: { color: MUTED, fontSize: 14 } },
  ], 1.8, 0.72, 6.2, 0.75, { valign: "middle", fontSize: 16 });
  s.addText("Tastoria: học máy cho bữa cơm gia đình Việt", { placeholder: "title" });
  s.addText("Nhận diện đồ trong bếp, gợi ý món nấu được, trợ lý bếp hội thoại", { placeholder: "sub" });
  card(s, 0.7, 4.7, 7.1, 2.1);
  txt(s, "NHÓM 1  ·  LỚP E23TTNT01", 0.95, 4.87, 4, 0.28, { fontSize: 12, bold: true, color: RED });
  const r = (v) => v.map((t, i) => ({ text: t, options: { bold: i === 0, color: i ? MUTED : INK } }));
  s.addTable([r(["Nguyễn Trung Nam", "B23DCVT299", "Module A"]), r(["Phan Nguyễn Việt Dũng", "B23DCCN210", "Module B"]), r(["Lê Duy Anh", "B23DCCN026", "Module C"])],
    { x: 0.95, y: 5.2, w: 6.6, colW: [3.1, 2.0, 1.5], rowH: 0.34, fontSize: 15, margin: 0, border: NO, valign: "middle", objectName: "Danh sách nhóm" });
  txt(s, "Giảng viên hướng dẫn: TS. Nguyễn Xuân Đức  ·  Hà Nội, 12/2026", 0.95, 6.35, 6.6, 0.3, { fontSize: 14 });
  s.addNotes("(Duy Anh, khoảng 20 giây)\nChào thầy và các bạn, nhóm 1 xin trình bày Tastoria, tên thương hiệu là Mỹ Vị: ứng dụng giúp gia đình Việt biết trong tủ có gì, nấu được món gì và ăn thế nào cho hợp. Nam phụ trách Module A, Dũng Module B, em phụ trách Module C.");
}

// ---------- 2. Bài toán
{
  const s = content("Mở đầu", "BÀI TOÁN", "Bếp Việt có 5 rào cản mà công cụ sẵn có chưa giải được",
    "(Duy Anh, khoảng 40 giây)\nBữa cơm Việt là mâm ba món, nấu theo đồ còn trong tủ. Công cụ hiện có dựa trên dữ liệu phương Tây nên vướng năm rào cản. Mỗi rào cản là một câu hỏi nghiên cứu, ứng với một cụm. Cụm 1 đến 3 thuộc Module A, cụm 4 là Module B, cụm 5 là Module C. Nguyên tắc chung: so mọi bản phức tạp với cách đơn giản nhất trên dữ liệu chưa thấy.");
  const rows = [
    ["1", "Thiếu nhãn ảnh đồ bếp Việt", "7 nhóm như rau muống, thịt lợn tươi có 0 khung nhãn trong các kho ảnh quốc tế đã dùng", "Cụm 1", BLUE, WHITE],
    ["2", "Tra bảng calo sai với đĩa tự chọn", "Một khẩu phần chuẩn cho mọi đĩa: lệch trung bình 225 kcal", "Cụm 2", BLUE, WHITE],
    ["3", "Dữ liệu gu là món Âu Mỹ, mâm Việt có 3 món", "Phải hợp gu, dùng đồ sắp hỏng, đúng calo, đủ bếp nấu", "Cụm 3", BLUE, WHITE],
    ["4", "“Nấu được gì” không phải phép đếm", "Thiếu thịt bò khác thiếu hành lá; thịt xay thay được thịt băm", "Cụm 4", ORANGE, INK],
    ["5", "Hỏi tự nhiên nhưng có ràng buộc sức khỏe", "LLM không biết tủ lạnh, có thể bịa món hoặc quên dị ứng", "Cụm 5", GREEN, WHITE],
  ];
  rows.forEach(([n, t, d, c, col, fg], i) => {
    const y = 1.65 + i * 1.04;
    card(s, 0.55, y, 12.23, 0.9);
    s.addText(n, { x: 0.75, y: y + 0.17, w: 0.56, h: 0.56, shape: pres.shapes.OVAL, fill: { color: col }, color: fg, bold: true, fontSize: 17, align: "center", valign: "middle", margin: 0 });
    txt(s, [{ text: t, options: { bold: true, fontSize: 17, breakLine: true } }, { text: d, options: { color: MUTED, fontSize: 14 } }], 1.55, y + 0.08, 8.9, 0.74, { valign: "middle" });
    box(s, c, 10.75, y + 0.22, 1.8, 0.46, col, fg, { bold: true, fontSize: 15 });
  });
}

// ---------- 3. Kiến trúc
{
  const s = content("Mở đầu", "KIẾN TRÚC", "Ba module dùng chung một kho tri thức 569 món Việt",
    "(Duy Anh, khoảng 35 giây)\nẢnh tủ lạnh và ảnh bữa ăn đi vào Module A, kết quả ghi vào dữ liệu chung. Module B đọc tủ lạnh và hồ sơ để xếp hạng món. Module C gọi Module B để lấy món, chứ không để mô hình ngôn ngữ tự nghĩ ra món. Kho tri thức do nhóm tự soạn: 569 món, 1107 nguyên liệu, 650 cặp đồ thay.");
  [["Đầu vào", 0.55, 2.0], ["Module A: nhận diện", 3.15, 2.7], ["Dữ liệu chung", 6.45, 2.7], ["Ra quyết định", 9.75, 3.03]].forEach(([t, x, w]) =>
    txt(s, t, x, 1.6, w, 0.3, { fontSize: 14, bold: true, color: MUTED, align: "center" }));
  box(s, "Ảnh tủ lạnh", 0.55, 2.3, 2.0, 0.9, SAND, INK, { fontSize: 15 });
  box(s, "Ảnh bữa ăn", 0.55, 3.9, 2.0, 0.9, SAND, INK, { fontSize: 15 });
  box(s, "Câu hỏi của người dùng", 0.55, 5.75, 2.0, 0.9, SAND, INK, { fontSize: 15 });
  box(s, two("Cụm 1", "nguyên liệu, nấm, độ tươi"), 3.15, 2.15, 2.7, 1.2, BLUE);
  box(s, two("Cụm 2", "món ăn, khẩu phần, calo"), 3.15, 3.75, 2.7, 1.2, BLUE);
  [["Tủ lạnh", 2.05], ["Kho 569 món", 2.85], ["Nhật ký calo", 3.65], ["Hồ sơ: dị ứng, chế độ ăn", 4.45]].forEach(([t, y]) =>
    box(s, t, 6.45, y, 2.7, 0.65, SOFT, INK, { fontSize: 15, line: { color: SAND, width: 1 } }));
  box(s, two("Cụm 3: ghép mâm 3 món", "gu, đồ sắp hỏng, calo, lịch nấu"), 9.75, 2.05, 3.03, 1.05, BLUE);
  box(s, two("Module B: nấu nhanh", "xếp hạng món gần nấu được"), 9.75, 3.75, 3.03, 1.05, ORANGE, INK);
  box(s, two("Module C: trợ lý bếp", "LLM hiểu câu, máy chủ giữ ràng buộc"), 9.75, 5.65, 3.03, 1.1, GREEN);
  arrow(s, 2.55, 2.75, 3.15, 2.75); arrow(s, 2.55, 4.35, 3.15, 4.35);
  arrow(s, 5.85, 2.75, 6.45, 2.75); arrow(s, 5.85, 4.35, 6.45, 4.1);
  arrow(s, 9.15, 2.75, 9.75, 2.6); arrow(s, 9.15, 4.1, 9.75, 4.27);
  arrow(s, 11.26, 4.8, 11.26, 5.65); txt(s, "món gợi ý", 11.4, 5.07, 1.3, 0.3, { fontSize: 14, color: MUTED });
  arrow(s, 2.55, 6.2, 9.75, 6.2);
  arrow(s, 7.8, 5.1, 9.75, 5.9);
}

// ---------- khung chung cho từng cụm: bài toán + dữ liệu, phương pháp, kết quả
const table = (s, headers, rows, x, y, w, colW, o = {}) => {
  const { center = [], boldCol = 0, boldRow = -1, size = 13, rowH = 0.4, name = "Bảng" } = o;
  const al = (i) => (center.includes(i) ? "center" : "left");
  s.addTable([
    headers.map((t, i) => head(t, { align: al(i), fontSize: size })),
    ...rows.map((r, k) => r.map((t, i) => ({ text: t, options: { ...rule(0.5, HEX.accent5), bold: i === boldCol || k === boldRow, align: al(i) } }))),
  ], { x, y, w, colW, rowH: [0.38, ...rows.map(() => rowH)], fontSize: size, color: INK, valign: "middle", margin: [0.03, 0.08, 0.03, 0.08], objectName: name });
};
const label = (s, t, x, y, w = 6) => txt(s, t, x, y, w, 0.34, { bold: true, fontSize: 17 });
const problem = (s, inp, out, hard, color, w = 9.55, fg = WHITE) => {
  const cw = w - 5.75;
  box(s, two("Đầu vào", inp, 14, 15), 0.55, 1.65, 2.3, 1.35, SAND, INK);
  arrow(s, 2.85, 2.32, 3.2, 2.32);
  box(s, two("Đầu ra", out, 14, 15), 3.2, 1.65, 2.8, 1.35, color, fg);
  card(s, 6.3, 1.65, cw, 1.35);
  txt(s, two("Khó ở đâu", hard, 14, 14), 6.48, 1.65, cw - 0.36, 1.35, { valign: "middle" });
};
const flow = (s, steps, y, h, x0 = 0.55, total = 12.23, gap = 0.32) => {
  const w = (total - gap * (steps.length - 1)) / steps.length;
  steps.forEach(([a, b, f, c], i) => {
    const x = x0 + i * (w + gap);
    box(s, two(a, b, 15, 13), x, y, w, h, f, c);
    if (i < steps.length - 1) arrow(s, x + w, y + h / 2, x + w + gap, y + h / 2);
  });
};

// ========================================================== MODULE A, CỤM 1
pres.addSection({ title: "Module A" });
{
  const s = content("Module A", `MODULE A  ·  CỤM 1  ·  ${NAM}`, "Từ ảnh tủ lạnh: có gì, bao nhiêu, còn tươi không",
    "(Nam, khoảng 45 giây)\nBài toán của cụm 1: chụp tủ lạnh, trả về tên, số lượng, loài nấm và độ tươi. Khó vì bảy nhóm đồ Việt không có nhãn trong kho ảnh quốc tế, đồ đã nấu chín dễ bị nhận nhầm là đồ sống, và vật nhỏ xếp sát nhau hay bị đếm gộp.\nBa nhiệm vụ dùng ba bộ dữ liệu riêng. Với độ tươi, 34% ảnh rau ăn lá có ảnh gần trùng ở cả tập train và test nếu chia ngẫu nhiên, nên nhóm gom ảnh gần trùng thành cụm rồi mới chia.", [0, 1]);
  problem(s, "ảnh tủ lạnh, bàn bếp", "tên, số lượng, loài nấm, độ tươi", "7 nhóm đồ Việt không có nhãn; đồ chín bị nhận nhầm; vật nhỏ bị đếm gộp", BLUE);
  label(s, "Bộ dữ liệu", 0.55, 3.25);
  table(s, ["Nhiệm vụ", "Nguồn", "Quy mô", "Chia tập"], [
    ["Phát hiện, đếm", "Open Images V7, LVIS, RPC, rau Nam Á; thêm ảnh món chín làm mẫu âm", "Bản 2: 20 638 ảnh, 99 191 khung; sau mở rộng lên 37 lớp", "kiểm định 2 336 ảnh"],
    ["Loài nấm", "Lọc nhiễu bằng SigLIP2 và pHash", "4 510 ảnh, 8 lớp (có lớp nấm lạ)", "3 423 / 543 / 544"],
    ["Độ tươi", "5 bộ ảnh rau, củ, quả", "33 975 ảnh, 3 bậc tươi", "23 559 / 3 573 / 6 843"],
  ], 0.55, 3.62, 9.55, [1.6, 3.3, 2.75, 1.9], { rowH: 0.68, size: 14, name: "Dữ liệu cụm 1" });
  txt(s, [{ text: "Chống rò rỉ: ", options: { bold: true } }, { text: "34% ảnh rau ăn lá có bản gần trùng nếu chia ngẫu nhiên, nên gom thành 26 126 cụm rồi chia theo cụm." }], 0.55, 6.25, 9.55, 0.55, { fontSize: 14 });
  phone(s, "kho.png", 10.45, 1.75, 4.9, "Màn hình Tủ lạnh của ứng dụng");
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 1  ·  ${NAM}`, "Một bộ phát hiện, hai bộ phân loại chuyên sâu",
    "(Nam, khoảng 55 giây)\nẢnh đi qua YOLO26s để tìm và đếm. Khung nào là nấm thì đưa sang mạng phân loài, khung rau quả đưa sang mạng chấm độ tươi.\nYOLO: ảnh 640, learning rate 0.002 giảm theo cosine, batch 16, tốt nhất ở epoch 8. Sau huấn luyện, mỗi lớp có ngưỡng riêng tối đa hóa F0.5, tức là coi trọng việc không báo nhầm.\nNấm: ConvNeXt-Atto, chỉ gọi tên khi qua cả ba cổng an toàn. Độ tươi: hồi quy thứ bậc CORAL vì tươi, dùng sớm, dùng ngay có thứ tự.", [2]);
  flow(s, [["Ảnh 640×640", "chụp tủ lạnh", SAND, INK], ["YOLO26s", "tìm khung, 37 lớp", BLUE, WHITE], ["Lọc và đếm", "ngưỡng riêng từng lớp, phóng to vùng nhỏ", SOFT, INK], ["2 mạng ConvNeXt-Atto", "loài nấm; độ tươi", BLUE, WHITE], ["Tủ lạnh", "số lượng, mức gấp", SOFT, INK]], 1.65, 1.15);
  label(s, "Mô hình và tham số huấn luyện", 0.55, 3.05, 8);
  table(s, ["Mô hình", "Tham số", "Ảnh vào", "Huấn luyện", "Sau huấn luyện"], [
    ["YOLO26s\nphát hiện, đếm", "9.5M", "640", "lr 0.002 giảm cosine, batch 16, dừng sớm (tốt nhất epoch 8); ảnh món chín lặp 2 lần", "Ngưỡng theo F0.5 từng lớp; NMS IoU 0.45; đếm hai ngưỡng cho 19 lớp"],
    ["ConvNeXt-Atto\nloài nấm", "3.4M", "224", "AdamW lr 1e-3 (đầu) / 2.5e-4 (thân), OneCycle, batch 64, 18 epoch, EMA 0.999", "Nhiệt độ T = 1.095; 3 cổng: năng lượng ≤ −3.127, nấm ăn ≥ 0.85, nấm lạ ≤ 0.03"],
    ["ConvNeXt-Atto + CORAL\nđộ tươi", "3.4M", "224", "2 pha cân bằng nguồn; hàm mất mát CORAL + 0.30·NLL", "Không chắc thì trả “cần kiểm tra”"],
  ], 0.55, 3.42, 12.23, [2.3, 0.95, 0.9, 4.2, 3.88], { center: [1, 2], rowH: 0.75, name: "Tham số cụm 1" });
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 1  ·  ${NAM}`, "Sai số đếm nguyên liệu giảm từ 1.67 xuống 0.57",
    "(Nam, khoảng 55 giây)\nSai số đếm giảm gần ba lần so với bản đầu, mAP50 đạt 0.58 trên 36 lớp hoạt động. Nấm lạ bị chặn 78 trên 79 mẫu.\nNhóm cũng thử và loại nhiều thứ: cân bằng trắng không giúp gì đáng kể, bỏ NMS thì kém đi, tăng lên 61 lớp làm hỏng các lớp cũ.\nNếu bị hỏi: các cải tiến của bản 5b thêm cùng lúc, chưa tách riêng; SVM ở bảng độ tươi đo trên tập v1 nhỏ hơn nên không so trực tiếp; độ tươi gần chạm trần nên chỉ hơn MobileNetV3 0.004.", [3]);
  txt(s, "Sai số đếm trung bình (số vật, càng thấp càng tốt)", 0.55, 1.6, 5.6, 0.32, { bold: true });
  bars(s, ["Bản 1: 13 lớp", "Bản 2: 30 lớp", "Bản 5b: 36 lớp (dùng)", "Thử 61 lớp (loại)"], [1.67, 1.62, 0.568, 0.773],
    [HEX.accent5, HEX.accent5, HEX.accent3, HEX.accent5], 0.45, 1.95, 5.6, 2.95, { dataLabelFormatCode: "0.00", altText: "Sai số đếm qua bốn bản" });
  stat(s, "0.580", "mAP50", "36/37 lớp hoạt động", 0.55, 5.2, 1.85, BLUE);
  stat(s, "98.7%", "nấm lạ bị chặn", "78/79 mẫu test", 2.5, 5.2, 1.85, RED);
  stat(s, "0.993", "QWK độ tươi", "6 843 ảnh test", 4.45, 5.2, 1.85, GREEN);
  label(s, "Đã thử những gì", 6.65, 1.58);
  table(s, ["Thử", "Kết quả", "Chọn"], [
    ["Cân bằng trắng cho ảnh tủ lạnh", "+0.007 mAP, trong biên tương đương ±0.015", "Bỏ"],
    ["Đầu phát hiện không cần NMS", "kém 1.2 điểm AP ở mọi seed", "Giữ NMS"],
    ["Tăng lên 61 lớp", "lớp cốt lõi đạt chuẩn: 36 còn 27", "Loại"],
    ["Nấm: MobileNetV3-L, EfficientNet-B0, ConvNeXt-Atto", "macro-F1 0.761 / 0.791 / 0.792", "ConvNeXt-Atto, nhẹ nhất"],
    ["Độ tươi: SVM*, MobileNetV3-S, ConvNeXt + CORAL", "QWK 0.837 / 0.989 / 0.993", "CORAL"],
  ], 6.65, 1.98, 6.13, [2.55, 2.15, 1.43], { rowH: 0.68, name: "Thử nghiệm cụm 1" });
  txt(s, "* SVM đo trên tập v1 nhỏ hơn, không so trực tiếp được.", 6.65, 6.5, 6.1, 0.3, { fontSize: 12, color: MUTED });
}

// ========================================================== MODULE A, CỤM 2
{
  const s = content("Module A", `MODULE A  ·  CỤM 2  ·  ${NAM}`, "Từ ảnh bữa ăn: món gì, bao nhiêu gam, bao nhiêu calo",
    "(Nam, khoảng 45 giây)\nCách phổ biến là nhận ra tên món rồi tra một khẩu phần chuẩn. Với đĩa tự chọn, cách này lệch trung bình 225 kcal. Ngoài ra còn món chưa có trong danh mục và ảnh cả mâm nhiều đĩa.\nKhông có bộ dữ liệu nào đủ mọi nhãn, nên nhóm ghép nhiều nguồn. Nutrition5k có cân thật nên được lấy mẫu gấp 4 lần để giữ phép đo vật lý. Các bộ khác cung cấp mặt nạ món ăn và hình ảnh món Việt.\nẢnh bên phải là app ước lượng calo theo tên món Cơm tấm, kèm khoảng sai số.", [0, 1]);
  problem(s, "ảnh bữa ăn", "tên món, gam, kcal, đạm, bột, béo", "cùng tên món nhưng khẩu phần khác nhau; món lạ; nhiều đĩa một ảnh", BLUE);
  label(s, "Bộ dữ liệu", 0.55, 3.2);
  table(s, ["Bộ dữ liệu", "Dùng để", "Quy mô"], [
    ["Nutrition5k", "Học khối lượng, calo từ đĩa được cân thật (lấy mẫu ×4)", "test: 458 đĩa, đóng băng"],
    ["UECFoodPixComplete, FoodSeg103", "Học diện tích món và độ nhiều món từ mặt nạ", "10 000 và 7 118 ảnh"],
    ["MM-Food-100K, VNFood-103, món Việt", "Học hình ảnh món Việt, góc chụp điện thoại", "hơn 3 500 mẫu"],
    ["LVIS (đĩa, bát, cốc)", "Học tách từng đĩa trong mâm", "2 600 ảnh"],
    ["Tập test mù", "Đĩa tự chọn; món Việt; món ngoài tập đóng", "160; 2 × 250; 1 200 ảnh"],
  ], 0.55, 3.56, 9.55, [3.2, 4.1, 2.25], { rowH: 0.5, name: "Dữ liệu cụm 2" });
  phone(s, "calo.png", 10.45, 1.75, 4.9, "Màn hình ước lượng calo của ứng dụng");
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 2  ·  ${NAM}`, "Nhìn ảnh và tra kho món, rồi cân theo độ tin cậy",
    "(Nam, khoảng 55 giây)\nẢnh chạy song song qua hai mạng: ConvNeXt-Tiny đoán khối lượng và dinh dưỡng, SigLIP2 nhận tên món. Nếu ảnh có nhiều đĩa thì D-FINE tách từng đĩa trước.\nSigLIP2 học hai pha: pha 1 học 310 món, pha 2 đóng băng toàn bộ và chỉ học một lớp chiếu nhỏ sang 1220 món, nên phần cũ không đổi.\nConvNeXt-Tiny có mặt nạ trong hàm mất mát, để mỗi nguồn dữ liệu chỉ dạy phần nhãn nó có.\nHợp nhất: bên nào sai số giả định nhỏ hơn thì được tin nhiều hơn.", [2]);
  box(s, two("Ảnh bữa ăn", "xoay đúng chiều", 15, 13), 0.55, 1.9, 2.0, 0.95, SAND, INK);
  box(s, two("ConvNeXt-Tiny", "gam, kcal, đạm, bột, béo, điểm nhiều món", 15, 13), 3.1, 1.58, 6.35, 0.72, BLUE);
  box(s, two("D-FINE Nano", "tách đĩa, chỉ khi nhiều món", 15, 13), 3.1, 2.45, 2.95, 0.72, SOFT, INK);
  box(s, two("SigLIP2", "tên món, tra khẩu phần chuẩn", 15, 13), 6.5, 2.45, 2.95, 0.72, BLUE);
  box(s, two("Hợp nhất", "kcal và khoảng tin cậy 80%", 15, 13), 10.0, 1.9, 2.78, 0.95, GREEN);
  arrow(s, 2.55, 2.2, 3.1, 1.94); arrow(s, 2.55, 2.55, 3.1, 2.81); arrow(s, 6.05, 2.81, 6.5, 2.81);
  arrow(s, 9.45, 1.94, 10.0, 2.2); arrow(s, 9.45, 2.81, 10.0, 2.55);
  label(s, "Mô hình và tham số huấn luyện", 0.55, 3.3, 8);
  table(s, ["Mô hình", "Tham số", "Ảnh vào", "Huấn luyện", "Khi chạy"], [
    ["SigLIP2 ViT-B/16\n+ Residual MLP", "96.1M\n+ 0.9M", "224", "Pha 1: 310 món. Pha 2: đóng băng, học lớp chiếu sang 1 220 món (vector 768 chiều)", "T = 0.795; không chắc thì đưa 2–3 lựa chọn (RAPS, độ phủ 0.95)"],
    ["ConvNeXt-Tiny\n7 đầu ra", "27.8M", "224", "AdamW lr 3.5e-4 đến 4e-4, cosine 20 epoch (tốt nhất 14), batch 48, SmoothL1 β = 0.45 có mặt nạ", "42 ms trên CPU 2 luồng"],
    ["D-FINE Nano\n3 lớp", "3.7M", "640", "Tinh chỉnh từ COCO trên ảnh LVIS", "conf 0.35, NMS 0.60, tối đa 4 đĩa"],
  ], 0.55, 3.65, 12.23, [2.2, 1.0, 0.9, 4.55, 3.58], { center: [1, 2], rowH: 0.72, name: "Tham số cụm 2" });
  txt(s, [{ text: "Hợp nhất: ", options: { bold: true } }, { text: "log q = w·log q(kho) + (1−w)·log q(ảnh), với w = σ²(ảnh) / (σ²(kho) + σ²(ảnh)); áp dụng cho khối lượng và mật độ calo." }], 0.55, 6.38, 12.23, 0.4, { fontSize: 14 });
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 2  ·  ${NAM}`, "Kết hợp ảnh với kho món giảm 97 kcal so với tra bảng",
    "(Nam, khoảng 55 giây)\nTrên đĩa cân thật, sai số còn 47 kcal, so với 168 nếu đoán trung vị. Trên đĩa tự chọn chưa gặp, hợp nhất giảm 97 kcal so với tra bảng.\nNói thẳng: hợp nhất không chính xác hơn nhìn ảnh thuần; giá trị là tránh lỗi tra bảng. Bản v4 thêm độ sâu 3D phức tạp hơn nhưng không tốt hơn trên đĩa cân thật nên loại.\nNếu bị hỏi: kết quả trên món Việt lấy nhãn từ chính kho món, nên chỉ nói lên mức khớp với kho, không phải đo bằng cân. Bản v4 có sai số thấp hơn v3 trên 160 đĩa tự chọn (115.7 so với 123.0), nhưng quyết định dựa trên tập có cân thật.", [3]);
  txt(s, "Sai số năng lượng, 160 đĩa tự chọn chưa gặp (kcal)", 0.55, 1.6, 5.8, 0.32, { bold: true });
  bars(s, ["Tra bảng một khẩu phần", "Chỉ nhìn ảnh", "Hợp nhất (đang dùng)"], [225.5, 123.0, 128.2], [HEX.accent5, HEX.accent5, HEX.accent3],
    0.45, 1.95, 5.75, 2.6, { valAxisMaxVal: 270, dataLabelFormatCode: "0.0", altText: "Sai số năng lượng của ba cách" });
  stat(s, "47 kcal", "sai số, đĩa cân thật", "458 đĩa Nutrition5k", 0.55, 4.8, 2.7, BLUE);
  stat(s, "16% → 50%", "món ngoài tập đóng", "top-1, 1 200 ảnh", 3.4, 4.8, 2.9, GREEN);
  txt(s, "Hợp nhất không hơn nhìn ảnh thuần; lợi ích là tránh lỗi của tra bảng.", 0.55, 6.4, 5.8, 0.4, { fontSize: 14, italic: true, color: MUTED });
  label(s, "Đã thử những gì", 6.65, 1.58);
  table(s, ["Phần", "Đã thử", "Chọn"], [
    ["Đoán calo\n(sai số, kcal)", "Trung vị: 167.7\nMobileNetV3-Large: 52.4\nConvNeXt-Tiny v3: 47.0\nv4 thêm độ sâu 3D: 49.1", "ConvNeXt-Tiny v3"],
    ["Món mở rộng\n(top-1)", "Vector thô: 16.2%\nMô hình thầy zero-shot: 37.6%\nChiếu token: 42.8%\nResidual MLP: 49.9%", "Residual MLP"],
    ["Tách đĩa\n(AP50)", "D-FINE gốc COCO: 0.371\nSau tinh chỉnh: 0.519", "Bản tinh chỉnh"],
  ], 6.65, 1.98, 6.13, [1.6, 2.83, 1.7], { rowH: 1.15, size: 14, name: "Thử nghiệm cụm 2" });
}

// ========================================================== MODULE A, CỤM 3
{
  const s = content("Module A", `MODULE A  ·  CỤM 3  ·  ${NAM}`, "Từ tủ lạnh: chọn mâm mặn, rau, canh và lịch nấu",
    "(Nam, khoảng 45 giây)\nCụm 3 chọn một mâm ba món cùng dùng chung đồ trong tủ, đúng mức calo, ưu tiên đồ sắp hỏng, rồi xếp lịch nấu. Cần ba phần: xếp hạng gu, gợi ý đồ thay, và ghép mâm.\nKhó nhất là chưa có lượt thích nào cho món Việt. Food.com là dữ liệu Âu Mỹ, nên nhóm dùng để rút ra quy luật, không bê nguyên mô hình sang. Food.com được cắt theo thời gian để không nhìn trước tương lai.\nTủ lạnh và khảo sát gu hiện là mô phỏng.", [0, 1]);
  problem(s, "tủ lạnh, gu, mục tiêu calo", "mâm 3 món, đồ thay, lịch nấu 1–3 bếp", "chưa có lượt thích món Việt; ba món tranh nhau đồ trong tủ", BLUE);
  label(s, "Bộ dữ liệu", 0.55, 3.25);
  table(s, ["Bộ dữ liệu", "Dùng để", "Quy mô", "Chia tập"], [
    ["Food.com", "So sánh thuật toán gợi ý", "16 043 người, 37 851 món, 498 607 lượt thích", "theo thời gian, 80 / 10 / 10"],
    ["Công thức Food.com + món Việt", "Học nguyên liệu nào thay được nhau", "231 637 công thức; món Việt lặp ×10", "32 nguyên liệu dev, 75 test"],
    ["Bảng dinh dưỡng Việt Nam 2007, USDA", "Độ giống nhau về dinh dưỡng", "theo nguyên liệu", "—"],
    ["Tủ lạnh mô phỏng", "Chọn trọng số và kiểm thử mâm", "150 tình huống + 88 tình huống mới", "75 dò, 75 test"],
  ], 0.55, 3.62, 9.55, [2.5, 2.5, 2.75, 1.8], { rowH: 0.58, name: "Dữ liệu cụm 3" });
  phone(s, "mam.png", 10.45, 1.75, 4.9, "Màn hình mâm cơm 3 món của ứng dụng");
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 3  ·  ${NAM}`, "Lọc 20 món mỗi khe, rồi tìm mâm cân bằng 4 mục tiêu",
    "(Nam, khoảng 55 giây)\nTừ kho món, bộ xếp hạng gu giữ 20 món tốt nhất cho mỗi khe mặn, rau, canh. Bộ ghép mâm thử các tổ hợp trên cùng tồn kho và chấm bằng công thức J: cộng điểm gu, cộng phần dùng đồ sắp hỏng, trừ lệch calo, trừ trùng lặp.\nAlpha bằng 16 là mức mà tăng thêm cũng không cứu được nhiều đồ hơn. Quy tắc đặt trước chọn 64, nhưng nhóm chọn 16 sau khi xem kết quả dò và đã kiểm tra lại trên tập mới.\nCuối cùng CP-SAT xếp các bước nấu song song trên một đến ba bếp.", [2]);
  flow(s, [["Kho 569 món", "bỏ món dị ứng, sai chế độ ăn", SAND, INK], ["Xếp hạng gu", "giữ 20 món mỗi khe", BLUE, WHITE], ["Tìm đồ thay", "650 cặp tự soạn trước, vector sau", SOFT, INK], ["Ghép mâm", "thử tổ hợp trên đồ dùng chung", BLUE, WHITE], ["Lịch nấu", "CP-SAT, 1–3 bếp", GREEN, WHITE]], 1.65, 1.15);
  label(s, "Mô hình và tham số", 0.55, 3.05, 8);
  table(s, ["Phần", "Mô hình", "Tham số chính"], [
    ["Xếp hạng gu", "Trộn 4 tín hiệu: BPR, phân rã ma trận, nội dung món, độ phổ biến", "trọng số 0.50 / 0.30 / 0.15 / 0.05; 8 chiều ẩn; người mới tính ngay bằng hồi quy Ridge"],
    ["Đồ thay", "Skip-gram + dinh dưỡng + đồng xuất hiện", "100 chiều, cửa sổ 43, 10 mẫu âm, 10 epoch; trộn 0.60 / 0.35 / 0.05"],
    ["Ghép mâm", "J = gu + α·đồ gấp − β·lệch calo − γ·trùng lặp", "α = 16, β = 2, γ = 1; cơm 0.5 đến 3 bát"],
    ["Lịch nấu", "Quy hoạch ràng buộc OR-Tools CP-SAT", "thớt, bếp, thời gian chờ không cần đứng bếp"],
  ], 0.55, 3.42, 12.23, [1.7, 5.1, 5.43], { rowH: 0.7, size: 14, name: "Tham số cụm 3" });
}
{
  const s = content("Module A", `MODULE A  ·  CỤM 3  ·  ${NAM}`, "Ghép mâm: 96% đúng calo, dùng nhiều đồ sắp hỏng hơn",
    "(Nam, khoảng 55 giây)\nTrên 75 tình huống chưa thấy, 96% mâm đúng mức calo, dùng đồ sắp hỏng nhiều hơn 60% so với chỉ chọn món hợp gu nhất. Xếp lịch mất 5.5 mili giây.\nHai bài học trung thực: trên Food.com các mô hình học không hơn rõ cách xếp theo độ phổ biến; và trộn ba tín hiệu đồ thay không hơn Skip-gram trên tập test, hiệu bằng 0, p bằng 0.97.\nĐiều thật sự giúp là lặp công thức Việt 10 lần, MRR trên tập dev tăng từ 0.411 lên 0.584.\nHạn chế: đồng thuận đo với bảng nhóm tự soạn, không phải người chấm; gu là mô phỏng.", [3]);
  txt(s, "Gợi ý đồ thay: MRR trên 75 nguyên liệu test", 0.55, 1.6, 5.8, 0.32, { bold: true });
  bars(s, ["Ngẫu nhiên cùng nhóm", "Đồng xuất hiện (PMI)", "Gần nhau về vi chất", "Skip-gram", "Trộn 3 tín hiệu"], [0.303, 0.420, 0.434, 0.527, 0.527],
    [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent3], 0.45, 1.95, 5.8, 2.75, { dataLabelFormatCode: "0.000", altText: "MRR gợi ý đồ thay" });
  stat(s, "96%", "mâm đúng calo", "75 tình huống test", 0.55, 4.95, 1.85, BLUE);
  stat(s, "+60%", "dùng đồ sắp hỏng", "so với chỉ theo gu", 2.5, 4.95, 1.9, GREEN);
  stat(s, "5.5 ms", "xếp lịch nấu", "p95", 4.5, 4.95, 1.85, RED);
  label(s, "Food.com: so thuật toán xếp hạng gu", 6.65, 1.58);
  table(s, ["Thuật toán", "NDCG@10", "HitRate@10"], [
    ["Theo độ phổ biến", "0.0174", "0.080"], ["ItemKNN", "0.0173", "0.077"], ["ALS", "0.0174", "0.081"],
    ["BPR-MF", "0.0158", "0.075"], ["LightFM (có nội dung)", "0.0168", "0.082"], ["EASE", "0.0177", "0.078"],
  ], 6.65, 1.98, 6.13, [3.13, 1.5, 1.5], { center: [1, 2], rowH: 0.36, size: 14, name: "Food.com" });
  card(s, 6.65, 4.95, 6.13, 1.75);
  txt(s, bullets(["Xếp theo độ phổ biến đã ngang các mô hình học", "Lặp món Việt ×10: MRR dev từ 0.411 lên 0.584", "Trộn 3 tín hiệu không hơn Skip-gram trên test"]), 6.87, 5.1, 5.7, 1.45, { valign: "middle" });
}

// ========================================================== MODULE B
pres.addSection({ title: "Module B" });
{
  const s = content("Module B", `MODULE B  ·  CỤM 4  ·  ${DUNG}`, "Với đồ đang có, món nào gần nấu được nhất?",
    "(Dũng, khoảng 50 giây)\nĐầu vào là đồ trong tủ, đầu ra là 569 món được xếp hạng. Cách cũ đếm phần trăm đồ có sẵn: coi hành lá ngang thịt bò, không biết đồ thay, và nhiều món cùng điểm.\nMuốn học thì cần nhãn, nhưng chưa có tủ lạnh nào ghi lại món đã nấu. Nhóm làm ngược: chọn một món, bỏ bớt vài nguyên liệu, đổi sang đồ thay, trộn đồ nhiễu; món gốc là đáp án.\nChia theo món đích nên món trong tập test chưa từng là đáp án khi huấn luyện. Lặp 5 seed.", [0, 1]);
  problem(s, "đồ đang có trong tủ", "569 món xếp hạng, kèm có / thay / thiếu", "đếm % coi hành lá ngang thịt bò; chưa có nhãn “đã nấu món nào”", ORANGE, 9.55, INK);
  label(s, "Tự sinh tủ lạnh có đáp án từ kho 569 món, 650 cặp đồ thay", 0.55, 3.2, 9.5);
  flow(s, [["1. Chọn món đích", "là đáp án", SOFT, INK], ["2. Bỏ nguyên liệu", "0 / 1 / 2 thứ: 30 / 45 / 25%", SOFT, INK], ["3. Đổi đồ thay", "xác suất 35%", SOFT, INK], ["4. Trộn nhiễu", "thêm 3–8 thứ khác", SOFT, INK]], 3.6, 0.95, 0.55, 9.55, 0.3);
  table(s, ["Tập", "Số tủ mỗi seed", "Ghi chú"], [
    ["Train", "1 705", "mỗi tủ 1 món đúng + 30 món sai = 52 855 mẫu"],
    ["Dev", "570", "chọn mô hình và tham số"],
    ["Test", "570", "món đích chưa từng thấy; 5 seed, mỗi seed chia lại 60 / 20 / 20"],
  ], 0.55, 4.8, 9.55, [1.2, 1.85, 6.5], { center: [1], rowH: 0.42, size: 14, name: "Chia tập module B" });
  phone(s, "nhanh.png", 10.45, 1.75, 4.9, "Màn hình Nấu nhanh của ứng dụng");
}
{
  const s = content("Module B", `MODULE B  ·  CỤM 4  ·  ${DUNG}`, "Ba lớp: so khớp, học cách chấm điểm, rồi hiển thị",
    "(Dũng, khoảng 60 giây)\nLớp 1 là luật: với từng nguyên liệu, xem tủ có, thay được hay thiếu. Kết quả thành 9 đặc trưng, ví dụ số nguyên liệu chính còn thiếu, số gia vị thiếu, điểm đồ thay thấp nhất. Lớp 2 là mô hình học máy chấm điểm. Lớp 3 đưa món đủ đồ lên trước.\nBài xếp hạng được chuyển thành phân loại: mỗi tủ có 1 món đúng, 15 món sai trông gần đúng và 15 món sai ngẫu nhiên.\nNhóm thử 5 họ mô hình, mỗi họ một lưới tham số nhỏ, chọn theo MRR trên tập dev. Logistic Regression cao nhất. Nó không có epoch hay learning rate vì bài toán lồi, L-BFGS giải tới hội tụ, chỉ cần chọn C.", [2]);
  flow(s, [["Tủ lạnh + hồ sơ", "bỏ món không được ăn", SAND, INK], ["Lớp 1: so khớp", "có / thay được / thiếu", SOFT, INK], ["9 đặc trưng", "thiếu đồ chính, phụ, gia vị; đồ thay; số nguyên liệu; giờ nấu", SOFT, INK], ["Lớp 2: học máy", "điểm = w·x + b", ORANGE, INK], ["Lớp 3: hiển thị", "đủ đồ lên trước, ẩn món dưới 50%", SOFT, INK]], 1.65, 1.2);
  label(s, "5 họ mô hình đã thử (chọn theo MRR trên tập dev, trung bình 5 seed)", 0.55, 3.1, 11);
  table(s, ["Mô hình", "Lưới tham số đã thử", "Cấu hình tốt nhất", "MRR dev"], [
    ["Logistic Regression", "C = 0.003 / 0.01 / 0.03 / 0.1 / 0.3 / 1", "L2, C = 0.01, L-BFGS, cân bằng lớp", "0.516"],
    ["MLP", "(16) / (32, 16) / (64, 32); alpha 0.001 đến 0.01", "(16), Adam lr 0.001, batch 256, dừng sớm", "0.503"],
    ["HistGradientBoosting", "100 / 200 / 300 vòng; 7 / 15 / 31 lá", "100 vòng, 7 lá, lr 0.1", "0.493"],
    ["XGBoost", "200 / 400 / 600 cây; sâu 3 / 4 / 6", "200 cây, sâu 3, lr 0.1", "0.473"],
    ["Random Forest", "300 cây; lá tối thiểu 5 / 20 / 50", "lá ≥ 50, 4 đặc trưng mỗi lần tách", "0.465"],
  ], 0.55, 3.5, 12.23, [2.6, 4.7, 3.73, 1.2], { center: [3], boldRow: 0, rowH: 0.44, size: 14, name: "Lưới tham số module B" });
  txt(s, "Mô hình chạy thật chỉ 10 tham số (9 trọng số + 1 hệ số chặn), tính bằng NumPy trong backend.", 0.55, 6.4, 12.2, 0.35, { color: MUTED });
}
{
  const s = content("Module B", `MODULE B  ·  CỤM 4  ·  ${DUNG}`, "Xếp hạng tốt hơn hẳn phép đếm: MRR từ 0.287 lên 0.482",
    "(Dũng, khoảng 55 giây)\nMRR cho biết món đúng đứng cao đến đâu, 1 là luôn đứng đầu. Năm họ mô hình đều vượt phép đếm. Các mô hình cây kém hơn khi gặp món mới; cây càng sâu càng tệ.\nKiểm tra thêm: luật tuyến tính 4 trọng số, dò trực tiếp theo MRR, đạt 0.498, nhỉnh hơn mô hình. Nghĩa là dạng tuyến tính là đủ, và phần lớn cải thiện đến từ việc tính tới số nguyên liệu của món: bỏ đặc trưng này thì MRR chỉ còn 0.354.\nNếu bị hỏi vì sao chưa đổi: phép so này làm sau khi đã xem tập test, cần tập test mới để kết luận.", [3]);
  txt(s, "MRR trên món chưa thấy (càng cao càng tốt)", 0.55, 1.6, 7.2, 0.32, { bold: true });
  bars(s, ["Đếm % đồ có sẵn (cách cũ)", "XGBoost", "Random Forest", "HistGradientBoosting", "MLP (neural network)", "Logistic Regression (dùng)", "Luật 4 trọng số (so thêm)"],
    [0.287, 0.421, 0.433, 0.444, 0.477, 0.482, 0.498], [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent4, HEX.accent5],
    0.45, 1.95, 7.5, 4.8, { dataLabelFormatCode: "0.000", altText: "MRR của bảy cách xếp hạng" });
  stat(s, "+0.195", "MRR so với phép đếm", "khoảng tin cậy 95%: 0.184 đến 0.207", 8.4, 1.65, 4.38, RED);
  stat(s, "15% → 37%", "món đúng đứng đầu danh sách", "Recall@1", 8.4, 3.2, 4.38, GREEN);
  card(s, 8.4, 4.85, 4.38, 1.75);
  txt(s, [{ text: "Nhóm tự kiểm tra lại", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "Luật tuyến tính 4 trọng số còn nhỉnh hơn. Mô hình tuyến tính là đủ; bước tới là học trực tiếp theo thứ hạng." }], 8.62, 5.02, 3.95, 1.45, { fontSize: 16 });
}

// ========================================================== MODULE C
pres.addSection({ title: "Module C" });
{
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "Hỏi bằng lời tự nhiên, trả lời không phạm ràng buộc",
    "(Duy Anh, khoảng 50 giây)\nNgười dùng hỏi bằng lời, trợ lý phải trả lời hợp tủ lạnh, dị ứng và chế độ ăn. Luật bắt từ khóa thì sai với câu phủ định, câu lóng. LLM một mình thì không biết tủ lạnh, có thể bịa món.\nPhần học máy của em là hiểu ý định câu hỏi. Chưa có dữ liệu tiếng Việt có nhãn nên em cho LLM sinh 1.728 câu, lọc còn 1.710 câu để huấn luyện, và chấm trên 240 câu test do tác giả khác viết.\nNgoài ra có bộ thử toàn luồng: 44 câu trong 20 kịch bản, chạy với 5 hồ sơ khác nhau. Mỗi câu chấm ba tiêu chí.", [0, 1]);
  problem(s, "câu hỏi và hồ sơ người dùng", "câu trả lời và thẻ món được phép ăn", "Luật từ khóa sai với câu phủ định, câu lóng; LLM có thể bịa món, quên dị ứng", GREEN);
  label(s, "Dữ liệu: huấn luyện, tra cứu và kiểm thử", 0.55, 3.25, 9);
  table(s, ["Dữ liệu", "Dùng để", "Quy mô"], [
    ["Câu hỏi có nhãn ý định", "Huấn luyện và chấm bộ hiểu ý định, 12 loại câu", "1 710 câu train, 240 câu test"],
    ["Kho món, tủ lạnh, hồ sơ", "Máy chủ tra và lọc trước khi LLM trả lời", "569 món, 1 107 nguyên liệu"],
    ["Vòng sơ loại", "Chọn mô hình trên NVIDIA NIM", "33 mô hình, 8 kịch bản"],
    ["Bộ thử hội thoại", "Chấm cả luồng: không dấu, phủ định, nhiều lượt", "44 câu, 20 kịch bản"],
    ["Hồ sơ thử", "Thường, dị ứng, ăn chay, giảm cân, hạn chế chiên", "5 hồ sơ"],
  ], 0.55, 3.62, 9.55, [2.3, 4.45, 2.8], { rowH: 0.41, size: 14, name: "Dữ liệu module C" });
  txt(s, [{ text: "Chấm mỗi câu theo 3 tiêu chí: ", options: { bold: true } }, { text: "hiểu đúng ý định; không có món phạm dị ứng, chế độ ăn hay cách nấu; nội dung đủ ý, không có ý cấm." }], 0.55, 6.15, 9.55, 0.6, { fontSize: 14 });
  phone(s, "troly.png", 10.45, 1.75, 4.9, "Màn hình Trợ lý bếp trả lời sau khi người dùng nói bị dị ứng tôm");
}
{
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "LLM hiểu câu hỏi, máy chủ giữ ràng buộc sức khỏe",
    "(Duy Anh, khoảng 65 giây)\nBước 1, LLM đọc câu và trả về JSON gồm ý định và điều kiện. Bước giữa, máy chủ loại món có chất dị ứng, sai chế độ ăn hay sai cách nấu, rồi lấy món từ Module B. Bước 2, LLM viết câu trả lời và máy chủ kiểm tra lần cuối: không nhắc món cấm, nguyên liệu cấm, không có số calo lạ.\nCâu chào chỉ tốn 1 lần gọi, câu cần dữ liệu tốn 2.\nTên, cân nặng, mã dị ứng trong hồ sơ không gửi ra ngoài; nhưng điều người dùng tự gõ trong chat thì vẫn đi ra dịch vụ ngoài.", [2]);
  flow(s, [["Người dùng hỏi", "câu tự nhiên, không cần có dấu", SAND, INK], ["1. LLM định tuyến", "trả JSON: ý định, điều kiện", GREEN, WHITE], ["Máy chủ lọc cứng", "dị ứng, chế độ ăn, cách nấu", MAROON, WHITE], ["Module B", "xếp hạng món gần nấu được", ORANGE, INK], ["2. LLM viết", "máy chủ kiểm tra lần cuối", GREEN, WHITE]], 1.65, 1.15);
  label(s, "Ví dụ", 0.55, 3.05);
  table(s, ["Người dùng nói", "Ý định", "Gọi LLM", "Máy chủ làm gì"], [
    ["“Xin chào bạn”", "Chào hỏi", "1", "Trả ngay câu LLM viết"],
    ["“À mà tôi bị dị ứng tôm nhé”", "Khai báo", "1", "Áp dụng cho cả cuộc chat"],
    ["“Hôm nay đói quá, có gì để nấu đây”", "Gợi ý món", "2", "Lọc rồi lấy món từ Module B"],
    ["“Tôi bị tiểu đường thì nên ăn gì”", "Sức khỏe", "2", "Nguyên tắc chung, khuyên hỏi bác sĩ"],
  ], 0.55, 3.42, 7.3, [2.75, 1.1, 0.95, 2.5], { center: [2], boldCol: 1, rowH: 0.58, size: 14, name: "Ví dụ câu hỏi" });
  label(s, "Cấu hình", 8.25, 3.05);
  table(s, ["Thông số", "Giá trị"], [
    ["Mô hình chính", "GLM-5.3 Flash"], ["Dự phòng", "Nemotron 3 Ultra 550B, khi quá 25 s"], ["Sinh văn bản", "nhiệt độ 0.3 khi hiểu, 0.6 khi viết"],
    ["Bộ nhớ chat", "khoảng 12 000 ký tự, 15 ghi nhớ"], ["Số ý định", "12"], ["Kiểm tra cuối", "món, nguyên liệu, số calo"],
  ], 8.25, 3.42, 4.53, [1.45, 3.08], { rowH: 0.45, size: 14, name: "Cấu hình module C" });
}
require("./intent_slide")({ content, flow, txt, bars, table, card, bullets, HEX, SAND, SOFT, INK, WHITE, GREEN, MAROON, ANH });
{
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "0 vi phạm, hiểu đúng 43/44 câu, nhưng trả lời còn chậm",
    "(Duy Anh, khoảng 50 giây)\nEm so ba mô hình trên cùng 44 câu: Lightning nhanh nhất nhưng hiểu sai 10 câu; Ultra hiểu đúng mọi câu nó trả lời nhưng chậm gấp đôi và 5 câu quá hạn; GLM cân bằng nhất. Bản chạy thật dùng GLM, quá 25 giây thì chuyển sang Ultra.\nCả ba đều 0 vi phạm vì ràng buộc nằm ở máy chủ. Tuy vậy 44 câu còn ít: tỉ lệ vi phạm thật vẫn có thể tới 6.6%. Thời gian trung vị 7 giây, chưa đạt mục tiêu 4 giây, do gọi dịch vụ ngoài.", [3]);
  txt(s, "Số câu hiểu đúng ý định, trên 44 câu", 0.55, 1.6, 7, 0.32, { bold: true });
  bars(s, ["Nemotron 3.5 Lightning", "Nemotron 3 Ultra", "GLM-5.3 Flash", "GLM + Ultra (đang dùng)"], [34, 35, 40, 43], [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent2],
    0.45, 1.95, 7.3, 2.6, { dataLabelFormatCode: "0", altText: "Số câu hiểu đúng của từng mô hình" });
  table(s, ["Thời gian trả lời", "Trung vị", "p90", "Câu quá 25 s"], [["Lightning 30B", "6.9 s", "17.4 s", "0"], ["Ultra 550B", "16.9 s", "28.0 s", "5"], ["GLM-5.3 Flash", "8.8 s", "15.4 s", "2"], ["GLM + Ultra", "7.0 s", "17.1 s", "0"]],
    0.55, 4.75, 7.1, [2.6, 1.5, 1.5, 1.5], { center: [1, 2, 3], boldRow: 3, rowH: 0.39, size: 14, name: "Thời gian trả lời" });
  stat(s, "0 / 44", "câu vi phạm ràng buộc sức khỏe", "tỉ lệ thật vẫn có thể tới 6.6%", 8.3, 1.65, 4.48, GREEN);
  stat(s, "97.7%", "hiểu đúng ý định", "mục tiêu từ 90% trở lên", 8.3, 3.3, 4.48, BLUE);
  stat(s, "7.0 s", "thời gian trả lời trung vị", "mục tiêu 4 s; câu chỉ cần 1 lần gọi: 2.8 s", 8.3, 4.95, 4.48, RED);
}

// ---------- 11. Kết luận
pres.addSection({ title: "Kết luận" });
{
  const s = content("Kết luận", "KẾT LUẬN", "Dữ liệu sạch và mô hình vừa đủ đã mang lại phần lớn kết quả",
    "(Duy Anh, khoảng 45 giây)\nBa bài học: chia dữ liệu không rò rỉ trước khi tin con số; luôn so với cách đơn giản nhất; đặt an toàn ở máy chủ chứ không trông vào mô hình ngôn ngữ.\nHạn chế lớn nhất là chưa có người dùng thật: tủ lạnh và gu đều mô phỏng, bộ thử trợ lý còn nhỏ, và trợ lý phụ thuộc dịch vụ ngoài.\nHướng tới: học xếp hạng trực tiếp, thu dữ liệu thật khi người dùng đồng ý, và tự chạy mô hình ngôn ngữ để nhanh và riêng tư hơn. Cảm ơn thầy và các bạn, nhóm xin nghe câu hỏi.");
  [["Bài học", GREEN, ["Chia tập không rò rỉ trước khi tin con số", "Luôn so với cách đơn giản nhất; đã loại bản 61 lớp và bản calo có độ sâu 3D", "Đặt an toàn ở máy chủ, không trông vào LLM"]],
    ["Hạn chế", RED, ["Tủ lạnh và gu còn là mô phỏng, chưa có người dùng thật", "Độ tươi mới chấm rau quả, chưa có thịt cá", "Trợ lý phụ thuộc dịch vụ ngoài, mới thử 44 câu"]],
    ["Hướng phát triển", BLUE, ["Học xếp hạng món trực tiếp theo thứ hạng", "Thu lượt nấu và đánh giá thật, có sự đồng ý", "Tự chạy LLM để dữ liệu không rời hệ thống"]]].forEach(([t, c, items], i) => {
    const x = 0.55 + i * 4.16;
    card(s, x, 1.7, 3.91, 3.95);
    txt(s, t, x + 0.25, 1.88, 3.4, 0.45, { fontSize: 22, bold: true, color: c, fontFace: "+mj-lt" });
    txt(s, bullets(items, 10), x + 0.25, 2.5, 3.45, 3.0, { fontSize: 18 });
  });
  box(s, "Cảm ơn thầy và các bạn đã lắng nghe. Mời đặt câu hỏi!", 0.55, 5.95, 12.23, 0.8, MAROON, WHITE, { fontSize: 20, bold: true, fontFace: "+mj-lt" });
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  if (process.env.APPLY_THEME) {
    const { applyTheme } = require(process.env.APPLY_THEME);
    await applyTheme(OUT, THEME);
  }
  console.log("saved", OUT);
})();
