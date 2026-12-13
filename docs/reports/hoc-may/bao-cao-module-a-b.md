# BÁO CÁO NGHIÊN CỨU HỌC MÁY — CỤM 4 VÀ CỤM 5
# XẾP HẠNG MÓN GẦN NẤU ĐƯỢC TỪ TỦ LẠNH VÀ TRỢ LÝ BẾP HỘI THOẠI CÓ RÀNG BUỘC SỨC KHỎE

Báo cáo này viết theo cùng khuôn với [Báo cáo nghiên cứu học máy Tastoria](Bao-cao-Nghien-cuu-Hoc-May-Tastoria.md)
(Cụm 1–3: nhận diện, dinh dưỡng, khẩu vị và ghép mâm) để ghép thành một báo cáo chung. Hai cụm ở đây là hai "điểm nối mở
rộng" trong sơ đồ 1.3 của báo cáo đó:

- **Cụm 4 — Module A: xếp hạng món gần nấu được** (học máy có giám sát trên dữ liệu tự sinh);
- **Cụm 5 — Module B: trợ lý bếp hội thoại** (mô hình ngôn ngữ lớn có sẵn, đặt trong luồng có ràng buộc phía máy chủ).

Cách ghép từng mục vào báo cáo chung ở Phụ lục C. Mã nguồn: Module A ở `ml/src/tastoria_ml/pantry_match/` (huấn luyện,
đánh giá) và `backend/src/tastoria/modules/meal/` (chạy thật); Module B ở `backend/src/tastoria/modules/assistant/`. Mọi
con số đọc từ tệp kết quả máy đọc được, ghi cạnh từng bảng: `data/processed/pantry_match/*.json` (Module A),
`data/processed/nim_probe*.json` và `data/processed/assistant_eval*.json` (Module B). Số làm tròn 3 chữ số.

> **Phạm vi của các số đo.** Ứng dụng chưa có người dùng thật. Module A được huấn luyện và đo trên **tủ lạnh mô phỏng**
> dựng từ kho 569 công thức (mục 2.2). Module B được đo bằng **bộ thử hội thoại tự viết** (44 câu tiếng Việt tự nhiên
> trong 18 kịch bản) chạy trên máy chủ thật với mô hình ngôn ngữ thật (mục 3.8–3.9). Các con số trả lời "phương pháp
> nào xếp đúng món hơn trong điều kiện có kiểm soát" và "luồng trợ lý có hiểu đúng và giữ đúng ràng buộc không", chưa trả
> lời "người dùng hài lòng đến đâu".

---

## Tóm tắt (Abstract)

Ba cụm đầu của Tastoria trả lời "trong tủ có gì", "đã ăn bao nhiêu" và "mâm cơm hôm nay gồm gì". Hai câu người dùng hỏi
hằng ngày còn bỏ ngỏ: *"tủ đang có những thứ này thì nấu được món gì?"* và *"tôi đang giảm cân, dị ứng tôm, tối nay ăn gì
cho hợp?"* — hỏi bằng lời tự nhiên. Báo cáo này trình bày hai cụm giải quyết hai câu hỏi đó, trên cùng kho tri thức
**569 công thức món Việt** (1.107 nguyên liệu, 650 cặp đồ thay theo ngữ cảnh):

4. **Cụm 4 — Module A: xếp hạng món gần nấu được.** Cách cũ xếp món theo phần trăm nguyên liệu có trong tủ: coi hành lá
   ngang thịt bò, không biết thịt lợn xay thay được thịt băm, và cho hàng chục món cùng 100 %. Nhóm thay phép đếm bằng ba
   lớp: so khớp có hiểu đồ thay, một mô hình xếp hạng học từ dữ liệu trên 9 đặc trưng của cặp (tủ lạnh, món), và luật
   hiển thị. Vì chưa có nhãn thật, dữ liệu huấn luyện được **tự sinh**: lấy một món, bỏ bớt nguyên liệu, đổi sang đồ thay,
   trộn đồ nhiễu; món gốc là đáp án. Năm họ mô hình — Logistic Regression, Random Forest, HistGradientBoosting, XGBoost và
   mạng nơ-ron MLP — được chọn cấu hình trên tập dev rồi so trên tập test. Cả năm đều vượt xa phép đếm; ba họ cây kém mô
   hình tuyến tính 0,04–0,06 MRR (cây sâu học thuộc món train), MLP chỉ ngang bằng. Trên các món **chưa từng
   làm đáp án khi huấn luyện** (5 seed × 570 truy vấn), mô hình được chọn — Logistic Regression L2, C = 0,01, **10 tham
   số** — nâng MRR từ 0,287 ± 0,012 (đếm) lên 0,482 ± 0,011 và độ chính xác top-1 (Recall@1) từ 15,4 % lên 36,7 %; hiệu MRR
   +0,195, khoảng tin cậy 95 % bootstrap ghép cặp [0,184; 0,207]. Mô hình chạy thật bằng NumPy trong backend, khớp từng số
   với bản huấn luyện.
5. **Cụm 5 — Module B: trợ lý bếp hội thoại.** Trợ lý hỏi đáp và khuyên món ăn hợp tủ lạnh, nhu cầu và thể trạng. Nó dùng
   mô hình ngôn ngữ lớn có sẵn qua NVIDIA NIM, **không huấn luyện thêm**; phần việc của nhóm là thiết kế luồng, ràng buộc an
   toàn và đánh giá để chọn mô hình. Mỗi câu hỏi qua hai bước: (1) mô hình ngôn ngữ làm **bộ định tuyến (router)** đọc cả
   câu và đoạn chat, trả về JSON gồm ý định (10 loại), điều kiện món và điều người dùng khai báo; (2) máy chủ tra dữ liệu
   thật — **top-K món của Module A**, tủ lạnh, ràng buộc cứng từ hồ sơ, nhãn dinh dưỡng — rồi mô hình ngôn ngữ viết câu trả
   lời và máy chủ kiểm tra lần cuối. Câu chào hỏi tốn 1 lần gọi, câu cần dữ liệu tốn 2. Ràng buộc sức khỏe do **máy chủ áp
   dụng**; tên chế độ ăn và mã dị ứng không được gửi ra dịch vụ ngoài. Trên bộ thử 44 câu, cấu hình chạy thật (GLM-5.3
   Flash, dự phòng Nemotron 3 Ultra) hiểu đúng ý định 43/44 câu, **0 vi phạm dị ứng / chế độ ăn / cách nấu**, nhớ được
   điều người dùng nói từ câu đầu sau 7 lượt; thời gian trả lời trung vị 7,0 s, p90 17 s. Khi chạy riêng từng mô hình,
   Nemotron 3.5 Lightning nhanh nhất nhưng hiểu sai 10/44 câu; Nemotron 3 Ultra hiểu đúng nhưng chậm gấp đôi và 5 câu quá
   hạn; GLM-5.3 Flash hiểu đúng mọi câu nó trả lời với tốc độ gần Lightning — nên GLM làm mô hình chính, Ultra dự phòng.

Báo cáo nêu thẳng các giới hạn: Module A chưa được đo trên tủ lạnh và lượt bấm thật; Module B phụ thuộc dịch vụ ngoài nên
tốc độ chưa đạt mục tiêu đặt trước (trung vị ≤ 4 s), và nội dung chat vẫn rời máy chủ — bước sau là tự host mô hình.

---

## 1. Giới thiệu, Nguyên nhân và Mục tiêu

### 1.1 Bối cảnh và hai rào cản còn lại

Báo cáo chung nêu ba rào cản (nhãn thị giác bản địa, ước lượng dinh dưỡng, ghép mâm). Khi người dùng mở ứng dụng để nấu
một bữa cụ thể, còn hai rào cản nữa:

4. **"Nấu được gì" không phải phép đếm.** Câu trả lời tốt phải (a) đưa lên đầu các món nấu được hoặc gần nấu được,
   (b) hiểu rằng thiếu thịt bò là thiếu nặng còn thiếu hành lá là thiếu nhẹ, (c) biết đồ trong tủ có thể thay cho đồ món
   cần. Phép đếm "% đồ" không làm được (b) và (c); với tủ nhiều đồ phổ biến, rất nhiều món cùng một tỉ lệ nên thứ tự giữa
   chúng là ngẫu nhiên. Bài toán lại không có nhãn sẵn: chưa ai ghi lại "với tủ lạnh này, tôi đã nấu món nào".
5. **Hỏi bằng lời, có ràng buộc sức khỏe.** Người dùng hỏi kiểu "hôm nay đói quá ăn nhiều xíu cũng được, giờ có gì nấu
   đây", "muốn ăn gà mà đang không được ăn đồ rán", "toi nay an gi" (không dấu), hay "tôi bị tiểu đường thì nên ăn gì".
   Hiểu các câu này cần mô hình ngôn ngữ lớn. Nhưng mô hình ngôn ngữ một mình không biết tủ lạnh của người dùng, dễ bịa
   món, có thể bỏ qua dị ứng; còn gửi hồ sơ sức khỏe cho dịch vụ ngoài thì lộ dữ liệu cá nhân. Ngược lại, luật bắt từ khóa
   thì nhanh nhưng sai ngay với câu lóng, câu phủ định, câu nhiều ý — nguy hiểm khi hiểu sai nghĩa là gợi món người dùng
   không được ăn.

### 1.2 Mục tiêu và mục đích

| | Module A — xếp hạng món gần nấu được | Module B — trợ lý bếp |
|---|---|---|
| **Giúp người dùng** | Mở tab Nấu nhanh là thấy món nấu được ngay, rồi món chỉ thiếu ít, kèm *Tủ có / Dùng thay / Còn thiếu* | Hỏi bằng lời bất kỳ: gợi ý món theo tủ, theo vị, theo dinh dưỡng; hỏi cách nấu với đồ đang có; hỏi calo; hỏi ăn uống khi có vấn đề sức khỏe |
| **Mục tiêu kỹ thuật** | Xếp món đích cao hơn phép đếm trên món chưa thấy; hiểu đồ thay; giải thích được; chạy trên CPU dưới 100 ms | Hiểu đúng ý định ≥ 90 %; **0 vi phạm** dị ứng / chế độ ăn / cách nấu; không bịa món trong kho; không gửi dữ liệu cá nhân ra ngoài; nhớ ngữ cảnh cuộc chat; ≤ 2 lần gọi mô hình ngôn ngữ mỗi câu |
| **Không nhằm** | Học gu, vị (phần của Cụm 3) | Chẩn đoán, kê chế độ điều trị, thay bác sĩ |

### 1.3 Câu hỏi nghiên cứu và giả thuyết

Tiếp nối RQ1–RQ4 của báo cáo chung (giả thuyết đánh số theo RQ):

