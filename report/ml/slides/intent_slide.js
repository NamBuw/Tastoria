// Slide "Tự huấn luyện bộ hiểu ý định, rồi so với LLM" của Module C. Mọi con số đọc từ data/processed/intent/*.json.
const path = require("path");
const read = (f) => require(path.join(__dirname, "..", "..", "..", "data", "processed", "intent", f));

module.exports = ({ content, flow, txt, bars, table, card, bullets, HEX, SAND, SOFT, INK, WHITE, GREEN, MAROON, ANH }) => {
  const { ket_qua: R, du_lieu: D } = read("results.json"), F = read("finetune.json"), L = read("llm_router.json").tom_tat;
  const pct = (v) => (100 * v + 1e-6).toFixed(1) + "%", mean = (k) => F.chay.reduce((a, r) => a + r[k], 0) / F.chay.length;
  const n = (v) => String(v).replace(/(\d)(?=(\d{3})+$)/g, "$1 ");
  const svm = R.linear_svm, bert = mean("accuracy"), llm = L.dung / L.tong;
  const s = content("Module C", `MODULE C  ·  CỤM 5  ·  ${ANH}`, "Tự huấn luyện bộ hiểu ý định, rồi so với LLM",
    `(Duy Anh, khoảng 60 giây)\nCâu hỏi đặt ra: có cần tới LLM để hiểu ý định không, hay một mô hình nhỏ tự huấn luyện là đủ? Em huấn luyện hai nhóm: mô hình cổ điển trên TF-IDF, học từ đầu; và một transformer đa ngữ cùng họ với BERT, đã học sẵn, em tinh chỉnh tiếp. Cấu hình chọn bằng dữ liệu kiểm chứng, tập test chỉ dùng để chấm.\nTất cả làm cùng 240 câu test: luật từ khóa đúng ${pct(R.luat_tu_khoa.accuracy)}, SVM ${pct(svm.accuracy)}, transformer ${pct(bert)}, LLM ${pct(llm)}. LLM chậm hơn nhiều nhưng hiểu đúng hơn rõ rệt, nên app dùng LLM.\nBài học: SVM đạt macro-F1 ${svm.cv_macro_f1.toFixed(2)} khi kiểm chứng chéo trên câu cùng nguồn, sang câu của tác giả khác chỉ còn ${svm.macro_f1.toFixed(2)}. Điểm đo trên dữ liệu sinh tự động dễ bị ảo.\nNếu bị hỏi: câu train do GLM sinh, cùng mô hình với router; câu test do Claude viết, chưa phải câu của người dùng thật. Transformer lấy trung bình ${F.chay.length} seed. Mỗi câu hỏi riêng, không có đoạn chat trước.\nNếu bị hỏi luật từ khóa có tệ vậy không: trên 45 câu nói thẳng của bộ thử hội thoại, luật từ khóa và SVM đều đúng 38 câu, LLM đúng 44. Mô hình tự huấn luyện chỉ hơn luật rõ rệt ở câu nói vòng.`, [2, 3]);
  flow(s, [["Sinh câu có nhãn", "12 ý định × 12 kiểu nói", SAND, INK], ["Làm sạch", `${n(D.train.sinh_ra)} còn ${n(D.train.con_lai)} câu`, SOFT, INK], ["Huấn luyện", "chọn tham số bằng kiểm chứng", GREEN, WHITE], ["Chấm test", `${D.test} câu, tác giả khác viết`, MAROON, WHITE]], 1.6, 0.95);
  txt(s, `Tỉ lệ hiểu đúng ý định trên ${D.test} câu test`, 0.55, 2.8, 6.4, 0.32, { bold: true });
  bars(s, ["Luật từ khóa", "Naive Bayes", "MLP", "Logistic Regression", "SVM tuyến tính", "Transformer tinh chỉnh", "LLM (app đang dùng)"],
    [R.luat_tu_khoa.accuracy, R.naive_bayes.accuracy, R.mlp.accuracy, R.logistic_regression.accuracy, svm.accuracy, bert, llm],
    [HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent5, HEX.accent3, HEX.accent2], 0.45, 3.1, 6.5, 3.75, { dataLabelFormatCode: "0.0%", altText: "Tỉ lệ hiểu đúng ý định của bảy cách làm" });
  table(s, ["Mô hình", "Cấu hình được chọn", "Mỗi câu"], [
    ["SVM tuyến tính", `TF-IDF từ 1–2 gram, C = ${svm.cfg.C}`, "< 1 ms"],
    ["Transformer", `multilingual-e5-small, lr ${F.chon.lr.toExponential()}, ${F.chon.epoch} epoch, batch ${F.batch}`, `${mean("ms_moi_cau").toFixed(0)} ms`],
    ["LLM", "GLM-5.3 Flash, không huấn luyện", `${L.trung_vi_s.toFixed(1)} s`],
  ], 7.25, 2.8, 5.53, [1.5, 3.08, 0.95], { center: [2], boldRow: 2, rowH: 0.55, size: 14, name: "Mô hình hiểu ý định" });
  card(s, 7.25, 5.2, 5.53, 1.55);
  txt(s, bullets([`SVM: macro-F1 ${svm.cv_macro_f1.toFixed(2)} khi kiểm chứng chéo, còn ${svm.macro_f1.toFixed(2)} trên test: học theo giọng văn hơn là hiểu câu`, "Chọn LLM vì hiểu đúng hơn, chấp nhận chậm hơn"]), 7.47, 5.3, 5.1, 1.35, { valign: "middle", fontSize: 15 });
};
