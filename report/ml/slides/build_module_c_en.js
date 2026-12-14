// English slides of Module C for the group's English deck.
//   node report/ml/slides/build_module_c_en.js [out.pptx]      (needs: npm install pptxgenjs)
// Made to be imported into Google Slides: fonts are named explicitly and bars are shapes, because Google Slides drops
// theme fonts in tables and the category labels of native charts. Intent numbers are read from data/processed/intent.
// STATIC_NUMBERS=1 prints the page numbers of the full deck (21-27) instead of a slide-number field.
const path = require("path");
const PptxGenJS = require("pptxgenjs");
const IMG = (f) => path.join(__dirname, "img", f);
const DATA = (f) => require(path.join(__dirname, "..", "..", "..", "data", "processed", "intent", f));
const OUT = process.argv[2] || path.join(__dirname, "..", "..", "Tastoria-ML-Module-C-EN.pptx");
const R = DATA("results.json"), K = R.ket_qua, F = DATA("finetune.json"), L = DATA("llm_router.json").tom_tat;
const L2 = DATA("llm_router_scenarios.json").tom_tat;

const INK = "2A211B", WHITE = "FFFFFF", MAROON = "7A1F2B", SOFT = "F6F1EC", RED = "B63922", GREEN = "2D6A3E";
const BLUE = "2F5597", ORANGE = "D9822B", SAND = "C9BEB4", MUTED = "64574A";
const BODY = "Calibri", HEAD = "Cambria";
const pres = new PptxGenJS();
pres.layout = "LAYOUT_WIDE";
pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
pres.title = "Tastoria: Module C";
const RECT = pres.shapes.ROUNDED_RECTANGLE;

const txt = (s, t, x, y, w, h, o = {}) =>
  s.addText(t, { x, y, w, h, margin: 0, isTextBox: true, fontFace: BODY, fontSize: 15, color: INK, valign: "top", align: "left", ...o });
const card = (s, x, y, w, h, fill = SOFT) => s.addShape(RECT, { x, y, w, h, rectRadius: 0.09, fill: { color: fill }, line: { type: "none" } });
const box = (s, t, x, y, w, h, fill, color = WHITE, o = {}) =>
  s.addText(t, { x, y, w, h, shape: RECT, rectRadius: 0.08, fill: { color: fill }, color, fontFace: BODY, align: "center", valign: "middle", fontSize: 14, margin: 5, ...o });
const line = (s, x1, y1, x2, y2, arrow = true) =>
  s.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipV: y2 < y1, flipH: x2 < x1,
    line: { color: MUTED, width: 1.5, ...(arrow ? { endArrowType: "triangle" } : {}) },
  });