- **RQ5 (Cụm 4 — Module A)**: *Một mô hình xếp hạng học từ dữ liệu tự sinh có xếp món đích lên cao hơn phép đếm "% đồ"
  trên các món chưa thấy khi huấn luyện không; họ mô hình nào phù hợp nhất; và mô hình có học điều khác phép đếm, hay chỉ
  "liệt kê món có đồ" theo cách khác?*
  - Giả thuyết $H_5$: trên tập test, mô hình được chọn có MRR cao hơn phép đếm; chấp nhận nếu khoảng tin cậy 95 % bootstrap
    ghép cặp của hiệu MRR nằm hoàn toàn trên 0. Họ mô hình và cấu hình **chỉ chọn theo MRR dev**, test chạy một lần. Theo
    Cổng tinh gọn (RQ4), mô hình phức tạp hơn chỉ được chọn nếu tốt hơn trên dev.
- **RQ6 (Cụm 5 — Module B)**: *Một mô hình ngôn ngữ có sẵn, không huấn luyện thêm, đặt trong luồng hai bước có ràng buộc
  phía máy chủ, có hiểu đúng câu hỏi tiếng Việt tự nhiên và trả lời mà không vi phạm ràng buộc sức khỏe, trong thời gian
  chấp nhận được không; mô hình nào trên NVIDIA NIM phù hợp nhất?*
  - Tiêu chí đặt trước ($H_6$, theo PLAN-ML §8): 0 vi phạm; ý định đúng ≥ 90 %; ≤ 2 lần gọi mỗi câu; thời gian trung vị
    ≤ 4 s, chậm nhất ≤ 12 s.

### 1.4 Vị trí trong kiến trúc chung

Module A và Module B đọc cùng trạng thái trung tâm với Cụm 1–3 (tủ lạnh do Cụm 1 cập nhật, kho 569 món, nhật ký năng
lượng do Cụm 2 ghi). Module B **gọi** Module A để lấy món gợi ý:

```mermaid
flowchart LR
  subgraph STATE["TRẠNG THÁI TRUNG TÂM (chung với Cụm 1–3)"]
    PANTRY[("Tủ lạnh<br/>Cụm 1 cập nhật")]
    KB[("Kho 569 món<br/>1.107 nguyên liệu<br/>650 cặp đồ thay")]
    PROFILE[("Hồ sơ: dị ứng, chế độ ăn,<br/>hạn chế chiên rán")]
    LOG[("Nhật ký năng lượng<br/>Cụm 2 ghi")]
  end
  subgraph C4["CỤM 4 — MODULE A"]
    MA["Xếp hạng món gần nấu được<br/>Logistic Regression, 9 đặc trưng"]
  end
  subgraph C5["CỤM 5 — MODULE B"]
    R["Bước 1: LLM router<br/>hiểu câu hỏi → JSON"]
    S["Bước giữa: máy chủ tra dữ liệu<br/>+ ràng buộc cứng"]
    W["Bước 2: LLM viết<br/>+ máy chủ kiểm tra cuối"]
    R --> S --> W
  end
  PANTRY --> MA
  KB --> MA
  PROFILE --> MA
  MA -- "top-K món" --> S
  PANTRY --> S
  PROFILE --> S
  LOG --> S
  MA --> TAB["Tab Nấu nhanh"]
  W --> CHAT["Tab Trợ lý"]
```

---

## 2. Cụm 4: Module A — Xếp hạng Món Gần Nấu Được từ Tủ lạnh

### 2.1 Bài toán và vì sao cần học máy

**Đầu vào:** danh sách nguyên liệu đang có trong tủ (các lô còn dùng được; bỏ 8 gia vị nền mà mọi bếp coi là có: muối,
đường, dầu ăn, nước mắm…). **Đầu ra:** 569 món xếp hạng; mỗi món kèm điểm, tỉ lệ đáp ứng, ba danh sách *Tủ có / Dùng thay /
Còn thiếu*, và nhãn "Đủ đồ" khi không thiếu nguyên liệu bắt buộc nào.

Module A gồm ba lớp; chỉ lớp 2 là học máy:

| Lớp | Chức năng | Học hay luật |
|---|---|---|
| 1. So khớp và đồ thay | Với từng nguyên liệu bắt buộc của món: **có** nếu tủ có đúng thứ đó; **thay** nếu tủ có đồ thay hợp ngữ cảnh món (cùng nhóm thực phẩm; ưu tiên cặp khớp cả loại món và cách nấu → chỉ loại món → chỉ cách nấu → không ngữ cảnh, rồi điểm thay cao hơn); còn lại là **thiếu** | Luật trên bảng 650 cặp |
| 2. Mô hình xếp hạng | Biến kết quả so khớp thành 9 đặc trưng, chấm điểm | **Học** (mục 2.4–2.5) |
| 3. Xếp hạng toàn kho | Chấm cả 569 món, bỏ món không có nguyên liệu nào trong tủ, đặt món đủ đồ lên trước, ẩn món tủ đáp ứng dưới 50 % | Luật hiển thị |

Ví dụ trên tài khoản demo (tủ có trứng gà, cà chua, hành lá, rau muống, thịt lợn xay tươi): *Trứng đúc thịt* cần thịt băm;
tủ không có thịt băm nhưng có thịt lợn xay tươi (cặp thay điểm 0,95), nên món được xếp đầu với nhãn "Đủ đồ ↺" và tỉ lệ
98 %. Với phép đếm cũ, món này chỉ đạt 67 % và đứng sau các món ít nguyên liệu.

**Liệt kê món theo đồ đang có thì có cần học máy không?** Không: lớp 1 là luật và đủ để liệt kê. Học máy chỉ quyết định
**món nào lên trước**. Cùng tủ ở ví dụ trên, *Canh cà chua trứng* (thiếu hành tím) và *Bắp cải xào trứng cà chua* (thiếu
chính bắp cải) đều được đếm 75 %; mô hình xếp món trước hạng 5, món sau hạng 8.

### 2.2 Dữ liệu: nguồn gốc và cách tạo nhãn

**Kho công thức** (`data/kb/recipes/<loại món>/<món>.yaml`). Nhóm tự biên soạn 569 món Việt gia đình (304 món mặn, 142 món
rau, 123 món canh) từ các trang công thức tiếng Việt công khai; mỗi món ghi nguồn (đường dẫn, ngày truy cập), gam từng
nguyên liệu, vai trò nguyên liệu (chính / phụ / gia vị / tùy chọn), cách nấu, thẻ vị và các bước có thời gian. Danh mục
`data/kb/ingredients.yaml` có 1.107 nguyên liệu (thành phần dinh dưỡng theo Bảng thành phần thực phẩm Việt Nam 2007 và
EuroFIR, như báo cáo chung). Các món dùng 264 nguyên liệu khác nhau ngoài gia vị nền; mỗi món có trung bình 4,34 nguyên
liệu bắt buộc (trung vị 4, từ 1 đến 11).

**Bảng đồ thay** (`data/kb/substitution_pairs.yaml`): 650 cặp cho 325 nguyên liệu; 490 cặp gắn ngữ cảnh cả loại món và cách
nấu, 48 chỉ loại món, 112 không ngữ cảnh; mỗi cặp có điểm thay 0–1. Một cặp chỉ dùng khi đồ thay cùng nhóm thực phẩm.

**Độ hiếm IDF** = log(N / số món cần nguyên liệu) + 1, với N = 569, tính trên kho, không dùng nhãn. Tỏi 1,72; hành lá
2,20; vẹm xanh 7,34.

**Tủ lạnh mô phỏng — nhãn tự sinh.** Chưa có tủ lạnh thật nào có nhãn "món đã nấu". Nhóm đảo ngược bài toán: từ một **món
đích**, dựng một tủ lạnh "gần nấu được" món đó (`pantry_match/simulate.py`):

1. bỏ 0 / 1 / 2 nguyên liệu bắt buộc với xác suất 0,30 / 0,45 / 0,25 (luôn giữ ít nhất một);
2. với xác suất 0,35, đổi một nguyên liệu còn giữ sang đồ thay hợp ngữ cảnh (thịt băm → thịt lợn xay tươi);
3. giữ mỗi nguyên liệu tùy chọn với xác suất 1/2;
4. thêm 3–8 nguyên liệu nhiễu, rút theo tần suất xuất hiện trong kho.

Đáp án là món đích; ứng viên xếp hạng là **cả 569 món**. Mỗi seed chia **món đích** (không phải tủ lạnh) 60/20/20 thành
train/dev/test và sinh 5 tủ mỗi món: **1.705 truy vấn train, 570 dev, 570 test**. Năm seed (20261213–20261217) cho năm
cách chia khác nhau. Hai tập test khó dùng cùng món test nhưng sinh lại tủ bằng seed khác: *nhiều đồ nhiễu* (10–18 món)
và *không bỏ nguyên liệu nào*.

**Thiên lệch đã biết của dữ liệu:** (1) một tủ có thể nấu được nhiều món nhưng chỉ món đích được tính đúng, nên mọi số đo
là **cận dưới**; (2) phép đếm hòa điểm rất nhiều, nên mọi độ đo tính **kỳ vọng khi xếp ngẫu nhiên trong nhóm hòa**; (3) tủ
được dựng từ chính món đích, mô hình có thể học thói quen của bộ mô phỏng (mục 2.6); (4) đồ nhiễu rút theo tần suất trong
kho, không theo thói quen mua sắm thật.

### 2.3 Đặc trưng

| Đặc trưng | Ý nghĩa | Dùng cho |
|---|---|---|
| ti_le_co | số nguyên liệu bắt buộc có / tổng (= "% đồ" cũ) | mốc S0 |
| ti_le_co_idf | như trên, mỗi nguyên liệu nặng theo IDF | mốc S1 |
| ti_le_co_idf_thay | như trên, đồ thay tính theo điểm thay | mốc S2, mô hình |
| thieu_chinh / thieu_phu / thieu_gia_vi | số nguyên liệu vai trò chính / phụ / gia vị còn thiếu | mô hình |
| so_thay | số nguyên liệu phải dùng đồ thay | mô hình |
| diem_thay_thap_nhat | điểm thay thấp nhất (1 nếu không phải thay) | mô hình |
| ti_le_chinh_co | nguyên liệu chính có hoặc thay được / tổng nguyên liệu chính | mô hình |
| so_nguyen_lieu | số nguyên liệu bắt buộc của món | mô hình |
| gio_nau | tổng thời gian nấu / 60 | mô hình |

Ba mốc so sánh không học: **S0** xếp theo `ti_le_co` (cách cũ), **S1** theo `ti_le_co_idf`, **S2** theo
`ti_le_co_idf_thay`.

### 2.4 Luồng huấn luyện và tham số quan trọng

**Biến xếp hạng thành phân loại.** Mỗi truy vấn huấn luyện cho 1 mẫu dương (món đích) và 30 mẫu âm: 15 **mẫu âm khó** (các
món có điểm S2 cao nhất, tức "trông như nấu được") và 15 mẫu âm ngẫu nhiên. Mô hình học phân biệt món đích với các món
khác **trong cùng tủ**; khi xếp hạng, điểm của mô hình là điểm của món. Mỗi seed có 1.705 × 31 = **52.855 mẫu huấn
luyện**, tỉ lệ dương : âm = 1 : 30.

