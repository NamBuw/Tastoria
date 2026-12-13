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
    ph("kicker", "body", 0.55, 0.38, 11, 0.3, { fontSize: 13, bold: true, color: RED, align: "left", valign: "middle" }),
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
const content = (section, kicker, title, notes) => {
  const s = pres.addSlide({ masterName: "NOI_DUNG", sectionTitle: section });
  s.addText(kicker, { placeholder: "kicker" });
  s.addText(title, { placeholder: "title" });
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

// ---------- 4. Cụm 1
pres.addSection({ title: "Module A" });
{
  const s = content("Module A", `MODULE A  ·  CỤM 1  ·  ${NAM}`, "Sai số đếm nguyên liệu giảm từ 1.67 xuống 0.57",
    "(Nam, khoảng 50 giây)\nBản đầu nhận nhầm đồ đã nấu chín và đếm gộp trứng, cà chua. Nhóm thêm ảnh món chín làm mẫu âm, đặt ngưỡng riêng cho từng lớp, đếm hai ngưỡng và phóng to vùng nhỏ. Sai số đếm còn 0.57. Thử lên 61 lớp thì kém đi nên loại. Nấm lạ bị chặn 78 trên 79 mẫu. Độ tươi chia tập theo cụm ảnh gần trùng để không rò rỉ.\nNếu bị hỏi: các cải tiến được thêm cùng lúc, chưa tách riêng từng cái, và các bản khác nhau cả danh sách lớp; điểm độ tươi gần chạm trần nên chỉ hơn CNN thường 0.004 QWK.");
  txt(s, "Sai số đếm trung bình (số vật, càng thấp càng tốt)", 0.55, 1.6, 6.6, 0.32, { bold: true });
  bars(s, ["Bản 1: 13 lớp", "Bản 2: 30 lớp", "Bản 5b: 36 lớp (đang dùng)", "Thử 61 lớp (loại)"], [1.67, 1.62, 0.568, 0.773],
    [HEX.accent5, HEX.accent5, HEX.accent3, HEX.accent5], 0.45, 1.95, 6.8, 2.75, { dataLabelFormatCode: "0.00", altText: "Sai số đếm qua bốn bản" });
  card(s, 0.55, 4.95, 6.6, 1.8);
  txt(s, "Cách làm", 0.8, 5.1, 6.1, 0.3, { bold: true, fontSize: 16 });
  txt(s, bullets(["Thêm ảnh món đã nấu chín làm mẫu âm", "Ngưỡng riêng từng lớp, ưu tiên không báo nhầm", "Đếm hai ngưỡng, phóng to vùng vật nhỏ"]), 0.8, 5.48, 6.1, 1.2);
  stat(s, "0.580", "mAP50", "36/37 lớp hoạt động", 7.65, 1.65, 2.45, BLUE);
  stat(s, "98.7%", "nấm lạ bị chặn", "78/79 mẫu kiểm thử", 7.65, 3.4, 2.45, RED);
  stat(s, "0.993", "QWK độ tươi rau quả", "chia theo cụm ảnh, không rò rỉ", 7.65, 5.15, 2.45, GREEN);
  phone(s, "kho.png", 10.5, 1.75, 4.9, "Màn hình Tủ lạnh của ứng dụng");
}

// ---------- 5. Cụm 2
{
  const s = content("Module A", `MODULE A  ·  CỤM 2  ·  ${NAM}`, "Kết hợp ảnh với kho món giảm 97 kcal so với tra bảng",
    "(Nam, khoảng 50 giây)\nCách phổ biến là nhận ra tên món rồi tra một khẩu phần chuẩn. Với đĩa tự chọn, cách này lệch 225 kcal. Nhóm dự đoán khối lượng và dinh dưỡng từ ảnh rồi hợp nhất với kho món theo độ tin cậy.\nNói thẳng: trên đĩa tự chọn, hợp nhất không chính xác hơn nhìn ảnh thuần; giá trị của nó là tránh lỗi tra bảng và giữ số chuẩn cho món Việt quen thuộc. Kết quả món Việt lấy nhãn từ chính kho món nên không coi là độ chính xác đo bằng cân.");
  txt(s, "Sai số năng lượng trên 160 đĩa tự chọn chưa gặp (kcal)", 0.55, 1.6, 7.4, 0.32, { bold: true });
  bars(s, ["Tra bảng một khẩu phần", "Chỉ nhìn ảnh", "Hợp nhất (đang dùng)"], [225.5, 123.0, 128.2], [HEX.accent5, HEX.accent5, HEX.accent3],
    0.45, 1.95, 7.5, 2.5, { dataLabelFormatCode: "0.0", altText: "Sai số năng lượng của ba cách" });
  [["Nhận món", "SigLIP2, 310 món và 1220 món mở rộng"], ["Đo khẩu phần", "ConvNeXt-Tiny đoán gam, kcal, đạm, bột, béo"], ["Hợp nhất", "Tin ảnh hay kho món tùy độ chắc chắn"]].forEach(([a, b], i) => {
    const x = 0.55 + i * 2.55;
    box(s, two(a, b), x, 4.85, 2.2, 1.75, i === 2 ? BLUE : SOFT, i === 2 ? WHITE : INK);
    if (i < 2) arrow(s, x + 2.2, 5.72, x + 2.55, 5.72);
  });
  stat(s, "47 kcal", "sai số trên đĩa có cân thật", "Nutrition5k, 458 đĩa; đoán trung vị: 168", 8.6, 1.65, 4.18, BLUE);
  stat(s, "16% → 50%", "nhận đúng món ngoài tập đóng", "1200 ảnh món Việt, top-1", 8.6, 3.3, 4.18, GREEN);
  card(s, 8.6, 4.95, 4.18, 1.65);
  txt(s, [{ text: "Cần nói rõ", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "Hợp nhất không hơn nhìn ảnh thuần trên đĩa tự chọn. Lợi ích là tránh lỗi của tra bảng." }], 8.82, 5.12, 3.75, 1.35, { fontSize: 16 });
}

// ---------- 6. Cụm 3
{
  const s = content("Module A", `MODULE A  ·  CỤM 3  ·  ${NAM}`, "Ghép mâm: 96% đúng calo, dùng nhiều đồ sắp hỏng hơn",
    "(Nam, khoảng 45 giây)\nBộ ghép mâm chọn một món mặn, một rau, một canh trên cùng tủ lạnh, cân giữa bốn mục tiêu, rồi xếp lịch nấu song song. Trên 75 tình huống chưa thấy, 96% mâm đúng mức năng lượng, dùng đồ sắp hỏng nhiều hơn 60% so với chỉ chọn món hợp gu nhất.\nHai bài học: trên Food.com, các mô hình học từ lượt thích không hơn rõ cách xếp theo độ phổ biến; và khi gợi ý đồ thay, trộn ba tín hiệu không hơn Skip-gram trên tập test.\nHạn chế: tình huống tủ lạnh và tín hiệu gu là mô phỏng.");
  phone(s, "mam.png", 0.7, 1.75, 4.9, "Màn hình mâm cơm 3 món của ứng dụng");
  txt(s, "Bộ ghép mâm cân bằng 4 mục tiêu", 3.45, 1.62, 5.2, 0.35, { bold: true, fontSize: 17 });
  [["Hợp gu", "xếp hạng gu theo từng người"], ["Cứu đồ sắp hỏng", "ưu tiên theo độ tươi của Cụm 1"], ["Đúng calo", "lệch tối đa 15% so với mục tiêu"], ["Đa dạng", "tránh trùng nguyên liệu, cách nấu"]].forEach(([a, b], i) => {
    const x = 3.45 + (i % 2) * 2.65, y = 2.12 + Math.floor(i / 2) * 1.28;
    card(s, x, y, 2.5, 1.13);
    txt(s, [{ text: a, options: { bold: true, fontSize: 16, color: BLUE, breakLine: true } }, { text: b, options: { fontSize: 14 } }], x + 0.15, y + 0.12, 2.2, 0.95);
  });
  txt(s, "Bài học từ dữ liệu phương Tây", 3.45, 4.9, 5.2, 0.35, { bold: true, fontSize: 17 });
  txt(s, bullets(["Food.com: xếp theo độ phổ biến đã ngang các mô hình học", "Lặp công thức Việt 10 lần: mọi nguyên liệu thử đều có vector", "Trộn 3 tín hiệu đồ thay không hơn Skip-gram"]), 3.45, 5.3, 5.3, 1.5, { fontSize: 14 });
  stat(s, "96%", "mâm đúng mức năng lượng", "75 tình huống mô phỏng chưa thấy", 9.3, 1.65, 3.48, BLUE);
  stat(s, "+60%", "dùng đồ sắp hỏng", "so với chỉ chọn món hợp gu nhất", 9.3, 3.4, 3.48, GREEN);
  stat(s, "5.5 ms", "xếp lịch nấu trên 1 đến 3 bếp", "p95, bộ giải CP-SAT", 9.3, 5.15, 3.48, RED);
}

// ---------- 7. Module B cách làm
pres.addSection({ title: "Module B" });
{
  const s = content("Module B", `MODULE B  ·  CỤM 4  ·  ${DUNG}`, "Chưa có tủ lạnh gắn nhãn, nên nhóm tự sinh dữ liệu",
    "(Dũng, khoảng 45 giây)\nCách cũ xếp món theo phần trăm đồ có sẵn: coi hành lá ngang thịt bò và cho nhiều món cùng điểm. Muốn học thì cần nhãn, nhưng chưa có tủ lạnh nào ghi lại món đã nấu. Nhóm làm ngược: chọn một món, bỏ bớt vài nguyên liệu, đổi sang đồ thay, trộn đồ nhiễu; món gốc là đáp án.\nChia 60/20/20 theo món đích nên món trong tập test chưa bao giờ là đáp án khi huấn luyện. Lặp với 5 seed.");
  phone(s, "nhanh.png", 10.45, 1.75, 4.9, "Màn hình Nấu nhanh của ứng dụng");
  txt(s, "Sinh một tủ lạnh từ món đích", 0.55, 1.62, 9, 0.35, { bold: true, fontSize: 17 });
  [["1", "Chọn món đích", "trong 569 món"], ["2", "Bỏ bớt", "0 đến 2 nguyên liệu"], ["3", "Đổi đồ thay", "thịt băm thành thịt xay"], ["4", "Trộn nhiễu", "3 đến 8 thứ khác"]].forEach(([n, a, b], i) => {
    const x = 0.55 + i * 2.4;
    box(s, [{ text: n, options: { bold: true, fontSize: 22, color: RED, fontFace: "+mj-lt", breakLine: true } }, ...two(a, b)], x, 2.1, 2.1, 1.6, SOFT, INK);
    if (i < 3) arrow(s, x + 2.1, 2.9, x + 2.4, 2.9);
  });
  txt(s, "Chấm điểm từng món qua 3 lớp", 0.55, 4.05, 9, 0.35, { bold: true, fontSize: 17 });
  [["So khớp", "có, thay được hay thiếu, dựa trên 650 cặp đồ thay"], ["Xếp hạng (học máy)", "9 đặc trưng: thiếu đồ chính, gia vị, số nguyên liệu..."], ["Hiển thị", "món đủ đồ lên trước, ẩn món dưới 50%"]].forEach(([a, b], i) => {
    const x = 0.55 + i * 3.22;
    box(s, two(a, b), x, 4.5, 2.87, 1.25, i === 1 ? ORANGE : SOFT, INK);
    if (i < 2) arrow(s, x + 2.87, 5.12, x + 3.22, 5.12);
  });
  txt(s, "Chia theo món đích 60/20/20, 5 seed, mỗi seed 570 truy vấn test. Món test chưa từng là đáp án khi huấn luyện.", 0.55, 6.05, 9.3, 0.6, { color: MUTED });
}

// ---------- 8. Module B kết quả
{
  const s = content("Module B", `MODULE B  ·  CỤM 4  ·  ${DUNG}`, "Xếp hạng tốt hơn hẳn phép đếm: MRR từ 0.287 lên 0.482",
    "(Dũng, khoảng 55 giây)\nMRR cho biết món đúng đứng cao đến đâu, 1 là luôn đứng đầu. Năm họ mô hình đều vượt phép đếm. Logistic Regression chỉ 10 tham số lại tốt nhất trên tập dev nên được chọn; các mô hình cây kém hơn khi gặp món mới.\nKiểm tra thêm: nhóm so với luật tự đặt. Luật tuyến tính 4 trọng số, dò trực tiếp theo MRR, đạt 0.498, nhỉnh hơn mô hình. Nghĩa là dạng tuyến tính là đủ, và phần lớn cải thiện đến từ việc tính tới số nguyên liệu của món. Bước tiếp theo là huấn luyện trực tiếp theo thứ hạng.\nNếu bị hỏi vì sao chưa đổi: phép so này làm sau khi đã xem tập test, cần tập test mới để kết luận.");
  txt(s, "MRR trên món chưa thấy (càng cao càng tốt)", 0.55, 1.6, 7.2, 0.32, { bold: true });
  bars(s, ["Đếm % đồ có sẵn (cách cũ)", "XGBoost", "Random Forest", "HistGradientBoosting", "MLP (neural network)", "Logistic Regression (đang dùng)", "Luật 4 trọng số (so thêm)"],
    [0.287, 0.421, 0.433, 0.444, 0.477, 0.482, 0.498], [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent4, HEX.accent5],
    0.45, 1.95, 7.5, 4.8, { dataLabelFormatCode: "0.000", altText: "MRR của bảy cách xếp hạng" });
  stat(s, "+0.195", "MRR so với phép đếm", "khoảng tin cậy 95%: 0.184 đến 0.207", 8.4, 1.65, 4.38, RED);
  stat(s, "15% → 37%", "món đúng đứng đầu danh sách", "Recall@1", 8.4, 3.2, 4.38, GREEN);
  card(s, 8.4, 4.85, 4.38, 1.75);
  txt(s, [{ text: "Nhóm tự kiểm tra lại", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "Luật tuyến tính 4 trọng số còn nhỉnh hơn. Mô hình tuyến tính là đủ; bước tới là học trực tiếp theo thứ hạng." }], 8.62, 5.02, 3.95, 1.45, { fontSize: 16 });
}

// ---------- 9. Module C luồng
pres.addSection({ title: "Module C" });
{
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "LLM hiểu câu hỏi, máy chủ giữ ràng buộc sức khỏe",
    "(Duy Anh, khoảng 55 giây)\nEm không huấn luyện mô hình ngôn ngữ mà dùng mô hình có sẵn qua NVIDIA NIM. Phần việc là thiết kế luồng. Bước 1, LLM đọc câu và trả về ý định cùng điều kiện. Bước giữa, máy chủ loại món có chất dị ứng, sai chế độ ăn hay sai cách nấu, rồi lấy món từ Module B. Bước 2, LLM viết câu trả lời và máy chủ kiểm tra lần cuối.\nCâu chào chỉ tốn 1 lần gọi, câu cần dữ liệu tốn 2. Tên, cân nặng, mã dị ứng trong hồ sơ và tên chế độ ăn như giảm cân không gửi ra ngoài; nhưng điều người dùng tự gõ trong chat thì vẫn đi ra dịch vụ ngoài.");
  [["Người dùng hỏi", "câu tự nhiên, không cần có dấu", SAND, INK], ["1. LLM định tuyến", "đọc ra ý định và điều kiện món", GREEN, WHITE], ["Máy chủ lọc cứng", "dị ứng, chế độ ăn, cách nấu", MAROON, WHITE], ["Module B", "xếp hạng món gần nấu được", ORANGE, INK], ["2. LLM viết", "từ dữ liệu thật, máy chủ kiểm tra cuối", GREEN, WHITE]].forEach(([a, b, f, c], i) => {
    const x = 0.55 + i * 2.5;
    box(s, two(a, b), x, 1.7, 2.22, 1.4, f, c);
    if (i < 4) arrow(s, x + 2.22, 2.4, x + 2.5, 2.4);
  });
  const R = (v) => v.map((t, i) => ({ text: t, options: { ...rule(0.5, HEX.accent5), bold: i === 1, align: i === 2 ? "center" : "left" } }));
  s.addTable([[head("Người dùng nói"), head("Ý định"), head("Số lần gọi LLM", { align: "center" }), head("Máy chủ làm gì")],
    R(["“Xin chào bạn”", "Chào hỏi", "1", "Trả ngay câu LLM đã viết"]),
    R(["“À mà tôi bị dị ứng tôm nhé”", "Khai báo", "1", "Áp dụng cho cả cuộc chat, hỏi có lưu vào hồ sơ"]),
    R(["“Hôm nay đói quá, có gì để nấu đây”", "Gợi ý món", "2", "Lọc dị ứng, lấy món từ Module B"]),
    R(["“Tôi bị tiểu đường thì nên ăn gì”", "Sức khỏe", "2", "Nguyên tắc chung, khuyên hỏi bác sĩ"])],
    { x: 0.55, y: 3.45, w: 12.23, colW: [4.1, 1.6, 1.8, 4.73], rowH: 0.45, fontSize: 15, color: INK, valign: "middle", margin: [0, 0.08, 0, 0.08], objectName: "Ví dụ câu hỏi" });
  card(s, 0.55, 6.0, 12.23, 0.75);
  txt(s, [{ text: "Riêng tư: ", options: { bold: true } }, { text: "không gửi tên, cân nặng, mã dị ứng trong hồ sơ ra ngoài; người dùng phải đồng ý trước khi dùng." }], 0.8, 6.0, 11.8, 0.75, { valign: "middle" });
}