const two = (a, b, fa = 16, fb = 14) => [{ text: a, options: { bold: true, fontSize: fa, breakLine: true } }, { text: b, options: { fontSize: fb } }];
const bullets = (items, gap = 4) => items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: gap } }));
const stat = (s, num, label, sub, x, y, w, color) => {
  txt(s, num, x, y, w, 0.62, { fontSize: 34, bold: true, color, fontFace: HEAD, valign: "middle" });
  txt(s, [{ text: label, options: { bold: true, breakLine: true } }, { text: sub, options: { color: MUTED, fontSize: 14 } }], x, y + 0.66, w, 0.8);
};
const NO = { type: "none" };
const under = (pt, color) => ({ border: [NO, NO, { type: "solid", pt, color }, NO] });
const table = (s, headers, rows, x, y, w, colW, o = {}) => {
  const { center = [], boldRow = -1, size = 14, rowH = 0.4, name = "Table" } = o;
  const al = (i) => (center.includes(i) ? "center" : "left");
  s.addTable([
    headers.map((t, i) => ({ text: t, options: { bold: true, color: MUTED, fontFace: BODY, fontSize: size, align: al(i), ...under(1, MUTED) } })),
    ...rows.map((r, k) => r.map((t, i) => ({ text: t, options: { fontFace: BODY, ...under(0.5, SAND), bold: i === 0 || k === boldRow, align: al(i) } }))),
  ], { x, y, w, colW, rowH: [0.38, ...rows.map(() => rowH)], fontFace: BODY, fontSize: size, color: INK, valign: "middle", margin: [0.03, 0.08, 0.03, 0.08], objectName: name });
};
const label = (s, t, x, y, w = 6) => txt(s, t, x, y, w, 0.34, { bold: true, fontSize: 17 });
// horizontal bars drawn as shapes: rows = [label, share 0..1, value text, colour, extra text]
const bars = (s, rows, x, y, o) => {
  const { labelW, barW, step, h } = o;
  rows.forEach(([name, v, value, color, extra], i) => {
    const yy = y + i * step, strong = i === rows.length - 1;
    txt(s, name, x, yy, labelW - 0.12, h, { align: "right", valign: "middle", fontSize: 14, bold: strong });
    s.addShape(pres.shapes.RECTANGLE, { x: x + labelW, y: yy, w: Math.max(0.02, barW * v), h, fill: { color }, line: { type: "none" }, objectName: `Bar ${name}` });
    txt(s, value, x + labelW + barW * v + 0.1, yy, 0.8, h, { bold: true, fontSize: 14, valign: "middle" });
    if (extra) txt(s, extra, x + labelW + barW + 0.95, yy, 1.1, h, { fontSize: 14, valign: "middle", align: "center", bold: strong });
  });
};
const STEPS = ["Problem", "Data", "Method", "Results"];
const slide = (no, kicker, title, steps, notes) => {
  const s = pres.addSlide();
  s.background = { color: WHITE };
  s.addImage({ path: IMG("ptit.png"), x: 12.18, y: 0.35, w: 0.6, h: 0.763, altText: "PTIT logo" });
  txt(s, kicker, 0.55, 0.38, 6.6, 0.3, { fontSize: 13, bold: true, color: RED, valign: "middle" });
  txt(s, title, 0.55, 0.7, 11.4, 0.65, { fontSize: 28, bold: true, fontFace: HEAD, valign: "middle" });
  if (steps)
    STEPS.forEach((t, i) => {
      const on = steps.includes(i);
      box(s, t, 7.3 + i * 1.16, 0.36, 1.1, 0.32, on ? MAROON : SOFT, on ? WHITE : MUTED, { fontSize: 12, bold: on, margin: 0 });
    });
  txt(s, "PTIT  ·  Machine Learning  ·  E23TTNT01 – Group 1", 0.55, 7.02, 7, 0.28, { fontSize: 11, color: MUTED });
  if (process.env.STATIC_NUMBERS) txt(s, String(no), 12.08, 7.02, 0.6, 0.28, { fontSize: 11, color: MUTED, align: "right" });
  else s.slideNumber = { x: 12.18, y: 7.02, w: 0.6, h: 0.28, fontFace: BODY, fontSize: 11, color: MUTED, align: "right" };
  if (notes) s.addNotes(notes);
  return s;
};
const C = "MODULE C  ·  CLUSTER 5  ·  LÊ DUY ANH";
const pct = (v) => (100 * v + 1e-6).toFixed(1) + "%", f2 = (v) => v.toFixed(2), f3 = (v) => (v + 1e-6).toFixed(3);
const mean = (k) => F.chay.reduce((a, r) => a + r[k], 0) / F.chay.length;
const svm = K.linear_svm, llm = L.dung / L.tong, set2 = (m) => `${K[m].bo_kich_ban.dung} / ${K[m].bo_kich_ban.tong}`;
const e5 = F.chay.map((r) => r.bo_kich_ban.dung);