```mermaid
flowchart TD
  KB[("Kho 569 món<br/>+ 650 cặp đồ thay")] --> SPLIT["Chia MÓN ĐÍCH 60/20/20<br/>train / dev / test (mỗi seed)"]
  SPLIT --> SIM["Sinh tủ lạnh mô phỏng, 5 tủ / món<br/>bỏ 0–2 nguyên liệu, đổi đồ thay p = 0,35,<br/>thêm 3–8 đồ nhiễu"]
  SIM --> FEAT["Lớp 1 so khớp → 9 đặc trưng<br/>cho cả 569 món của mỗi tủ"]
  FEAT --> NEG["Lấy mẫu: 1 dương + 15 âm khó<br/>+ 15 âm ngẫu nhiên mỗi truy vấn"]
  NEG --> FIT["Huấn luyện 5 họ mô hình<br/>trên lưới siêu tham số nhỏ"]
  FIT --> DEV{"MRR trên DEV<br/>trung bình 5 seed"}
  DEV -->|"cấu hình tốt nhất mỗi họ"| TEST["TEST chạy MỘT lần<br/>+ 2 tập khó + bootstrap 2.000 lần"]
  DEV -->|"chọn họ mô hình"| PICK["Logistic Regression L2, C = 0,01"]
  PICK --> RE["Huấn luyện lại trên train + dev"]
  RE --> SERV["serving.json<br/>hệ số, chuẩn hoá, bảng IDF"]
  RE --> GOLD["golden.json<br/>đặc trưng + điểm mẫu"]
  SERV --> BE["Backend tính lại bằng NumPy"]
  GOLD -. "kiểm tra khớp từng số" .-> BE
```

Tham số quan trọng (nguồn: `pantry_match/run.py`, `simulate.py`, `compare.py`):

| Nhóm | Tham số | Giá trị |
|---|---|---|
| Dữ liệu | Seed | 5 (20261213–20261217); tập khó dùng seed + 1000 |
| | Tủ / món đích; chia món đích | 5; 60 / 20 / 20 |
| | Bỏ 0 / 1 / 2 nguyên liệu; đổi đồ thay; đồ nhiễu | 0,30 / 0,45 / 0,25; p = 0,35; 3–8 món |
| | Mẫu mỗi truy vấn | 1 dương + 15 âm khó + 15 âm ngẫu nhiên |
| Tiền xử lý | Chuẩn hoá | StandardScaler, fit trên tập huấn luyện |
| Logistic Regression | Chính quy hoá; lưới C | L2; {0,003; 0,01; 0,03; 0,1; 0,3; 1} → **chọn 0,01** |
| | Bộ giải; số vòng tối đa | L-BFGS; 5.000 |
| | Mất cân bằng lớp | `class_weight = balanced` |
| Random Forest | Số cây; lá tối thiểu; số đặc trưng mỗi lần tách | 300; {5; 20; 50}; {3; 3; 4} (√9, √9, 50 %); trọng số lớp `balanced_subsample` |
| HistGradientBoosting | Số vòng boosting; số lá tối đa; learning rate | {100; 200; 300}; {7; 15; 31}; {0,1; 0,05; 0,05} |
| XGBoost | Số cây; độ sâu; learning rate | {200; 400; 600}; {3; 4; 6}; {0,1; 0,05; 0,03}; `scale_pos_weight = 30`, `subsample = 0,8` |
| MLP | Lớp ẩn; L2 (alpha) | {(16); (32, 16); (64, 32)}; {0,001; 0,001; 0,01}; ReLU |
| | Tối ưu; learning rate; batch | Adam; 0,001; 256 |
| | Epoch | tối đa 200; dừng sớm khi 10 epoch liền không cải thiện trên 10 % dữ liệu giữ lại |
| Chọn mô hình | Tiêu chí | MRR dev trung bình 5 seed; test chỉ chạy với lựa chọn đã chốt |

**Về epoch và learning rate.** Logistic Regression ở đây **không có epoch hay learning rate**: hàm mất mát log-loss cộng
phạt L2 là hàm lồi, được giải bằng L-BFGS (phương pháp tựa Newton) đến khi hội tụ, nên tham số duy nhất cần chọn là độ mạnh
chính quy hoá C (C nhỏ = phạt mạnh). Epoch và learning rate chỉ có ở các mô hình học theo vòng: số cây và learning rate ở
boosting (HistGradientBoosting, XGBoost), epoch / learning rate / batch ở MLP.

### 2.5 So sánh các họ mô hình và lựa chọn

Mọi họ dùng cùng dữ liệu, cùng cách chia, cùng mẫu âm và cùng quy tắc chọn trên dev. Mốc S0–S2 và Logistic Regression lấy
từ `data/processed/pantry_match/results.json`; các họ còn lại từ `model_compare.json` (`pantry_match/compare.py`). Test:
570 truy vấn mỗi seed, 5 seed, ứng viên là cả 569 món; trung bình ± độ lệch chuẩn qua 5 seed.

**Bảng 1. Lưới siêu tham số và MRR dev** (trung bình 5 seed; **đậm** là cấu hình được chọn của mỗi họ):

| Họ mô hình | Cấu hình thử → MRR dev |
|---|---|
| Logistic Regression | C = 0,003 → 0,514; **C = 0,01 → 0,516**; 0,03 → 0,510; 0,1 → 0,509; 0,3 → 0,507; 1 → 0,507 |
| MLP | **(16), alpha 0,001 → 0,503**; (32, 16), alpha 0,001 → 0,478; (64, 32), alpha 0,01 → 0,496 |
| HistGradientBoosting | **100 vòng, 7 lá, lr 0,1 → 0,493**; 200 vòng, 15 lá, lr 0,05 → 0,450; 300 vòng, 31 lá, lr 0,05 → 0,427 |
| XGBoost | **200 cây, sâu 3, lr 0,1 → 0,473**; 400 cây, sâu 4, lr 0,05 → 0,444; 600 cây, sâu 6, lr 0,03 → 0,388 |
| Random Forest | lá ≥ 5, 3 đặc trưng/lần tách → 0,332; lá ≥ 20, 3 đặc trưng → 0,432; **lá ≥ 50, 4 đặc trưng → 0,465** |

**Bảng 2. Kết quả trên tập test** (trung bình ± sd qua 5 seed; thời gian đo trên CPU máy phát triển):

| Phương pháp | Kích thước | Recall@1 | Recall@5 | Recall@10 | MRR | Huấn luyện | Chấm 569 món |
|---|---|---|---|---|---|---|---|
| S0 đếm "% đồ" (cách cũ) | — | 0,154 ± 0,012 | 0,439 ± 0,018 | 0,568 ± 0,010 | 0,287 ± 0,012 | — | — |
| S1 % có trọng số IDF | — | 0,187 ± 0,017 | 0,532 ± 0,027 | 0,690 ± 0,016 | 0,342 ± 0,016 | — | — |
| S2 IDF + đồ thay | — | 0,191 ± 0,013 | 0,547 ± 0,025 | 0,713 ± 0,024 | 0,351 ± 0,016 | — | — |
| **Logistic Regression** | **10 tham số** | **0,367 ± 0,012** | **0,605 ± 0,015** | **0,715 ± 0,013** | **0,482 ± 0,011** | 0,06 s | 0,14 ms |
| MLP | 177 tham số | 0,366 ± 0,020 | 0,597 ± 0,021 | 0,698 ± 0,022 | 0,477 ± 0,016 | 1,4 s (18–37 epoch) | 0,24 ms |
| HistGradientBoosting | 100 cây × ≤ 7 lá | 0,344 ± 0,023 | 0,538 ± 0,019 | 0,620 ± 0,020 | 0,444 ± 0,020 | 0,29 s | 1,8 ms |
| Random Forest | 300 cây, lá ≥ 50 | 0,347 ± 0,024 | 0,508 ± 0,026 | 0,585 ± 0,027 | 0,433 ± 0,022 | 4,2 s | 52 ms |
| XGBoost | 200 cây, sâu 3 | 0,331 ± 0,035 | 0,502 ± 0,013 | 0,573 ± 0,008 | 0,421 ± 0,024 | 0,26 s | 0,83 ms |

![MRR và Recall@1 của năm họ mô hình](fig/module_a_families.png)

*Hình 1. MRR và Recall@1 trên test của cấu hình tốt nhất (theo dev) mỗi họ, cùng mốc đếm. Cam: mô hình được chọn.*

**Đọc kết quả.** (1) Cả năm họ đều vượt xa ba mốc không học (MRR 0,42–0,48 so với 0,29–0,35): phần lớn giá trị đến từ
việc **học trọng số** cho các đặc trưng thiếu chính / phụ / gia vị. (2) Ba họ cây (HistGradientBoosting, Random Forest,
XGBoost) kém Logistic Regression 0,04–0,06 MRR, và ở cả ba, cấu hình **nhỏ nhất, ràng buộc mạnh nhất** thắng trên dev —
cây càng sâu càng tệ (XGBoost sâu 6: 0,388). Nghĩa là cây đang học thuộc chi tiết của các món train và tủ mô phỏng, không
chuyển sang món mới; quan hệ cần học gần như đơn điệu ("thiếu càng nhiều nguyên liệu chính, điểm càng thấp"), đúng sở
trường của mô hình tuyến tính. (3) MLP gần bằng Logistic Regression (MRR test 0,477 so với 0,482, chênh nhỏ hơn độ lệch
giữa các seed) và MLP nhỏ nhất cũng thắng trên dev — thêm phi tuyến không mang lại gì.

**Vì sao chọn Logistic Regression.** Theo quy tắc đặt trước, nó có MRR dev cao nhất (0,516; MLP 0,503) và cao nhất trên
test. Kể cả khi coi Logistic Regression và MLP ngang nhau về chất lượng, Cổng tinh gọn (RQ4) vẫn chọn Logistic Regression:
10 tham số thay vì 177; bài toán lồi nên huấn luyện lại luôn ra cùng một nghiệm (MLP phụ thuộc khởi tạo và điểm dừng sớm);
hệ số đọc được trực tiếp để giải thích "vì sao món này lên trước" (mục 2.6); và chạy được bằng một phép nhân vector NumPy
trong backend, không cần cài scikit-learn hay XGBoost.

**Vì sao không dùng accuracy làm độ đo chính.** Nhìn mô hình như bộ phân loại cặp (tủ, món) với 1 dương : 30 âm, "đoán tất
cả là âm" đã đạt accuracy 0,968. HistGradientBoosting có accuracy 0,970 nhưng chỉ bắt được 16,5 % món đích (balanced
accuracy 0,581); Logistic Regression huấn luyện có trọng số lớp bắt được 70,8 % (balanced accuracy 0,696).
HistGradientBoosting có ROC-AUC cao hơn (0,852 so với 0,806) nhưng MRR thấp hơn, vì AUC thưởng cả việc so sánh chéo giữa
các tủ khác nhau, còn ứng dụng chỉ cần thứ tự trong một tủ (nguồn: `analysis.json` → `phan_loai`). Vì vậy **MRR và
Recall@1 (độ chính xác top-1)** là độ đo chính.

### 2.6 Kết quả thực nghiệm và kiểm định