// ---------- 10. Module C kết quả
{
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "0 vi phạm, hiểu đúng 43/44 câu, nhưng trả lời còn chậm",
    "(Duy Anh, khoảng 50 giây)\nBộ thử gồm 44 câu tiếng Việt tự nhiên trong 18 kịch bản. So ba mô hình: Lightning nhanh nhất nhưng hiểu sai 10 câu; Ultra hiểu đúng mọi câu nó trả lời nhưng chậm gấp đôi và 5 câu quá hạn; GLM cân bằng nhất. Bản chạy thật dùng GLM, quá 25 giây thì chuyển sang Ultra.\nCả ba đều 0 vi phạm vì ràng buộc nằm ở máy chủ. Tuy vậy 44 câu còn ít: tỉ lệ vi phạm thật vẫn có thể tới 6.6%. Thời gian trung vị 7 giây, chưa đạt mục tiêu 4 giây, do gọi dịch vụ ngoài.");
  txt(s, "Số câu hiểu đúng ý định, trên 44 câu", 0.55, 1.6, 7, 0.32, { bold: true });
  bars(s, ["Nemotron 3.5 Lightning", "Nemotron 3 Ultra", "GLM-5.3 Flash", "GLM + Ultra (đang dùng)"], [34, 35, 40, 43], [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent2],
    0.45, 1.95, 7.3, 2.6, { dataLabelFormatCode: "0", altText: "Số câu hiểu đúng của từng mô hình" });
  const r = (v, b) => v.map((t, i) => ({ text: t, options: { ...rule(0.5, HEX.accent5), bold: !!b || i === 0, align: i ? "center" : "left" } }));
  const mid = { align: "center" };
  s.addTable([[head("Thời gian trả lời"), head("Trung vị", mid), head("p90", mid), head("Câu quá 25 s", mid)],
    r(["Lightning", "6.9 s", "17.4 s", "0"]), r(["Ultra", "16.9 s", "28.0 s", "5"]), r(["GLM", "8.8 s", "15.4 s", "2"]), r(["GLM + Ultra", "7.0 s", "17.1 s", "0"], true)],
    { x: 0.55, y: 4.75, w: 7.1, colW: [2.6, 1.5, 1.5, 1.5], rowH: 0.39, fontSize: 14, color: INK, valign: "middle", margin: [0, 0.08, 0, 0.08], objectName: "Thời gian trả lời" });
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