// ---------- 21 problem and data
{
  const s = slide(21, C, "Ask in plain language, never break a health constraint", [0, 1],
    "(Duy Anh, khoảng 45 giây)\nNgười dùng hỏi bằng lời, trợ lý phải trả lời hợp tủ lạnh, dị ứng và chế độ ăn. Việc khó đầu tiên là hiểu người dùng muốn gì: một câu thuộc loại nào trong 12 ý định.\nChưa có dữ liệu tiếng Việt có nhãn, nên em cho GLM sinh 1.728 câu, lọc còn 1.710 câu để huấn luyện. 240 câu test do một AI khác viết, cố ý nói vòng. 44 câu còn lại dùng để thử cả hệ thống.\nNếu bị hỏi: câu test chưa phải câu của người dùng thật, đây là hạn chế em sẽ nói ở cuối.");
  box(s, two("Input", "question and user profile", 14, 15), 0.55, 1.65, 2.3, 1.35, SAND, INK);
  line(s, 2.85, 2.32, 3.2, 2.32);
  box(s, two("Output", "answer and cards of allowed dishes", 14, 15), 3.2, 1.65, 2.8, 1.35, GREEN);
  card(s, 6.3, 1.65, 3.8, 1.35);
  txt(s, two("Why it is hard", "indirect wording, slang, no diacritics; an LLM can invent dishes or forget allergies", 14, 14), 6.48, 1.65, 3.44, 1.35, { valign: "middle" });
  label(s, "Data: labelled questions, lookup tables, test chats", 0.55, 3.25, 9);
  table(s, ["Data", "Used for", "Size"], [
    ["Intent questions, train", "Train the intent models; 12 intents × 12 writing styles", "1,710 questions"],
    ["Intent questions, test", "Compare all models; another author, indirect wording", "240 questions"],
    ["Recipes, fridge, profile", "Server looks up and filters before the LLM answers", "569 dishes"],
    ["Conversation test set", "End to end: no diacritics, negation, multi-turn", "44 questions, 20 chats"],
    ["Test profiles", "None, allergy, vegetarian, weight loss, less fried", "5 profiles"],
  ], 0.55, 3.62, 9.55, [2.45, 4.75, 2.35], { rowH: 0.43, name: "Module C data" });
  txt(s, [{ text: "Training questions are generated: ", options: { bold: true } }, { text: "we found no public labelled Vietnamese cooking questions." }], 0.55, 6.42, 9.55, 0.35, { fontSize: 14 });
  const h = 4.9, w = (h * 585) / 1266;
  s.addShape(RECT, { x: 10.37, y: 1.67, w: w + 0.16, h: h + 0.16, rectRadius: 0.12, fill: { color: INK }, line: { type: "none" } });
  s.addImage({ path: IMG("troly.png"), x: 10.45, y: 1.75, w, h, altText: "The assistant answering after the user says they are allergic to shrimp" });
}
// ---------- 22 router diagram
{
  const s = slide(22, C, "The router picks one of 12 paths for every question", [2],
    "(Duy Anh, khoảng 50 giây)\nMọi câu hỏi đi qua router trước. Router đọc câu và chọn 1 trong 12 ý định.\nNhánh trên, 4 ý định đơn giản: chào hỏi, ngoài chủ đề, xem tủ, khai báo dị ứng. Trả lời ngay, chỉ 1 lần gọi LLM.\nNhánh dưới, 8 ý định cần dữ liệu: máy chủ lọc món cấm, lấy dữ liệu, rồi LLM viết câu trả lời, máy chủ kiểm tra lần cuối. Tổng cộng 2 lần gọi.\nPhần so sánh mô hình ở slide sau chỉ nằm ở ô router này.");
  box(s, two("User question", "plus chat and memory", 15, 13), 0.55, 3.35, 1.75, 1.15, SAND, INK);
  line(s, 2.3, 3.92, 2.6, 3.92);
  box(s, two("1. Router", "which intent? which conditions?", 17, 13), 2.6, 3.1, 1.95, 1.65, GREEN);
  txt(s, "the step where we compare models", 2.45, 4.83, 2.25, 0.5, { fontSize: 13, italic: true, color: GREEN, align: "center", bold: true });
  line(s, 4.55, 3.92, 4.8, 3.92, false); line(s, 4.8, 2.35, 4.8, 5.0, false);
  line(s, 4.8, 2.35, 5.05, 2.35); line(s, 4.8, 5.0, 5.05, 5.0);
  const chips = (items, x, y, cw, ch, cols) => items.forEach((t, i) =>
    box(s, t, x + (i % cols) * (cw + 0.1), y + Math.floor(i / cols) * (ch + 0.1), cw, ch, WHITE, INK, { fontSize: 13, margin: 2 }));
  card(s, 5.05, 1.6, 7.73, 1.5);
  txt(s, "4 simple intents: 1 LLM call", 5.25, 1.68, 5, 0.32, { bold: true });
  chips(["Greeting", "Off topic", "List my fridge", "Declare allergy"], 5.25, 2.08, 1.35, 0.8, 4);
  line(s, 11.0, 2.48, 11.2, 2.48);
  box(s, "Answer at once", 11.2, 2.08, 1.4, 0.8, MAROON, WHITE, { bold: true });
  card(s, 5.05, 3.3, 7.73, 2.95);
  txt(s, "8 intents that need data: 2 LLM calls", 5.25, 3.38, 6, 0.32, { bold: true });
  chips(["Suggest a dish", "Specific dish", "Follow-up", "How to cook", "Nutrition", "Health", "Buy or eat out", "About this chat"], 5.25, 3.78, 1.76, 0.4, 4);
  line(s, 6.1, 4.69, 6.1, 4.94);
  const st = [["Hard filter", "allergy, diet, cooking method", MAROON, WHITE], ["Get the data", "Module B ranking, recipes, diary", ORANGE, INK], ["2. LLM writes", "from that data only", GREEN, WHITE], ["Final check", "dishes, ingredients, calories", MAROON, WHITE]];
  st.forEach(([a, b, f, c], i) => {
    const x = 5.25 + i * 1.86;
    box(s, two(a, b, 14, 12), x, 4.95, 1.7, 1.1, f, c, { margin: 3 });
    if (i < 3) line(s, x + 1.7, 5.5, x + 1.86, 5.5);
  });
  txt(s, [{ text: "If something fails: ", options: { bold: true, color: INK } }, { text: "GLM slower than 25 s → Nemotron 3 Ultra; unreadable JSON twice → older tool-calling loop; failed final check → one rewrite, then text from data." }], 0.55, 6.42, 12.23, 0.5, { fontSize: 13, color: MUTED });
}
// ---------- 23 how the LLM solves it: a real question
{
  const s = slide(23, C, "How the LLM solves it: one real question, step by step", [2],
    "(Duy Anh, khoảng 50 giây)\nĐây là một câu chạy thật trên hệ thống: đói quá, mình dị ứng tôm, có gì nấu nhanh dưới 20 phút không.\nLLM đọc ra bốn ý trong một câu: muốn gợi ý món, dị ứng giáp xác, tối đa 20 phút, và đang đói. Mô hình phân loại chỉ trả được ý định, không lấy được ba ý còn lại.\nMáy chủ loại 92 món có tôm, cua, mực, nghêu rồi Module B xếp hạng món còn lại. LLM chỉ viết câu trả lời từ bốn món đó.\nĐiểm chính: LLM hiểu và viết, còn món nào được ăn là máy chủ quyết định.");
  card(s, 0.55, 1.6, 12.23, 0.75, SAND);
  txt(s, [{ text: "“Đói quá, mình dị ứng tôm, có gì nấu nhanh dưới 20 phút không”", options: { bold: true, fontSize: 17 } }, { text: "   Starving, allergic to shrimp, anything quick under 20 minutes?", options: { fontSize: 14 } }], 0.75, 1.6, 11.85, 0.75, { valign: "middle" });
  const X = [0.55, 4.75, 8.95], W = 3.83, Y = 2.65, H = 3.5;
  [["1. LLM reads", GREEN], ["Server decides", MAROON], ["2. LLM writes", GREEN]].forEach(([t, f], i) => {
    card(s, X[i], Y, W, H); box(s, t, X[i], Y, W, 0.5, f, WHITE, { bold: true, fontSize: 17 });
    if (i < 2) line(s, X[i] + W, Y + H / 2, X[i + 1], Y + H / 2);
  });
  const kv = [["intent", "suggest a dish"], ["allergy", "crustaceans"], ["max time", "20 minutes"], ["appetite", "larger than usual"]];
  kv.forEach(([a, b], i) => {
    txt(s, a, 0.75, 3.35 + i * 0.5, 1.2, 0.4, { color: MUTED, valign: "middle" });
    txt(s, b, 1.95, 3.35 + i * 0.5, 2.35, 0.4, { bold: true, valign: "middle", fontSize: 16 });
  });
  txt(s, "Four facts from one sentence. A classifier returns only the first.", 0.75, 5.45, 3.45, 0.6, { fontSize: 14, color: MUTED });
  txt(s, bullets(["Removes 92 dishes with shrimp, crab, squid or clams", "Module B ranks the rest by what is in the fridge", "Keeps 4 dishes: all ready to cook, all under 20 minutes"], 8), 4.95, 3.35, 3.45, 2.6, { fontSize: 16 });
  txt(s, [{ text: "“Trứng ốp la, chỉ 7 phút… Đậu phụ rán tẩm hành, 19 phút, nhiều đạm nên no lâu”", options: { italic: true, breakLine: true, paraSpaceAfter: 8 } }, { text: "Fried eggs, 7 min… Fried tofu with spring onion, 19 min, high in protein", options: { color: MUTED, fontSize: 14, breakLine: true, paraSpaceAfter: 8 } }, { text: "Offers a button to save the allergy to the profile.", options: { fontSize: 14 } }], 9.15, 3.35, 3.45, 2.7, { fontSize: 16 });
  txt(s, [{ text: "The LLM understands and writes; the server decides what is allowed. ", options: { bold: true } }, { text: "Main model GLM-5.3 Flash; temperature 0.3 to read, 0.6 to write.", options: { color: MUTED } }], 0.55, 6.38, 12.23, 0.4, { fontSize: 15 });
}
// ---------- 24 models compared
{
  const s = slide(24, C, "Do we need an LLM to understand? Seven ways compared", [1, 2],
    "(Duy Anh, khoảng 50 giây)\nCâu hỏi: để chọn đúng ý định, có cần LLM không, hay một mô hình nhỏ tự huấn luyện là đủ?\nEm so bốn nhóm. Luật từ khóa, không học. Bốn mô hình cổ điển trên TF-IDF, học từ đầu. Một encoder họ BERT là multilingual-e5-small, đã học sẵn, em tinh chỉnh tiếp. Và LLM, chỉ đọc lời hướng dẫn.\nCấu hình chọn bằng kiểm chứng chéo 5 phần. Riêng encoder chạy lâu nên chỉ dùng phần chia đầu: 1.355 câu train, 355 câu kiểm chứng.\nNếu bị hỏi: bản đầu của encoder chỉ đúng 9% câu không dấu, em thêm bản bỏ dấu của mỗi câu vào tập train.");
  const steps = [["Generate", "1,728 labelled questions", SAND, INK], ["Clean", "1,710 left, copies and errors out", SOFT, INK], ["Train and tune", "5-fold cross-validation", GREEN, WHITE], ["Test", "240 questions, another author", MAROON, WHITE]];
  steps.forEach(([a, b, f, c], i) => {
    const w = 2.82, x = 0.55 + i * (w + 0.317);
    box(s, two(a, b, 15, 13), x, 1.6, w, 0.9, f, c);
    if (i < 3) line(s, x + w, 2.05, x + w + 0.317, 2.05);
  });
  const ms = () => "< 1 ms";
  table(s, ["Method", "How it reads a question", "Trained by us?", "Best setting", "Validation F1", "Time"], [
    ["Keyword rules", "looks for listed words", "no", "12 hand-written rules", f3(K.luat_tu_khoa.cv_macro_f1), ms()],
    ["Naive Bayes", "weights words and word pairs (TF-IDF)", "from scratch", `alpha = ${K.naive_bayes.cfg.alpha}`, f3(K.naive_bayes.cv_macro_f1), ms()],
    ["MLP", "same features, small neural network", "from scratch", `64 units, alpha = ${K.mlp.cfg.alpha}`, f3(K.mlp.cv_macro_f1), ms()],
    ["Logistic regression", "same features, linear", "from scratch", `C = ${K.logistic_regression.cfg.C}`, f3(K.logistic_regression.cv_macro_f1), ms()],
    ["Linear SVM", "same features, linear", "from scratch", `C = ${svm.cfg.C}`, f3(svm.cv_macro_f1), ms()],
    ["Encoder (BERT family)", "turns the sentence into a meaning vector", "fine-tuned", `multilingual-e5-small, lr ${F.chon.lr.toExponential()}, ${F.chon.epoch} epochs, batch ${F.batch}`, f3(F.chon.dev_macro_f1) + " *", `${mean("ms_moi_cau").toFixed(0)} ms`],
    ["LLM", "reads our written instructions", "no", "GLM-5.3 Flash, temperature 0.3", "–", `${L.trung_vi_s.toFixed(1)} s`],
  ], 0.55, 2.75, 12.23, [2.1, 3.5, 1.4, 3.23, 1.2, 0.8], { center: [4, 5], rowH: 0.43, size: 13.5, name: "Models compared" });
  txt(s, "F1 is the macro average over 12 intents.  * One validation fold (1,355 train, 355 validation); the others use all five folds.", 0.55, 6.5, 12.23, 0.35, { fontSize: 13, color: MUTED });
}
// ---------- 25 accuracy
{
  const s = slide(25, C, `The LLM reads ${pct(llm)} right; trained models stop near 69%`, [3],
    `(Duy Anh, khoảng 55 giây)\nTrên 240 câu nói vòng: luật từ khóa ${pct(K.luat_tu_khoa.accuracy)}, SVM ${pct(svm.accuracy)}, encoder ${pct(mean("accuracy"))}, LLM ${pct(llm)}. Encoder không hơn SVM.\nTrên 45 câu nói thẳng thì luật từ khóa và SVM bằng nhau, đều 38 câu. LLM đúng 44. Vậy mô hình tự huấn luyện chỉ hơn luật ở câu nói vòng, còn LLM tốt nhất ở cả hai.\nBài học: SVM đạt F1 ${f2(svm.cv_macro_f1)} khi kiểm chứng, sang câu của tác giả khác còn ${f2(svm.macro_f1)}. Nó học giọng văn của máy sinh dữ liệu.\nVì vậy app dùng LLM, chấp nhận chậm hơn.`);
  txt(s, "Share of questions with the right intent", 0.55, 1.55, 5, 0.32, { bold: true });
  txt(s, "240 indirect questions", 2.75, 1.95, 3.4, 0.3, { fontSize: 13, color: MUTED });
  txt(s, "45 direct\nquestions", 7.0, 1.72, 1.1, 0.5, { fontSize: 13, color: MUTED, align: "center" });
  const rows = [["Keyword rules", "luat_tu_khoa"], ["Naive Bayes", "naive_bayes"], ["MLP", "mlp"], ["Logistic regression", "logistic_regression"], ["Linear SVM", "linear_svm"]]
    .map(([n, k]) => [n, K[k].accuracy, pct(K[k].accuracy), SAND, set2(k)]);
  rows.push(["Encoder (fine-tuned)", mean("accuracy"), pct(mean("accuracy")), BLUE, `${Math.min(...e5)}–${Math.max(...e5)} / 45`]);
  rows.push(["LLM (in the app)", llm, pct(llm), GREEN, `${L2.dung} / ${L2.tong}`]);
  bars(s, rows, 0.55, 2.35, { labelW: 2.2, barW: 3.3, step: 0.6, h: 0.42 });
  txt(s, "Encoder: mean of 3 runs. The 45 direct questions come from our chat tests and were known when the rules and the LLM instructions were written.", 0.55, 6.5, 7.6, 0.45, { fontSize: 12, color: MUTED });
  stat(s, `+${(100 * (llm - svm.accuracy)).toFixed(0)} points`, "LLM over the best trained model", `${L.dung} of ${L.tong} right; 95% CI 92.5% to 97.7%`, 8.6, 1.6, 4.18, GREEN);
  stat(s, `${f2(svm.cv_macro_f1)} → ${f2(svm.macro_f1)}`, "SVM F1, validation to test", "it learned the generator’s wording", 8.6, 3.15, 4.18, RED);
  card(s, 8.6, 4.75, 4.18, 1.95);
  txt(s, [{ text: "Why the LLM stays in the app", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "Best on both sets, and it also extracts the conditions (allergy, time). The price is 3.5 s instead of milliseconds." }], 8.82, 4.87, 3.75, 1.7, { fontSize: 15, valign: "middle" });
}
// ---------- 26 end to end
{
  const s = slide(26, C, "End to end: 0 violations, 43 of 44 intents, but still slow", [3],
    "(Duy Anh, khoảng 45 giây)\nĐã chọn dùng LLM thì dùng LLM nào? Em chạy cả hệ thống trên 44 câu. Lightning nhanh nhất nhưng hiểu sai 10 câu. Ultra hiểu đúng mọi câu nó trả lời nhưng chậm gấp đôi. GLM cân bằng nhất, quá 25 giây thì chuyển sang Ultra: đúng 43 trên 44.\nKhông có câu nào vi phạm dị ứng hay chế độ ăn, vì máy chủ lọc. 44 câu còn ít nên tỉ lệ thật vẫn có thể tới 6,6%.\nThời gian trung vị 7 giây, chưa đạt mục tiêu 4 giây.\nNếu bị hỏi: lần đo này app còn 10 ý định, sau đó em thêm 2 ý định nữa.");
  txt(s, "Which LLM? Questions with the right intent, out of 44", 0.55, 1.6, 7, 0.32, { bold: true });
  bars(s, [["Nemotron 3.5 Lightning", 34, SAND], ["Nemotron 3 Ultra", 35, SAND], ["GLM-5.3 Flash", 40, SAND], ["GLM + Ultra (in the app)", 43, GREEN]].map(([n, v, c]) => [n, v / 44, String(v), c]), 0.55, 2.1, { labelW: 2.45, barW: 4.4, step: 0.6, h: 0.42 });
  table(s, ["Response time", "Median", "p90", "Over 25 s"], [["Lightning 30B", "6.9 s", "17.4 s", "0"], ["Ultra 550B", "16.9 s", "28.0 s", "5"], ["GLM-5.3 Flash", "8.8 s", "15.4 s", "2"], ["GLM + Ultra", "7.0 s", "17.1 s", "0"]],
    0.55, 4.7, 7.1, [2.6, 1.5, 1.5, 1.5], { center: [1, 2, 3], boldRow: 3, rowH: 0.38, name: "Response time" });
  stat(s, "0 / 44", "health constraint violations", "true rate could still be up to 6.6%", 8.3, 1.65, 4.48, GREEN);
  stat(s, "97.7%", "intent understood", "target: at least 90%", 8.3, 3.3, 4.48, BLUE);
  stat(s, "7.0 s", "median response time", "target 4 s; one-call questions: 2.8 s", 8.3, 4.95, 4.48, RED);
  txt(s, "One run per LLM, measured when the router had 10 intents.", 0.55, 6.7, 7, 0.28, { fontSize: 12, color: MUTED });
}
// ---------- 27 limitations
{
  const s = slide(27, C, "Five limitations, and what we would do about each", [3],
    "(Duy Anh, khoảng 50 giây)\nHạn chế lớn nhất là dữ liệu: câu train và câu test đều do AI viết, chưa có người dùng thật. Hướng giải quyết là thu câu hỏi thật khi người dùng đồng ý, rồi gán nhãn bằng người.\nThứ hai là chậm. Ý tưởng là đặt encoder nhỏ phía trước: câu chào hay xem tủ mà nó rất chắc chắn thì trả lời ngay trong vài mili giây; còn lại, nhất là câu có dị ứng, vẫn đưa LLM.\nThứ ba, nội dung chat đi ra dịch vụ ngoài, nên về sau cần tự chạy LLM.\nCác hướng này là đề xuất, em chưa làm.");
  table(s, ["", "Limitation today", "Proposed solution (not built yet)"], [
    ["Data", "Training and test questions were written by AI; trained models fall from 0.93 to 0.68 F1 on new wording", "Collect real questions with consent, label them by hand, then retrain"],
    ["Speed", "Median 7.0 s against a 4 s target, because data questions need two LLM calls", "A small encoder answers greetings and fridge lists when very sure; everything else, above all allergies, still goes to the LLM"],
    ["Privacy", "Chat text leaves our server for an external LLM service", "Host the LLM ourselves"],
    ["Evaluation", "44 chat questions, one run; labels not checked by a second person", "At least 60 questions × 3 runs, graded by people"],
    ["Unknown dishes", "For dishes outside our 569, allergy labels come from the LLM and can be wrong", "Add these dishes to the knowledge base; until then the app shows a warning"],
  ], 0.55, 1.6, 12.23, [1.7, 5.25, 5.28], { rowH: 0.82, size: 15, name: "Limitations and solutions" });
  txt(s, "First step: collect real questions. The small encoder already answers in 5 ms, but we cannot trust it without them.", 0.55, 6.4, 12.23, 0.4, { fontSize: 15, bold: true, color: GREEN });
}
pres.writeFile({ fileName: OUT }).then(() => console.log("saved", OUT));