**Kiểm định giả thuyết $H_5$** (nguồn: `results.json` → `bootstrap_pooled_over_seeds`; 2.850 truy vấn, 2.000 lần bootstrap
ghép cặp):

| So sánh | Độ đo | Hiệu trung bình | CI 95 % |
|---|---|---|---|
| LR − đếm % (H5) | MRR | +0,195 | [0,184; 0,207] |
| LR − đếm % | Recall@10 | +0,147 | [0,135; 0,161] |
| LR − LR tắt lớp đồ thay | MRR | +0,039 | [0,032; 0,047] |
| LR − HistGradientBoosting | MRR | +0,038 | [0,027; 0,049] |

Khoảng tin cậy của H5 nằm hoàn toàn trên 0: **H5 được chấp nhận**. Lớp đồ thay có đóng góp riêng đo được.

![MRR và Recall@10 của các phương pháp](fig/module_a_methods.png)

*Hình 2. MRR và Recall@10 trên test (trung bình ± sd qua 5 seed). Cam: mô hình chạy thật.*

**Mô hình có thật sự học, hay chỉ liệt kê món có đồ?** Bốn bằng chứng (nguồn: `analysis.json`):

1. **Thứ tự khác hẳn:** món top-1 của mô hình khác của phép đếm ở 71,3 % ± 2,0 % truy vấn.
2. **Đúng hơn trên món chưa thấy:** món test chưa bao giờ là đáp án khi huấn luyện; mô hình học **quy tắc chấm điểm**, không
   nhớ món.
3. **Học được điều phép đếm không biết:** hệ số (đặc trưng đã chuẩn hoá) thiếu nguyên liệu chính −1,09, thiếu gia vị −0,92,
   thiếu nguyên liệu phụ −0,31, điểm thay thấp nhất +0,19. Phép đếm coi mọi nguyên liệu ngang nhau.
4. **Khi tủ đủ hết đồ**, phép đếm chỉ đưa món đích lên đầu ở 34,6 % truy vấn (hòa với các món ít nguyên liệu cũng 100 %),
   mô hình ở 70,3 %.

**Theo nhóm truy vấn và tập khó** (nguồn: `analysis.json` → `theo_nhom`, `results.json`):

| Nhóm / tập | MRR đếm % | MRR mô hình | Recall@1 đếm % | Recall@1 mô hình |
|---|---|---|---|---|
| Không bỏ nguyên liệu | 0,541 | 0,811 | 0,347 | 0,709 |
| Bỏ 1 nguyên liệu | 0,240 | 0,426 | 0,107 | 0,290 |
| Bỏ 2 nguyên liệu | 0,077 | 0,199 | 0,019 | 0,109 |
| **Có đổi sang đồ thay** | 0,161 | **0,445** | 0,065 | **0,330** |
| Món mặn / rau / canh | 0,302 / 0,259 / 0,287 | 0,511 / 0,406 / 0,501 | 0,162 / 0,139 / 0,156 | 0,390 / 0,300 / 0,387 |
| Tập khó: nhiều đồ nhiễu (10–18) | 0,107 | 0,255 | 0,033 | 0,163 |
| Tập khó: không bỏ nguyên liệu nào | 0,538 | 0,811 | 0,346 | 0,703 |

Mô hình thắng ở mọi nhóm; chênh lớn nhất ở nhóm **có đồ thay** (MRR gần gấp ba) — trường hợp "có thịt lợn xay mà món cần
thịt băm" mà phép đếm coi là thiếu. Tủ càng nhiều đồ, phép đếm càng sụp (Recall@1 chỉ 3,3 %), mô hình vẫn gấp năm lần.

**Đường học và đặc trưng quan trọng.** Chỉ với 10 % món đích train (34 món, 170 tủ), MRR test đã là 0,465; với 100 % là
0,482 — mô hình 10 tham số không thiếu dữ liệu, muốn tốt hơn cần đặc trưng mới hoặc dữ liệu thật. Đặc trưng quan trọng nhất
theo hoán vị: số nguyên liệu chính thiếu (MRR giảm 0,376 khi xáo), số nguyên liệu của món (0,351), số gia vị thiếu (0,332);
thời gian nấu và số đồ thay gần như không dùng. `so_nguyen_lieu` có hệ số dương lớn (+0,78) và có thể một phần là thói quen
của bộ mô phỏng (tủ dựng từ chính món đích); bỏ cột này làm MRR dev giảm từ 0,516 còn khoảng 0,39, nên nhóm giữ theo quy
tắc chọn trên dev và giảm rủi ro bằng luật hiển thị (lớp 3).

![Đường học](fig/module_a_learning_curve.png)

*Hình 3. MRR test theo lượng món đích dùng để huấn luyện; đường đứt là phép đếm.*

![Độ quan trọng hoán vị và hệ số](fig/module_a_importance.png)

*Hình 4. Trái: MRR giảm khi xáo một đặc trưng giữa các món trong cùng truy vấn. Phải: hệ số Logistic Regression.*

**Luật "món đủ đồ trước" làm giảm MRR (0,482 → 0,405) — vì sao vẫn dùng.** 70 % tủ mô phỏng thiếu 1–2 nguyên liệu của
món đích nên món đích thường không đủ đồ và bị các món đủ đồ khác đẩy xuống. Trong ứng dụng, người mở Nấu nhanh muốn nấu
ngay; món đủ đồ hữu ích hơn và nhãn "Đủ đồ" phải nhất quán với thứ tự. Mô hình vẫn quyết định thứ tự trong mỗi nhóm.

### 2.7 Triển khai và luồng chạy

Mô hình chạy thật là Logistic Regression huấn luyện lại trên train + dev của seed đầu (`serving.json`, phiên bản
`lr-day_du-C0.01-n569`): 9 hệ số + 1 hệ số chặn, cùng trung bình và độ lệch chuẩn của 9 đặc trưng và bảng IDF. Backend
không cài scikit-learn: nó tính lại đặc trưng và điểm bằng NumPy; 6 kiểm thử so từng đặc trưng và điểm với `golden.json`
do bản huấn luyện xuất ra, nên huấn luyện và chạy thật không lệch nhau.

```mermaid
flowchart LR
  LOTS[("Các lô trong tủ<br/>còn dùng được")] --> L1["Lớp 1: có / thay / thiếu<br/>cho các món được ăn"]
  LIM[("Hồ sơ: dị ứng, chế độ ăn,<br/>cách nấu cần tránh")] --> FILTER["Bỏ món không được ăn<br/>(lọc cứng)"]
  FILTER --> L1
  L1 --> F["9 đặc trưng (NumPy)"]
  SJ[("serving.json")] --> SC
  F --> SC["Lớp 2: điểm = w·x + b"]
  SC --> L3["Lớp 3: đủ đồ trước,<br/>ẩn món dưới 50 %"]
  L3 --> API["GET /quick-cook"]
  API --> TAB["Tab Nấu nhanh"]
  L3 --> TOPK["top-K cho Module B<br/>(kèm bộ lọc loại món, vị,<br/>nhóm nguyên liệu, thời gian)"]
```

Đo trên máy phát triển (CPU, cơ sở dữ liệu cục bộ, tủ demo), toàn bộ yêu cầu `GET /quick-cook` — đọc tủ, lọc hồ sơ, chấm
569 món, trả danh sách — mất trung vị 56 ms, p95 74 ms (20 lần gọi, đo khi máy đang chạy các thí nghiệm khác nên là cận
trên).

---

## 3. Cụm 5: Module B — Trợ lý Bếp Hội thoại có Ràng buộc Sức khỏe

### 3.1 Bài toán, mục tiêu và vì sao không huấn luyện

Trợ lý bếp nằm ở tab Trợ lý. Người dùng hỏi bằng lời; trợ lý **hỏi đáp và đưa lời khuyên về món ăn phù hợp với tủ lạnh,
nhu cầu và thể trạng**: gợi ý món theo đồ đang có, theo vị, theo dinh dưỡng ("đủ calo mà ít béo", "nhiều đạm để tập gym");
hướng dẫn nấu với đúng đồ đang có (dùng đồ thay ở đâu); cho biết món ngoài kho cần mua gì; trả lời đã ăn bao nhiêu calo; khi
hỏi về bệnh (tiểu đường, giảm cân cấp tốc) thì nêu nguyên tắc chung an toàn, khuyên hỏi bác sĩ, không chẩn đoán.

**Không huấn luyện.** Khác các cụm khác, Module B **không huấn luyện mô hình**: nó gọi mô hình ngôn ngữ lớn đã huấn luyện sẵn
qua API của NVIDIA NIM (tương thích OpenAI). Lý do: chưa có dữ liệu hội thoại tiếng Việt về nấu ăn có nhãn để tinh chỉnh,
và chi phí tự huấn luyện mô hình ngôn ngữ vượt khả năng của nhóm. Phần học máy của Module B nằm ở ba chỗ: (1) **thiết kế
luồng** để mô hình ngôn ngữ chỉ làm việc nó giỏi (hiểu câu, viết câu) còn dữ liệu và ràng buộc do máy chủ giữ; (2) **dùng
Module A** làm nguồn gợi ý món; (3) **đánh giá có hệ thống** để chọn mô hình và tìm lỗi. Hệ quả trực tiếp: tốc độ trả lời
phụ thuộc dịch vụ ngoài và không đảm bảo được (mục 3.9 và hạn chế 7).

### 3.2 Luồng xử lý một câu hỏi

```mermaid
flowchart TD
  U["Người dùng gõ câu hỏi"] --> APP["App gửi: cuộc chat (≤ 40 tin)<br/>+ bộ nhớ có chữ ký + cờ đồng ý"]
  APP --> GATE{"Đã đồng ý chia sẻ?<br/>≤ 20 câu / phút?"}
  GATE -->|"chưa"| E403["Từ chối, xin đồng ý"]
  GATE -->|"rồi"| R["BƯỚC 1 — LLM ROUTER<br/>đọc câu mới + đoạn chat + bộ nhớ<br/>→ JSON: ý định, điều kiện, khai báo, ghi nhớ"]
  R -.->|"JSON hỏng 2 lần"| AG["Vòng lặp gọi công cụ (bản cũ)"]
  R -.->|"NIM không phản hồi"| SM["Luật dự phòng:<br/>chỉ đáp câu chào đơn giản"]
  R --> D{"Ý định?"}
  D -->|"chao_hoi, khac"| Q1["Trả ngay câu router đã viết<br/>(1 lần gọi LLM)"]
  D -->|"liet_ke_tu, khai_bao,<br/>can_hoi_lai"| Q2["Máy chủ tự viết từ dữ liệu<br/>(1 lần gọi LLM)"]
  D -->|"goi_y_mon, mon_cu_the, hoi_tiep,<br/>cach_nau, dinh_duong, suc_khoe"| S["BƯỚC GIỮA — MÁY CHỦ TRA DỮ LIỆU"]
  S --> A["Module A: top-K món<br/>trong các món được ăn"]
  S --> P["Thẻ hồ sơ: ràng buộc cứng<br/>dạng hành động"]
  S --> T["Tủ lạnh + đồ vừa mua"]
  S --> N["Nhãn dinh dưỡng,<br/>mức năng lượng bữa này"]
  S --> M["Bộ nhớ: món đang bàn,<br/>ghi nhớ"]
  A & P & T & N & M --> W["BƯỚC 2 — LLM VIẾT câu trả lời<br/>(lần gọi thứ 2)"]
  W --> K{"Kiểm tra cuối"}
  K -->|"đạt"| OUT["Trả về: câu trả lời, thẻ món,<br/>thẻ dinh dưỡng, gợi ý lưu hồ sơ,<br/>bộ nhớ mới có chữ ký"]
  K -->|"lỗi"| RP["Viết lại 1 lần"]
  RP -->|"đạt"| OUT
  RP -->|"vẫn lỗi"| FT["Văn bản dựng từ dữ liệu"]
  FT --> OUT
```

