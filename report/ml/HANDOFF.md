# Báo cáo ML tổng hợp (tiếng Anh): trạng thái 14/12/2026

**Đã xong:** `report/Tastoria-ML-Report-Group1.docx` và `.pdf` (53 trang).

## Dựng lại sau khi sửa
1. Sửa nội dung trong `report/ml/report_en.md` (không sửa thẳng docx, vì sẽ bị ghi đè).
2. `python report/ml/diagrams_en.py` và `python report/ml/figures_en.py` nếu đổi hình.
3. `python report/ml/build_docx.py`
4. `powershell -ExecutionPolicy Bypass -File report/ml/export_pdf.ps1 report/Tastoria-ML-Report-Group1.docx "<đường dẫn tuyệt đối>.pdf"`

Số của bảng luật tự đặt (Module B) lấy thẳng từ `data/processed/pantry_match/rule_baseline.json` qua `{rule:...}`.

## Chỗ khác với hai báo cáo gốc (cần Nam và Dũng xác nhận)
- Bảng Food.com và bảng thay thế nguyên liệu dùng số trong `data/processed/recsys/{test,cold}.json` và `substitution/results.json`.
- Công thức độ khẩn cấp viết theo code (`pantry/urgency.py`); công thức cũ cho "use soon" nặng hơn "use now".
- Hàm mục tiêu ghép mâm là tổng điểm gu, không phải trung bình, theo `meal/composer.py`.
- Trọng số mâm (16, 2, 1) là lệch khỏi quy tắc đăng ký trước (chọn 64, 0, 0,5).
- Module B: luật tuyến tính 4 trọng số đạt MRR 0,498, hơn LR 0,482.
- Số Cụm 1–2 lấy từ báo cáo của Nam, đã đối chiếu từng số, khớp.
- Tên giảng viên: đã được Duy Anh xác nhận.

## Slide thuyết trình
`report/Tastoria-ML-Slides-Group1.pptx` (và `.pdf`), 20 slide tiếng Việt (mỗi cụm 3 slide: bài toán + dữ liệu, phương pháp, kết quả), có lời thoại trong phần ghi chú. Sửa thẳng trong PowerPoint được.
Dựng lại từ mã: `python report/ml/slides/prepare_images.py`, rồi `node report/ml/slides/build_slides.js` (cần `pptxgenjs`); dựng lại sẽ ghi đè bản sửa tay.

## Cập nhật tối 14/12/2026: Module C có phần huấn luyện
- Báo cáo mục 5.8 và slide 18: huấn luyện bộ phân loại 12 ý định rồi so với router LLM. Code `ml/src/tastoria_ml/intent/`, số liệu `data/processed/intent/*.json`; slide 18 (`slides/intent_slide.js`) và hình `c2` tự đọc số từ đó.
- Sửa "18 kịch bản" thành 20, theo `assistant_eval.json`. Slide 17 ghi 12 ý định và nhiệt độ 0,3 / 0,6 theo app hiện tại; bài thử 44 câu chạy khi app còn 10 ý định và nhiệt độ 0,3.
- 240 câu test do Claude viết, nhãn chưa có người thứ hai kiểm tra.
- `build_slides.js` không tự gắn màu chủ đề nếu thiếu `APPLY_THEME`; lần này chép `ppt/theme/theme1.xml` và hai slide layout từ bản cũ.