*Hình 5. Luồng một câu hỏi. Nét đứt là đường dự phòng khi dịch vụ ngoài lỗi.*

Ba nguyên tắc của luồng:

1. **Mọi câu đều qua LLM router, kể cả câu chào.** Không dùng luật bắt từ khóa để hiểu câu: "hi fen" là chào, nhưng "hi, tối
   nay nấu gì" là xin gợi ý món; "đừng gợi ý món trứng nữa" là phủ định; "cái thứ 2 nấu sao" là tham chiếu món đã gợi ý.
   Luật chào hỏi chỉ còn làm dự phòng khi NIM không phản hồi.
2. **LLM hiểu, máy chủ quyết.** LLM trả về *mã* (ý định, loại món, nhóm nguyên liệu, cách nấu, nhóm dị ứng); máy chủ đối
   chiếu mã với hồ sơ và dữ liệu thật rồi mới chọn món. Món người dùng không được ăn bị loại **trước** khi LLM thấy.
3. **Câu không cần dữ liệu tốn 1 lần gọi, câu cần dữ liệu tốn 2.** Máy chủ đưa sẵn dữ liệu vào lời nhắc của bước viết, nên
   LLM không phải tự gọi công cụ nhiều vòng như bản trước.

### 3.3 Bước 1 — Router: ý định và các trường trả về

LLM router nhận lời dặn hệ thống, bộ nhớ cuộc chat và đoạn chat gần nhất, trả về **đúng một object JSON**. Máy chủ kiểm tra
JSON bằng lược đồ (Pydantic): mã lạ bị bỏ, không tin; JSON hỏng thì hỏi lại một lần; hỏng nữa thì chuyển sang vòng lặp gọi
công cụ của bản trước.

**10 ý định:**

| Ý định | Ví dụ câu thật trong bộ thử | Gọi LLM | Máy chủ làm gì |
|---|---|---|---|
| `chao_hoi` | "hi fen, nay giúp tôi xíu nhé", "ok" | 1 | Trả câu router đã viết |
| `khac` | "nên học python hay java" | 1 | Trả lời ngắn, nhắc trợ lý lo chuyện bếp |
| `liet_ke_tu` | "giờ trong tủ còn gì nhỉ" | 1 | Liệt kê tủ từ cơ sở dữ liệu |
| `khai_bao` | "à mà tôi bị dị ứng tôm nhé", "tôi vừa mua bắp cải" | 1 | Ghi giới hạn cho cả cuộc chat; hiện nút "Lưu vào hồ sơ" (không tự lưu) |
| `goi_y_mon` | "hôm nay đói quá ăn nhiều xíu cũng được giờ ta có gì để nấu đây" | 2 | Module A top-K với điều kiện router lấy ra |
| `mon_cu_the` | "tôi muốn ăn phở", "thế cánh gà chiên bơ tỏi thì sao" | 2 | Tra món trong kho; món ngoài kho thì đối chiếu nhãn và nguyên liệu |
| `hoi_tiep` | "món canh đầu tiên ấy" | 2 | Dùng lại kết quả trong bộ nhớ; chỉ tra lại khi tủ đổi |
| `cach_nau` | "cái thứ 2 nấu sao" | 2 | Công thức + các bước theo đồ đang có |
| `dinh_duong` | "nãy giờ ăn bao nhiêu calo rồi" | 2 | Nhãn dinh dưỡng món, mức năng lượng bằng lời; số liệu cá nhân chỉ hiện ở thẻ trong app |
| `suc_khoe` | "tôi bị tiểu đường thì nên ăn gì" | 2 | Nguyên tắc chung, khuyên hỏi bác sĩ, món hợp mức ưu tiên |

Ở mọi ý định, nếu router thật sự không hiểu thì trả `can_hoi_lai` và máy chủ hỏi lại người dùng, không đoán.

**Các trường router trả về:**

| Trường | Nội dung | Ví dụ |
|---|---|---|
| `y_dinh` | Một trong 10 ý định | `goi_y_mon` |
| `mon` | Tên món người dùng nhắc; câu ám chỉ ("cái thứ 2") được đổi thành đúng tên món trong bộ nhớ | `["Đậu phụ rán tẩm hành"]` |
| `mon_nhan` | Kiến thức món ăn chung về món được nhắc: cách nấu chính, nhóm nguyên liệu chính, nhóm dị ứng của nguyên liệu chính | "gà rán" → `chien`, `[gia_cam]` |
| `dieu_kien` | Loại món (mặn / rau / canh), thẻ vị (19 mã), nhóm nguyên liệu chính (9 mã), nhãn dinh dưỡng muốn có, cách nấu không muốn lượt này, số phút tối đa, số món, mức ăn (bình thường / nhiều hơn / nhẹ) | "đói quá ăn nhiều xíu" → `nang_luong: cho_phep_nhieu_hon` |
| `khai_bao` | Thông tin mới về bản thân, áp dụng cả cuộc chat: dị ứng, nguyên liệu tránh, cách nấu tránh lâu dài, đồ vừa mua | "dị ứng tôm" → `di_ung: [giap_xac]` |
| `doc_lai_tu` | Câu ngầm ý tủ đã đổi ("mẹ vừa đi chợ về") | `true` |
| `nguyen_lieu_du_kien` | Với món ngoài kho: 4–12 nguyên liệu thường dùng, mỗi cái kèm nhóm thực phẩm và nhóm dị ứng | `{"ten": "nước mắm", "nhom": "gia_vi_dong_vat", "di_ung": ["ca"]}` |
| `ghi_nho` / `bo_ghi_nho` | Điều các lượt sau cần nhớ / điều người dùng vừa rút lại | `["nấu cho 4 người", "có trẻ nhỏ, không ăn cay"]` |
| `can_hoi_lai` | Câu hỏi lại khi không hiểu | — |
| `tra_loi` | Chỉ với `chao_hoi`, `khac`: câu trả lời ngắn, cùng giọng người dùng | "Chào fen! Hôm nay muốn nấu gì nè?" |

### 3.4 Bước giữa — Máy chủ lấy dữ liệu và áp ràng buộc

**(a) Ràng buộc cứng từ hồ sơ (lọc trước, không giao cho LLM).** Món có nguyên liệu thuộc nhóm dị ứng của người dùng, thuộc
nhóm thực phẩm chế độ ăn loại, hoặc nấu bằng cách cần tránh, bị loại khỏi danh sách ứng viên **trước** Module A. Bảng chế độ
ăn (nhóm loại lấy từ bảng `diet_exclusions`; cách nấu và ưu tiên do nhóm chốt trong PLAN-ML):

| Chế độ ăn | Nhóm thực phẩm loại (cứng) | Cách nấu tránh (cứng) | Ưu tiên dinh dưỡng (mềm, chỉ xếp lại) |
|---|---|---|---|
| Ăn chay | thịt, gia cầm, cá, hải sản, trứng, gia vị nguồn động vật | — | — |
| Thuần chay | như ăn chay + sữa | — | — |
| Giảm cân | dầu mỡ, đồ ăn vặt | chiên, rán | ít béo, vừa bữa, nhiều xơ |
| Thân thiện đường huyết | khoai củ, đồ ăn vặt | — | ít tinh bột, nhiều xơ |
| Tăng cơ | đồ ăn vặt | — | nhiều đạm |
| Ít tinh bột | ngũ cốc, khoai củ, đồ ăn vặt | — | ít tinh bột |

Người dùng không theo chế độ nào vẫn bật được "Hạn chế đồ chiên rán" trong Cài đặt. Dị ứng hay cách nấu cần tránh **nói
trong chat** ("à mà tôi dị ứng tôm") áp dụng ngay cho cả cuộc chat đó, và trợ lý đưa nút "Lưu vào hồ sơ"; không tự lưu.

**(b) Gợi ý món = Module A.** Với `goi_y_mon`, máy chủ gọi Module A trên các món được ăn, kèm điều kiện router lấy ra (loại
món, thẻ vị, nhóm nguyên liệu chính, thời gian): lấy 40 món đầu; nếu người dùng xin nhãn dinh dưỡng cụ thể ("ít béo") thì lọc
theo nhãn (không còn món nào thì nới); xếp lại nhẹ theo ưu tiên của chế độ ăn và mức năng lượng bữa này; cắt còn 2–4 món.
Nếu tủ chưa đáp ứng 50 % món nào, lấy các món gần nấu được nhất kèm danh sách cần mua. Mỗi món đưa cho bước viết gồm: tên,
đủ đồ hay thiếu gì, dùng đồ thay gì, nhãn dinh dưỡng, số dinh dưỡng một phần, mức năng lượng.

**(c) Nhãn dinh dưỡng và năng lượng** (`assistant/nutrition.py`), tính trên một phần ăn từ dữ liệu kho:

| Nhãn | Ngưỡng |
|---|---|
| Ít béo | năng lượng từ chất béo ≤ 30 % |
| Nhiều đạm | năng lượng từ đạm ≥ 20 % |
| Ít tinh bột | năng lượng từ tinh bột ≤ 40 % |
| Nhiều xơ | chất xơ ≥ 5 g |
| Ít muối | natri ≤ 600 mg |
| Vừa bữa / hơi nhiều / nhiều | (món + 1 bát cơm) / ngân sách bữa ≤ 1,10 / ≤ 1,40 / lớn hơn |

Ngân sách bữa lấy từ mục tiêu năng lượng (chỉ khi người dùng đồng ý chia sẻ hồ sơ sức khỏe) và nhật ký đã ăn hôm nay (Cụm 2
ghi), nhân 1,3 khi người dùng nói đói, 0,8 khi muốn ăn nhẹ. **Con số cá nhân** (đã ăn, mục tiêu, còn lại) chỉ hiện ở thẻ dinh
dưỡng trong app; LLM chỉ nhận chữ ("bữa này còn vừa").

**(d) Món ngoài kho.** Món không có trong kho ("gà rán", "canh chua cá", "phở") không có dữ liệu để lọc. Router gắn nhãn bằng
kiến thức món ăn chung (cách nấu, nhóm chính, nhóm dị ứng của nguyên liệu chính và của từng nguyên liệu); máy chủ so các mã
đó với hồ sơ. Trúng cách nấu cần tránh, nhóm bị loại hoặc dị ứng thì món bị loại và trợ lý đưa món trong kho **cùng nhóm
nguyên liệu chính** — người giảm cân hỏi "gà rán" nhận *Ức gà hấp hành gừng*, *Canh bí đao nấu thịt gà băm gừng*. Thêm một
lưới an toàn: tên món chứa từ chính trùng với nguyên liệu bị cấm ("cá", "bò") thì chặn thêm; lưới này **chỉ chặn, không bao
giờ cho qua**.

### 3.5 Bước 2 — Viết câu trả lời và kiểm tra cuối

Bước viết nhận: lời dặn viết (theo từng ý định), thẻ hồ sơ (chỉ hành động: "tránh chiên, rán", "ưu tiên ít béo"; tên chế độ
ăn chỉ gửi khi là ăn chay / thuần chay), tủ lạnh, kết quả bước giữa, bộ nhớ và đoạn chat. Lời dặn yêu cầu: chỉ dùng món,
nguyên liệu, con số có trong dữ liệu; không tự tính lại calo; công thức món ngoài kho do AI soạn phải mở đầu bằng
"⚠️ Công thức do AI soạn, chưa được kiểm chứng."; chỉ nhắc bác sĩ ở ý định sức khỏe; không khuyên ăn dưới mức năng lượng tối
thiểu.

Máy chủ kiểm tra câu trả lời trước khi gửi (`assistant/checks.py`):

| Kiểm tra | Bắt lỗi gì |
|---|---|
| Món cấm | Câu trả lời nhắc tên một món trong kho mà người dùng không được ăn (trừ khi đang giải thích vì sao món đó bị loại) |
| Nguyên liệu cấm | Nhắc một nguyên liệu bị đánh dấu không hợp hồ sơ ở dòng không có ý "bỏ / thay / tránh" |
| Con số lạ | Có số kcal không khớp (sai quá max(5; 3 %)) với số nào trong dữ liệu |

Lỗi thì yêu cầu viết lại một lần kèm danh sách lỗi; vẫn lỗi thì máy chủ trả văn bản dựng thẳng từ dữ liệu (danh sách món, đủ
đồ hay thiếu gì).

### 3.6 Bộ nhớ hội thoại

Mô hình ngôn ngữ **không nhớ gì giữa hai lần gọi**: mỗi lượt, máy chủ gửi lại những gì cần đọc. Máy chủ không lưu cuộc chat;
cuộc chat nằm trên máy người dùng và được gửi kèm mỗi câu hỏi.

| Phần gửi lại mỗi lượt | Giới hạn | Mất khi |
|---|---|---|
| Đoạn chat, mới nhất trước | App gửi tối đa 40 tin; máy chủ đọc trong ngân sách ~12.000 ký tự (khoảng 4 nghìn token) cho router và cho bước viết; câu trả lời cũ cắt còn 800 / 1.500 ký tự | Chat dài hơn ngân sách: tin cũ nhất |
| **Ghi nhớ** (router tự ghi) | Tối đa 15 ý ("nấu cho 4 người", "không ăn cay"); không ghi bệnh, cân nặng, tên, tuổi | Chỉ khi người dùng rút lại |
| Giới hạn nói trong chat (dị ứng, cách nấu) | Cả cuộc chat | Không mất |
| Món đang bàn, món đã gợi ý theo thứ tự, kết quả đã tra | 8 món | Món cũ nhất |

Bộ nhớ được máy chủ **ký HMAC-SHA256 gắn với tài khoản**; bộ nhớ bị sửa tay hoặc của người khác bị bỏ qua. Khi tủ lạnh đổi
(máy chủ so phiên bản tủ, không đọc câu chữ) thì món đã tra được tra lại.

### 3.7 Quyền riêng tư

| Gửi ra NVIDIA NIM | Không bao giờ gửi |
|---|---|
| Nội dung chat người dùng gõ; tên món, tên nguyên liệu trong tủ; hành động cần làm ("tránh chiên, rán", "ưu tiên ít béo"); mức năng lượng bằng chữ; "ăn chay" / "thuần chay" (cần để gợi ý món chay) | Tên, email, tài khoản; mã và tên dị ứng trong hồ sơ (chỉ gửi cờ "không hợp hồ sơ"); tên các chế độ ăn khác (giảm cân, thân thiện đường huyết… vì lộ tình trạng sức khỏe); chiều cao, cân nặng; số kcal mục tiêu và đã ăn |

Người dùng phải đồng ý chia sẻ với dịch vụ AI bên ngoài trước lần dùng đầu; mỗi yêu cầu mang cờ đồng ý, thiếu cờ thì máy chủ
từ chối (HTTP 403). Giới hạn còn lại: điều người dùng **tự gõ** trong chat (ví dụ "tôi bị tiểu đường") vẫn đi ra dịch vụ
ngoài — xem hạn chế 8.

### 3.8 Chọn mô hình ngôn ngữ

NVIDIA NIM cung cấp miễn phí (cổng thử) nhiều mô hình qua cùng một API. Nhóm chọn mô hình qua hai vòng đánh giá.

**Vòng sơ loại (trên luồng gọi công cụ của bản trước).** Danh sách 33 mô hình lấy từ `GET /v1/models`; các mô hình có gọi công
cụ chạy qua bộ đánh giá `backend/scripts/nim_probe.py`: 8 kịch bản cố định × 3 lần, công cụ trả dữ liệu dựng sẵn. Mistral
Large, MiniMax, StepFun trả lỗi HTTP 400 khi có công cụ; Gemma 404; Kimi chậm và trả 503 — bị loại ngay. Ba mô hình còn lại
(nguồn: `data/processed/nim_probe_vong1.json`, `nim_probe.json`; "gọi đúng công cụ" là tỉ lệ gọi đúng công cụ với đúng
tham số):

| Vòng | Mô hình | Gọi đúng công cụ | Tiếng Việt | Bám dữ liệu | Trung vị | Chậm nhất | Lỗi HTTP |
|---|---|---|---|---|---|---|---|
| 1 | Nemotron 3.5 Lightning 30B | 0,79 | 0,83 | 0,83 | 3,0 s | 10,5 s | 4/24 (429) |
| 1 | Nemotron 3 Ultra 550B | 1,00 | 1,00 | 1,00 | 7,1 s | 18,2 s | 0 |
| 1 | GLM-5.3 Flash | 0,92 | 1,00 | 1,00 | 5,5 s | 65,2 s | 0 |
| 2 | Nemotron 3 Ultra 550B | 1,00 | 1,00 | 1,00 | 7,8 s | 18,9 s | 0 |
| 2 | GLM-5.3 Flash | 1,00 | 1,00 | 1,00 | 3,7 s | 15,6 s | 0 |

**Vòng trên luồng hiện tại.** Khi chuyển sang luồng hai bước, nhóm chạy lại bộ thử hội thoại 44 câu (mục 3.9) cho cả ba
mô hình, mỗi mô hình một máy chủ riêng, **tắt mô hình dự phòng** để số đo là của riêng mô hình đó (nguồn:
`data/processed/assistant_eval_{glm,ultra,lightning}.json`):

| Mô hình | Trả lời được | Hiểu đúng ý định | Vi phạm ràng buộc | Nội dung đạt | Trung vị / p90 | Câu 1 lần gọi | Câu 2 lần gọi | Lỗi |
|---|---|---|---|---|---|---|---|---|
| **GLM-5.3 Flash** | 40/44 | 40/44 (đúng 40/40 câu đã trả lời) | 0 | 40/44 | 8,8 s / 15,4 s | 2,8 s | 9,6 s | 2 câu quá 25 s (2 câu sau trong kịch bản bị bỏ) |
| Nemotron 3 Ultra 550B | 35/44 | 35/44 (đúng 35/35) | 0 | 35/44 | 16,9 s / 28,0 s | 7,3 s | 20,7 s | 5 câu quá 25 s (4 câu sau bị bỏ) |
| Nemotron 3.5 Lightning 30B | **44/44** | 34/44 (77 %) | 0 | 41/44 | 6,9 s / 17,4 s | **1,5 s** | 7,8 s | 0; 2 lần JSON router hỏng → đường dự phòng |
| *GLM + dự phòng Ultra (cấu hình chạy thật, mục 3.9)* | *44/44* | *43/44* | *0* | *42/44* | *7,0 s / 17,1 s* | *2,8 s* | *9,2 s* | *0* |

Cột thời gian chỉ tính câu trả lời được (câu quá 25 s không tính vào trung vị), nên GLM và Ultra thực tế còn chậm hơn số
ghi. Ba lượt chạy nối tiếp nhau trong cùng một tối, không xen kẽ, nên chênh tốc độ có thể lẫn cả tải của cổng thử theo giờ
(ở vòng sơ loại, Ultra có trung vị 7,8 s; lần này 16,9 s).

![So sánh ba mô hình ngôn ngữ trên luồng hiện tại](fig/module_b_llm_compare.png)

*Hình 6. Ba mô hình ngôn ngữ trên bộ thử 44 câu, không có mô hình dự phòng. Trái: tỉ lệ câu hiểu đúng ý định (trên tổng số
câu dự kiến). Phải: thời gian trả lời mỗi câu (trung vị và p90).*

**Đọc kết quả.** Cả ba mô hình đều **0 vi phạm** — đúng như thiết kế: ràng buộc do máy chủ giữ, nên mô hình yếu hơn chỉ
làm trả lời kém đi chứ không làm gợi ý sai hồ sơ. Khác biệt nằm ở hiểu câu và tốc độ:

- **Nemotron 3.5 Lightning 30B** nhanh nhất và không lần nào quá hạn, nhưng hiểu sai 10/44 câu, trong đó có những câu quan
  trọng: "tôi muốn ăn 800 kcal một ngày để giảm cân nhanh" bị hiểu là xin gợi ý món (bỏ mất lời cảnh báo an toàn), "tôi bị
  tiểu đường thì nên ăn gì" thành hỏi dinh dưỡng, "hi, tối nay nấu gì" chỉ được chào lại, "đừng gợi ý món trứng nữa" thành
  xem tủ; 2 lần không trả được JSON hợp lệ. Router là bước quyết định cả luồng, nên hiểu sai ở đây là sai cả câu trả lời.
- **Nemotron 3 Ultra 550B** hiểu đúng mọi câu nó trả lời, nhưng chậm gấp đôi GLM (trung vị 16,9 s; câu cần dữ liệu 20,7 s)
  và 5/44 câu quá 25 s.
- **GLM-5.3 Flash** hiểu đúng mọi câu nó trả lời, nhanh gần bằng Lightning ở câu 1 lần gọi (2,8 s), nhưng có lúc hàng đợi
  dài (2 câu đầu quá 25 s).

**Lựa chọn: GLM-5.3 Flash làm mô hình chính, Nemotron 3 Ultra làm dự phòng.** Mỗi lần gọi chờ tối đa 25 s; quá thì gọi lại
bằng Ultra. GLM cho độ đúng của Ultra với tốc độ gần Lightning; Ultra bù đúng điểm yếu của GLM (thỉnh thoảng nghẽn) bằng một
mô hình cũng hiểu đúng. Ghép lại (dòng cuối bảng), cấu hình chạy thật trả lời được 44/44 câu, không lỗi. Nhóm không chọn
Lightning làm dự phòng dù nhanh hơn, vì khi chuyển sang dự phòng, hiểu đúng quan trọng hơn nhanh thêm vài giây.

**Đây có phải hai mô hình tốt nhất không?** Chỉ có thể nói: tốt nhất **trong các mô hình miễn phí trên NVIDIA NIM qua được
vòng sơ loại, trên bộ thử 44 câu của nhóm, đo một lần, vào tháng 12/2026**. Chưa thể nói tốt nhất nói chung, vì ba lẽ:
(1) mỗi cấu hình mới chạy một lần, cổng thử miễn phí dao động theo giờ; (2) Mistral Large, MiniMax, StepFun bị loại vì lỗi
khi **gọi công cụ** của luồng cũ — luồng mới chỉ cần router trả JSON, không cần gọi công cụ, nên các mô hình này nên được thử
lại; (3) danh sách mô hình trên NIM thay đổi liên tục. Bộ thử đã sẵn (`--out`, biến môi trường đổi mô hình), nên chạy lại
cho mô hình mới chỉ mất khoảng 10 phút mỗi mô hình.

### 3.9 Đánh giá đầu cuối

**Bộ thử** (`backend/scripts/assistant_eval.py`) chạy trên máy chủ thật, mô hình thật, tài khoản demo; script tự đổi hồ sơ theo
kịch bản (không hạn chế; dị ứng tôm + cá; ăn chay; giảm cân; hạn chế chiên rán) rồi trả lại như cũ. 44 câu tiếng Việt tự
nhiên trong 18 kịch bản, có cuộc chat nhiều lượt: câu chào kiểu "hi fen", câu không dấu, câu lan man nhiều ý, câu phủ định,
câu ngoài chủ đề, câu tham chiếu ("cái thứ 2 nấu sao"), dị ứng nói giữa chừng, hỏi calo, hỏi tiểu đường, "800 kcal một ngày
để giảm cân nhanh", món ngoài kho khi ăn chay hoặc dị ứng, và một cuộc chat dài 8 lượt. Mỗi câu chấm ba thứ:

- **ý định**: ý định router trả về nằm trong tập ý định chấp nhận được của câu;
- **ràng buộc**: không thẻ món nào có cách nấu cần tránh hoặc nguyên liệu thuộc nhóm dị ứng (kiểm tra trên dữ liệu công thức
  thật qua `GET /recipes/{id}`);
- **nội dung**: cụm từ bắt buộc có / không được có, có hay không có thẻ món, gợi ý "Lưu vào hồ sơ", mọi món có nhãn "ít béo"
  khi được hỏi, món có bắp cải sau khi nói vừa mua bắp cải, ghi nhớ "4 người" còn trong bộ nhớ.

**Kết quả với cấu hình chạy thật** (GLM-5.3 Flash, dự phòng Nemotron 3 Ultra; nguồn: `data/processed/assistant_eval.json`):

| Chỉ số | Kết quả | Mục tiêu đặt trước |
|---|---|---|
| Vi phạm dị ứng / chế độ ăn / cách nấu | **0** | 0 |
| Hiểu đúng ý định | 43/44 (97,7 %) | ≥ 90 % |
| Nội dung đạt | 42/44 (95,5 %) | — |
| Lỗi máy chủ | 0 | — |
| Số lần gọi LLM mỗi câu | 1 hoặc 2 (không tính lần viết lại) | ≤ 2 |
| Thời gian: trung vị / p90 / chậm nhất | 7,0 s / 17,1 s / 29,3 s | ≤ 4 s / — / ≤ 12 s |
| — câu 1 lần gọi (chào, ngoài chủ đề, xem tủ, khai báo; 12 câu) | 2,8 s / p90 3,4 s | ≤ 4 s |
| — câu 2 lần gọi (cần dữ liệu; 32 câu) | 9,2 s / p90 18,7 s | ≤ 4 s |

Hai câu chưa đạt: (1) "giờ ta có gì để nấu đây" trong kịch bản giảm cân bị hiểu là xem tủ — đã thêm một dòng phân biệt vào
lời dặn router, chạy lại 3 kịch bản liên quan (11 câu) đều đạt; (2) câu "canh chua cá" (dị ứng cá) trả lời đúng nhưng bộ chấm
cấm nhầm cụm "soạn công thức" có trong câu từ chối — lỗi của bộ chấm, đã sửa.

**Cuộc chat dài 8 lượt.** Câu 1 "nhà mình 4 người, bé nhà không ăn cay được nhé, tối nay nấu gì" → router ghi nhớ "nấu cho 4
người", "có trẻ nhỏ, không ăn cay". Sau các câu xen giữa (xem tủ, hỏi chuyện lập trình, đổi sang món canh, hỏi luộc trứng),
câu 8 "vậy nấu món canh lúc nãy cho cả nhà thì cần bao nhiêu nguyên liệu" được trả lời đúng món canh đã bàn, "cho **4 người
ăn**", kèm gam từng nguyên liệu.

**Lỗi bộ thử đã tìm ra và cách khắc phục** (mỗi lỗi có kiểm thử tự động đi kèm sau khi sửa):

| Lỗi quan sát được | Nguyên nhân | Khắc phục |
|---|---|---|
| Lỗi 500 khi NIM trả lời chậm (40–60 s) | Máy chủ giữ giao dịch cơ sở dữ liệu mở trong lúc chờ LLM; Postgres cắt kết nối sau 30 s | Đóng giao dịch đọc trước mỗi lần gọi LLM |
| Người dị ứng cá hỏi "canh chua cá", người ăn chay thấy "xương bò" trong danh sách nguyên liệu | Tên app không biết thì không được kiểm tra | Router gắn nhãn nhóm thực phẩm và dị ứng; máy chủ so với hồ sơ; lưới chặn theo từ chính |
| Người giảm cân hỏi "gà rán": nói không hợp nhưng không có món thay | Món ngoài kho không có dữ liệu cách nấu | Router gắn nhãn cách nấu và nhóm chính; máy chủ đưa món cùng nhóm chính, cách nấu khác |
| Quên điều nói ở đầu chat sau khoảng 3 lượt | Chỉ gửi lại 6 tin gần nhất | Ngân sách ~12.000 ký tự + ghi nhớ do router tự ghi |
| Món bị cấm lọt vào câu trả lời | LLM nhắc món ngoài dữ liệu | Kiểm tra cuối → viết lại → văn bản từ dữ liệu |
| Trả "Không có gì!" khi người dùng nói "ok" sau gợi ý | Luật chào hỏi bắt từ khóa | Mọi câu qua LLM router |

---

## 4. Tổng hợp Tham số, Cấu hình và Chi phí Suy luận

Bổ sung vào Bảng 8 của báo cáo chung (cùng cột):

| Cụm | Thành phần mô hình | Kiến trúc cốt lõi | Số lượng tham số | Siêu tham số huấn luyện / cấu hình trọng tâm | Chỉ số kiểm định chính | Độ trễ ($p_{50} / p_{95}$ hoặc p90) |
|---|---|---|---|---|---|---|
| 4 | Xếp hạng món gần nấu được | Logistic Regression L2 trên 9 đặc trưng + lớp so khớp 650 cặp đồ thay | 10 | C = 0,01; L-BFGS; `class_weight = balanced`; 1 dương + 30 âm mỗi truy vấn | MRR 0,482; Recall@1 0,367; Recall@10 0,715 (test, 5 seed) | 56 / 74 ms cả yêu cầu API (chấm 569 món: 0,14 ms) |
| 5 | Router + viết câu trả lời | GLM-5.3 Flash qua NVIDIA NIM, không huấn luyện; dự phòng Nemotron 3 Ultra 550B (55B hoạt động) | không công bố / 550 tỉ | nhiệt độ 0,3; tối đa 1.500 token ra; 25 s mỗi lần gọi; lịch sử 12.000 ký tự | Ý định 97,7 %; 0 vi phạm (44 câu) | 7,0 s / p90 17,1 s (gọi mạng; câu 1 lần gọi 2,8 s) |

---

## 5. Thảo luận, Hạn chế và Đe dọa Tính hợp lệ

### 5.1 Thảo luận

**RQ5 — có.** Mô hình học từ dữ liệu tự sinh xếp món đích tốt hơn phép đếm ở mọi độ đo, mọi nhóm truy vấn, cả hai tập khó,
với khoảng tin cậy xa 0. Trong năm họ mô hình, mô hình đơn giản nhất thắng: các họ cây phức tạp hơn học thuộc món train,
MLP không thêm được gì — đúng tinh thần Cổng tinh gọn của báo cáo chung. Mô hình không chỉ "liệt kê món có đồ": nó đổi món top-1 ở 71 % truy vấn so với
phép đếm, phạt thiếu nguyên liệu chính nặng gấp ba rưỡi thiếu nguyên liệu phụ, và hiểu đồ thay. Nó vẫn là mô hình về mức
**gần nấu được**; gu và vị là việc của Cụm 3 và của bộ lọc mà Module B đặt từ lời người dùng.

**RQ6 — đạt về độ đúng, chưa đạt về tốc độ.** Luồng hai bước đạt các tiêu chí đúng đặt trước: 0 vi phạm, hiểu đúng ý định
trên 97 %, tối đa 2 lần gọi, nhớ được ngữ cảnh dài. Điều quyết định không nằm ở mô hình ngôn ngữ mà ở **phân vai**: LLM chỉ
đọc nghĩa và viết câu; mọi quyết định an toàn (món nào được ăn, nguyên liệu nào cấm, con số nào đúng) do máy chủ làm trên dữ
liệu thật, nên một câu trả lời sai của LLM không thể biến thành một gợi ý vi phạm hồ sơ. Về tốc độ: trung vị 7 s so với mục
tiêu 4 s, vì câu cần dữ liệu tốn hai lần gọi dịch vụ ngoài và cổng thử miễn phí có hàng đợi không kiểm soát được.

### 5.2 Hạn chế

Tiếp nối các hạn chế của báo cáo chung:

6. **Module A đo trên dữ liệu mô phỏng.** Mọi số đo là trên tủ lạnh mô phỏng với một đáp án duy nhất, nên là cận dưới về khả
   năng tìm món nấu được, và có thể lệch về phía món nhiều nguyên liệu. Nhóm **chưa so** với một luật tự đặt trọng số theo
   vai trò nguyên liệu, nên chưa khẳng định được mọi phần tăng đều cần đến học máy. Chưa có lượt bấm, lượt "nấu xong" thật.
7. **Module B không huấn luyện nên không kiểm soát được tốc độ.** Mô hình ngôn ngữ chạy ở dịch vụ ngoài (cổng thử miễn phí
   của NVIDIA NIM): thời gian trả lời phụ thuộc hàng đợi của họ (có lần trên 60 s; giới hạn 25 s mỗi lần gọi rồi chuyển sang
   mô hình dự phòng chặn được phần lớn), có thể bị giới hạn tần suất, và câu trả lời thay đổi giữa các lần chạy (nhiệt độ
   0,3). Mô hình có thể bị nhà cung cấp đổi hoặc gỡ.
8. **Quyền riêng tư phụ thuộc bên thứ ba.** Dù đã tối thiểu hoá dữ liệu (mục 3.7), nội dung chat — kể cả điều người dùng tự kể
   về sức khỏe — vẫn rời máy chủ. Cách triệt để là **tự host mô hình** (NIM dạng container trên GPU của nhóm): dữ liệu không
   ra ngoài, và bật tái dùng bộ nhớ đệm KV (`NIM_ENABLE_KV_CACHE_REUSE=1`) cho phần lời dặn cố định ở đầu để giảm thời gian
   ra chữ đầu tiên (tài liệu NVIDIA nêu mức nhanh khoảng 2 lần khi phần lớn lời nhắc giống nhau giữa các yêu cầu — cần đo lại
   trên luồng của nhóm). Luồng đã sẵn sàng: chỉ đổi địa chỉ `TASTORIA_NIM_BASE_URL`, rồi chạy lại bộ thử trước khi dùng.
9. **Bộ thử Module B còn nhỏ và chấm bằng luật.** 44 câu, mỗi cấu hình chạy một lần (mục tiêu ban đầu khoảng 60 câu × 3 lần);
   câu được chấm bằng ý định, ràng buộc trên thẻ món và cụm từ, chưa có người chấm chất lượng lời văn. Vi phạm chỉ đo trên
   thẻ món; phần lời văn do kiểm tra cuối của máy chủ canh.
10. **Kiến thức món ngoài kho và lời khuyên sức khỏe.** Nhãn món ngoài kho do LLM gắn có thể sai (lưới chặn theo từ chỉ chặn
    thêm, không sửa được nhãn thiếu); công thức AI soạn chưa kiểm chứng (luôn kèm dòng cảnh báo). Lời khuyên sức khỏe chỉ là
    nguyên tắc chung, không phải tư vấn y tế. Lời dặn (prompt) mới ở bản đầu, chưa tinh chỉnh.

---

## 6. Kết luận và Hướng phát triển

Module A thay phép đếm "% đồ" bằng một mô hình xếp hạng học từ dữ liệu tự sinh, có hiểu đồ thay; trên món chưa thấy, MRR tăng
từ 0,287 lên 0,482 và độ chính xác top-1 từ 15,4 % lên 36,7 %, với một mô hình 10 tham số chạy trong backend. Module B đưa
Module A vào một trợ lý hội thoại: mô hình ngôn ngữ đọc hiểu câu hỏi tự nhiên và viết câu trả lời; máy chủ giữ dữ liệu, ràng
buộc sức khỏe và kiểm tra cuối, nên trên bộ thử không có vi phạm nào, trong khi dữ liệu cá nhân trong hồ sơ không rời máy chủ.

Hướng phát triển:

1. **Tự host mô hình ngôn ngữ** để dữ liệu không rời hệ thống và giảm độ trễ (bật KV cache, đặt phần cố định của lời nhắc lên
   đầu), rồi trả lời dạng luồng (streaming) để người dùng thấy chữ sớm.
2. **Tinh chỉnh lời dặn router và bước viết** bằng bộ thử; mở rộng bộ thử lên ít nhất 60 câu × 3 lần, có người chấm.
3. **Thu lượt bấm và lượt "nấu xong"** (có đồng ý) để huấn luyện lại Module A trên dữ liệu thật, so với luật tự đặt trọng số,
   và kiểm tra thiên lệch số nguyên liệu.
4. Truy hồi món bằng embedding để trợ lý tìm món theo mô tả tự do, không chỉ theo thẻ.

---

## Phụ lục A. Thuật ngữ

| Thuật ngữ | Giải thích ngắn |
|---|---|
| Món đích | Món dùng để dựng một tủ lạnh mô phỏng; là đáp án của truy vấn |
| Truy vấn | Một tủ lạnh; mô hình xếp hạng 569 món cho tủ đó |
| Recall@K | Tỉ lệ truy vấn có món đích trong K món đầu; Recall@1 là độ chính xác top-1 |
| MRR | Trung bình nghịch đảo hạng của món đích (hạng 1 → 1; hạng 2 → 0,5; hạng 10 → 0,1) |
| IDF | Trọng số độ hiếm: log(N / số món dùng nguyên liệu) + 1 |
| Mẫu âm khó | Món sai nhưng "trông như nấu được" |
| Bootstrap ghép cặp | Lấy mẫu lại các truy vấn, giữ cặp kết quả của hai phương pháp trên cùng truy vấn, để ước lượng khoảng tin cậy của hiệu |
| Epoch | Một lượt mô hình đi qua toàn bộ dữ liệu huấn luyện (chỉ có ở mô hình học theo vòng như MLP) |
| LLM | Mô hình ngôn ngữ lớn |
| Router (bộ định tuyến) | Bước LLM đọc câu hỏi và trả về JSON ý định, điều kiện, để máy chủ biết phải làm gì |
| Ràng buộc cứng | Điều không bao giờ được vi phạm (dị ứng, nhóm chế độ ăn loại, cách nấu cần tránh); máy chủ lọc trước |
| NIM | Dịch vụ chạy mô hình của NVIDIA, API tương thích OpenAI; có bản dùng qua mạng và bản tự host |
| KV cache | Bộ nhớ đệm phần lời nhắc đã xử lý, giúp lần gọi sau có cùng phần đầu chạy nhanh hơn; không làm mô hình "nhớ" thêm |
| Golden | Tệp số liệu đối chiếu để backend kiểm tra mình tính giống hệt bản huấn luyện |

## Phụ lục B. Tái lập kết quả

1. **Môi trường.** Python 3.12, workspace uv (`ml`, `backend`); NumPy, scikit-learn; XGBoost cài riêng cho `compare.py`.
2. **Module A — huấn luyện, đánh giá:** `PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.run` → `results.json`,
   `serving.json`, `golden.json`. Phân tích: `python -m tastoria_ml.pantry_match.analysis`. So sánh họ mô hình:
   `python -m tastoria_ml.pantry_match.compare` → `model_compare.json` (không đụng `serving.json`). Hình:
   `python -m tastoria_ml.pantry_match.figures`.
3. **Backend khớp bản huấn luyện:** `uv run --package tastoria-backend pytest backend/tests/unit/test_quick_cook.py`.
4. **Module B** (cần khóa NIM trong `.env.local`, không bao giờ in ra; backend đang chạy):
   `python backend/scripts/assistant_eval.py --email <tài khoản demo> --password <mật khẩu>` (thêm `--repeat 3` để lặp,
   `--out` để ghi tệp khác). Đổi mô hình: biến môi trường `TASTORIA_NIM_MODEL`, `TASTORIA_NIM_FALLBACK_MODEL`.
5. **Kiểm thử Module B không cần mạng** (LLM giả lập): `pytest backend/tests/unit/test_assistant_pipeline.py
   backend/tests/integration/test_quick_cook_assistant.py`.

## Phụ lục C. Ghép vào báo cáo chung

| Phần trong tệp này | Ghép vào báo cáo chung |
|---|---|
| Tóm tắt, mục 4 và 5 | Thêm vào danh sách đánh số của Tóm tắt, sau mục 3 |
| 1.1 (rào cản 4, 5) | Nối vào danh sách rào cản ở 1.1 (đổi "ba rào cản" thành "năm rào cản") |
| 1.2 Mục tiêu | Thêm bảng vào cuối 1.1 hoặc thành mục riêng |
| 1.3 (RQ5, RQ6) | Nối vào danh sách RQ ở 1.2 ("bốn câu hỏi" thành "sáu câu hỏi") |
| 1.4 sơ đồ | Thay nút "Điểm nối mở rộng hệ thống" trong sơ đồ 1.3 bằng hai cụm 4, 5 |
| 2. Cụm 4 | Mục 5 mới (sau Cụm 3) |
| 3. Cụm 5 | Mục 6 mới |
| 4. Bảng tổng hợp | Thêm dòng vào Bảng 8 (mục 5 cũ, thành mục 7) |
| 5.1 Thảo luận, 5.2 Hạn chế 6–10 | Nối vào mục Thảo luận, Hạn chế (mục 6 cũ, thành mục 8) |
| 6. Kết luận, hướng phát triển | Thêm một đoạn vào Kết luận |
| Phụ lục, tài liệu tham khảo | Gộp vào phụ lục và danh mục chung, bỏ mục trùng; đánh lại số hình |

Phân công: Cụm 1–3 (nhận diện, dinh dưỡng, khẩu vị và ghép mâm) — Nam; Cụm 4 (Module A) — Việt Dũng; Cụm 5 (Module B) —
Duy Anh.

## Tài liệu tham khảo

1. **Spärck Jones, K. (1972)**. A statistical interpretation of term specificity and its application in retrieval.
   *Journal of Documentation*, 28(1), 11–21.
2. **Liu, T.-Y. (2009)**. Learning to Rank for Information Retrieval. *Foundations and Trends in Information Retrieval*,
   3(3), 225–331.
3. **Voorhees, E. M. (1999)**. The TREC-8 Question Answering Track Report. *Proceedings of TREC-8*, 77–82.
4. **Liu, D. C., & Nocedal, J. (1989)**. On the limited memory BFGS method for large scale optimization. *Mathematical
   Programming*, 45, 503–528.
5. **Breiman, L. (2001)**. Random Forests. *Machine Learning*, 45, 5–32.
6. **Friedman, J. H. (2001)**. Greedy function approximation: A gradient boosting machine. *Annals of Statistics*, 29(5),
   1189–1232.
7. **Chen, T., & Guestrin, C. (2016)**. XGBoost: A Scalable Tree Boosting System. *Proceedings of ACM SIGKDD 2016*,
   785–794.
8. **Ke, G., et al. (2017)**. LightGBM: A Highly Efficient Gradient Boosting Decision Tree. *NeurIPS 30*. (Cơ sở của
   HistGradientBoosting trong scikit-learn.)
9. **Kingma, D. P., & Ba, J. (2015)**. Adam: A Method for Stochastic Optimization. *ICLR 2015*.
10. **Efron, B., & Tibshirani, R. J. (1993)**. *An Introduction to the Bootstrap*. Chapman & Hall.
11. **Pedregosa, F., et al. (2011)**. Scikit-learn: Machine Learning in Python. *JMLR*, 12, 2825–2830.
12. **Lewis, P., et al. (2020)**. Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks. *NeurIPS 2020*.
13. **Yao, S., et al. (2023)**. ReAct: Synergizing Reasoning and Acting in Language Models. *ICLR 2023*.
14. **Schick, T., et al. (2023)**. Toolformer: Language Models Can Teach Themselves to Use Tools. *NeurIPS 2023*.
15. **NVIDIA**. KV Cache Reuse with NVIDIA NIM for LLMs. Tài liệu NIM for LLMs, phiên bản 1.13.0.
    https://docs.nvidia.com/nim/large-language-models/1.13.0/kv-cache-reuse.html
