# Báo cáo Học máy — Module A (xếp hạng món gần nấu được) và Module B (Trợ lý bếp)

Mã nguồn: module A ở `ml/src/tastoria_ml/pantry_match/` (huấn luyện, đánh giá) và
`backend/src/tastoria/modules/meal/quick.py` (chạy thật); module B ở `backend/src/tastoria/modules/assistant/` và
bộ đánh giá `backend/scripts/nim_probe.py`. Kết quả máy đọc được: `data/processed/pantry_match/{results,analysis}.json`
và `data/processed/nim_probe.json`. Mọi con số trong báo cáo đọc từ các tệp đó; đường dẫn ghi cạnh từng bảng. Số làm
tròn 3 chữ số; số đầy đủ ở tệp nguồn.

> **Phạm vi của các số đo.** Nhóm chưa có tủ lạnh thật và chưa có lượt bấm của người dùng thật. Module A được huấn
> luyện và đo trên **tủ lạnh mô phỏng** dựng từ kho 569 công thức (mục 3.3); module B được đo trên **8 kịch bản cố định
> với công cụ trả dữ liệu dựng sẵn** (mục 3.5). Các con số trả lời câu hỏi "phương pháp nào xếp đúng món hơn trong điều
> kiện có kiểm soát" và "mô hình ngôn ngữ nào gọi đúng công cụ, nhanh hơn", không phải "người dùng hài lòng đến đâu".

## Tóm tắt

Tab Nấu nhanh của ứng dụng trước đây xếp món theo **phần trăm nguyên liệu có trong tủ** (đếm). Cách đếm coi hành lá và
thịt bò ngang nhau, không biết thịt lợn xay có thể thay thịt băm, và cho hàng chục món cùng 100 %. **Module A** thay phép
đếm bằng ba lớp: (1) so khớp có hiểu đồ thay thế theo ngữ cảnh món (650 cặp thay thế), (2) một mô hình xếp hạng học từ dữ
liệu, Logistic Regression trên 9 đặc trưng của cặp (tủ lạnh, món), so sánh với Gradient Boosting, (3) xếp hạng trên toàn
bộ 569 món. Dữ liệu huấn luyện là tủ lạnh mô phỏng tự giám sát: lấy nguyên liệu một món, bỏ bớt, đổi sang đồ thay, trộn
đồ nhiễu; món gốc là đáp án. Trên tập test gồm các món **chưa từng làm đáp án khi huấn luyện** (5 seed, 570 truy vấn mỗi
seed), MRR tăng từ 0,287 ± 0,012 (đếm) lên 0,482 ± 0,011 (Logistic Regression); Recall@1 từ 0,154 lên 0,367. Hiệu MRR
+0,195, khoảng tin cậy 95 % bootstrap ghép cặp [0,184; 0,207]. Tắt lớp đồ thay làm MRR giảm 0,039 [0,032; 0,047];
Gradient Boosting kém Logistic Regression 0,038 [0,027; 0,049]. Mô hình chọn món top-1 khác phép đếm ở 71 % truy vấn.

**Module B** là trợ lý dạng hội thoại chạy trên NVIDIA NIM (API tương thích OpenAI). Nó không chỉ gọi API: một vòng lặp
tác tử (agent) tối đa 4 lượt gọi 4 công cụ nối vào cơ sở dữ liệu của ứng dụng, trong đó công cụ `goi_y_mon` **chính là
module A** có thêm bộ lọc vị, loại món và nhóm nguyên liệu chính. Tủ lạnh được đọc sẵn trước lượt đầu; máy chủ bổ sung
các vị người dùng đã viết khi mô hình ngôn ngữ quên, tự nới điều kiện khi tủ chưa đáp ứng món nào, và chuyển sang mô hình
dự phòng khi mô hình chính quá tải. Mô hình ngôn ngữ được chọn bằng một bộ đánh giá đo độ chính xác gọi công cụ, mức bám
kết quả công cụ và độ trễ (mục 5.5).

## 1. Giới thiệu

### 1.1 Bối cảnh

Người dùng mở ứng dụng với một câu hỏi: "tủ lạnh đang có những thứ này, nấu được gì?". Câu trả lời tốt phải (a) đưa
lên đầu các món nấu được hoặc gần nấu được, (b) hiểu rằng thiếu thịt bò là thiếu nặng, còn thiếu hành lá là thiếu nhẹ,
(c) biết đồ trong tủ có thể thay cho đồ món cần. Phép đếm "% đồ" không làm được (b) và (c), và với tủ lạnh có nhiều đồ
phổ biến thì rất nhiều món đạt cùng một tỉ lệ, nên thứ tự giữa chúng là ngẫu nhiên.

Câu hỏi thứ hai đến khi người dùng muốn diễn đạt bằng lời: "món mặn, có vị chua, đậm đà, có thịt", "hướng dẫn tôi nấu
trứng đúc thịt với đồ đang có", hay một món không có trong kho như beefsteak Wellington. Các yêu cầu này cần hiểu ngôn
ngữ tự nhiên, nên dùng mô hình ngôn ngữ lớn; nhưng mô hình ngôn ngữ một mình không biết tủ lạnh của người dùng và dễ bịa
món. Module B nối mô hình ngôn ngữ vào dữ liệu thật của ứng dụng và vào module A.

### 1.2 Câu hỏi nghiên cứu

- **RQ1.** Một mô hình xếp hạng học từ dữ liệu có xếp món đích lên cao hơn phép đếm "% đồ" khi đánh giá trên các món
  chưa thấy lúc huấn luyện không?
- **RQ2.** Lớp hiểu đồ thay thế đóng góp bao nhiêu, và mô hình tuyến tính hay mô hình cây (Gradient Boosting) phù hợp hơn
  với dữ liệu này?
- **RQ3.** Mô hình có thật sự học điều khác phép đếm, hay chỉ "liệt kê món có đồ" theo một cách khác?
- **RQ4.** Với vai trò trợ lý bếp, mô hình ngôn ngữ nào trên NVIDIA NIM gọi đúng công cụ, bám kết quả công cụ và trả lời
  đủ nhanh; và các lưới an toàn phía máy chủ sửa được những lỗi nào?

### 1.3 Giả thuyết chính (H1)

Trên tập test, Logistic Regression (S3) có MRR cao hơn phép đếm (S0). Kiểm định bằng bootstrap ghép cặp trên từng truy
vấn (gộp 5 seed); H1 được chấp nhận nếu khoảng tin cậy 95 % của hiệu MRR (S3 − S0) nằm hoàn toàn trên 0. Các so sánh
S3 với S3 không đồ thay và S3 với Gradient Boosting được báo cáo cùng cách, nhưng là mô tả.

### 1.4 Đóng góp

1. Thiết kế dữ liệu tự giám sát (tủ lạnh mô phỏng) cho bài toán chưa có nhãn, chia train/dev/test **theo món đích**,
   lặp 5 seed, chọn mọi siêu tham số chỉ trên dev.
2. Bộ đặc trưng phân biệt vai trò nguyên liệu (chính / phụ / gia vị), độ hiếm (IDF) và đồ thay theo ngữ cảnh món.
3. Độ đo có xử lý hòa điểm (kỳ vọng dưới cách xếp ngẫu nhiên trong nhóm hòa), công bằng với phép đếm vốn hòa rất nhiều.
4. Kiểm tra tính hợp lệ: ablation lớp đồ thay, hai tập test khó, phân nhóm theo độ khó, độ quan trọng hoán vị, đường học,
   và đối chiếu trực tiếp với phép đếm (RQ3).
5. Đưa mô hình vào sản phẩm: backend tính lại bằng NumPy, kiểm tra khớp từng số với `ml` qua tệp đối chiếu (golden).
6. Trợ lý bếp dạng tác tử có công cụ, dùng module A làm công cụ xếp hạng; bộ đánh giá chọn mô hình ngôn ngữ theo độ chính
   xác và độ trễ; lưới an toàn phía máy chủ; quyền riêng tư (không gửi thông tin cá nhân ra dịch vụ ngoài).

### 1.5 Cách đọc báo cáo

Mục 2 mô tả chức năng và luồng xử lý của hai module; mục 3 dữ liệu; mục 4 phương pháp; mục 5 kết quả chính; mục 6 kiểm
tra tính hợp lệ; mục 7 phân tích bổ sung; mục 8–10 thảo luận, hạn chế, kết luận. Phụ lục A là thuật ngữ, Phụ lục B hướng
dẫn tái lập, Phụ lục C đối chiếu khung sườn báo cáo và phân công viết.

## 2. Chức năng và luồng xử lý của hai module

### 2.1 Module A — xếp hạng món gần nấu được từ tủ lạnh

**Đầu vào:** danh sách nguyên liệu đang có trong tủ (các lô còn dùng được, đã bỏ gia vị nền như muối, đường, dầu ăn,
nước mắm — 8 loại mà mọi bếp được coi là có). **Đầu ra:** danh sách món đã xếp hạng; mỗi món kèm điểm, tỉ lệ đáp ứng,
ba danh sách *Tủ có / Dùng thay / Còn thiếu*, và nhãn "Đủ đồ" nếu không thiếu nguyên liệu bắt buộc nào.

Ba lớp:

| Lớp | Chức năng | Học hay luật | Mã |
|---|---|---|---|
| 1. So khớp và đồ thay | Với từng nguyên liệu bắt buộc của món: **có** nếu tủ có đúng thứ đó; **thay** nếu tủ có đồ thay hợp ngữ cảnh món (cùng nhóm thực phẩm; ưu tiên cặp khớp cả loại món và cách nấu → chỉ loại món → chỉ cách nấu → không ngữ cảnh, rồi điểm thay cao hơn); còn lại là **thiếu** | Luật trên bảng 650 cặp | `pantry_match/substitutes.py`, `features.py::match` |
| 2. Mô hình xếp hạng | Biến kết quả so khớp thành 9 đặc trưng, chấm điểm bằng Logistic Regression | **Học** (mục 4) | `features.py`, `run.py` |
| 3. Xếp hạng toàn kho | Chấm cả 569 món, bỏ món không có nguyên liệu nào trong tủ, đặt món đủ đồ lên trước, ẩn món tủ đáp ứng dưới 50 % | Luật hiển thị | `backend/.../meal/service.py::quick_cook` |

Luồng xử lý (huấn luyện ở `ml`, chạy thật ở backend):

```mermaid
flowchart LR
  subgraph ML["ml (ngoại tuyến)"]
    KB[(Kho 569 công thức<br/>+ 650 cặp đồ thay)] --> SIM[Tủ lạnh mô phỏng<br/>5 seed]
    SIM --> FEAT1[So khớp + 9 đặc trưng]
    FEAT1 --> TRAIN[LR / GBDT<br/>chọn trên dev]
    TRAIN --> EVAL[Test: R@K, MRR,<br/>bootstrap]
    TRAIN --> SERV[serving.json<br/>hệ số, chuẩn hoá, IDF]
    TRAIN --> GOLD[golden.json]
  end
  subgraph BE["backend (trực tuyến)"]
    PANTRY[(Các lô trong tủ)] --> MATCH[Lớp 1: có / thay / thiếu]
    MATCH --> FEAT2[9 đặc trưng<br/>NumPy]
    SERV --> SCORE
    FEAT2 --> SCORE[Lớp 2: điểm LR]
    SCORE --> RULE[Lớp 3: đủ đồ trước,<br/>ẩn món dưới 50 %]
    RULE --> API["GET /quick-cook"]
  end
  GOLD -. kiểm tra khớp từng số .-> FEAT2
  API --> APP[Tab Nấu ăn → Nấu nhanh]
  API --> TOOL[Công cụ goi_y_mon<br/>của module B]
```

Ví dụ thật trên tài khoản demo (tủ có trứng gà, cà chua, hành lá, rau muống, thịt lợn xay tươi): món *Trứng đúc thịt*
cần thịt băm; tủ không có thịt băm nhưng có thịt lợn xay tươi, cặp thay thế điểm 0,95, nên món được xếp đầu với nhãn
"Đủ đồ ↺" (↺ là có dùng đồ thay) và tỉ lệ 98 %. Với phép đếm cũ, món này chỉ đạt 67 % và đứng sau các món ít nguyên liệu.
Khi người dùng thêm một món vào tủ, khóa truy vấn của danh sách gồm "dấu vân tay" của tủ nên danh sách tự xếp lại.

Quy ước hiển thị: "Đủ đồ" nghĩa là mọi nguyên liệu bắt buộc (không phải gia vị nền, không tùy chọn) đều có hoặc thay được;
tỉ lệ % có trọng số IDF, đồ thay tính theo điểm thay; món chưa đủ đồ bị chặn trên ở 99 % để con số không mâu thuẫn với nhãn.

**Liệt kê món theo đồ đang có thì có cần ML không?** Không. So khớp nguyên liệu (lớp 1) là luật và đủ để liệt kê. ML chỉ
quyết định **món nào lên trước**, vì phép đếm coi mọi nguyên liệu như nhau. Cùng tủ lạnh ở ví dụ trên, *Canh cà chua trứng*
(thiếu hành tím) và *Bắp cải xào trứng cà chua* (thiếu chính bắp cải) đều được đếm 75 %; ứng dụng xếp món trước hạng 5, món
sau hạng 8. Trên tập test, Recall@1 là 0,154 khi đếm, 0,191 khi dùng luật có trọng số IDF và đồ thay, 0,367 khi dùng Logistic
Regression (mục 5.1). Nhóm **chưa** so với một luật tự đặt trọng số theo vai trò nguyên liệu, nên chưa khẳng định được mọi
phần tăng thêm đều cần đến ML.

### 2.2 Module B — Trợ lý bếp

**Đầu vào:** hội thoại (tối đa 40 tin, mỗi tin tối đa 4000 ký tự; ứng dụng gửi 20 lượt gần nhất) và sự đồng ý chia sẻ
với dịch vụ AI bên ngoài. **Đầu ra:** câu trả lời Markdown, danh sách công cụ đã dùng (hiển thị cho người dùng thấy trợ
lý đã làm gì), các thẻ món trong kho để bấm mở, và tên mô hình đã trả lời.

Bốn công cụ, đều đọc dữ liệu thật của ứng dụng:

| Công cụ | Chức năng | Dùng module nào |
|---|---|---|
| `doc_tu_lanh` | Đồ trong tủ, lượng còn, độ tươi (bỏ gia vị nền) | pantry |
| `goi_y_mon` | Xếp hạng món từ tủ lạnh, có lọc `loai_mon` (mặn/rau/canh), `the_mon` (19 thẻ vị/kết cấu/dịp: chua, cay, đậm đà, giòn, nấu nhanh…), `nguyen_lieu_chinh` (9 nhóm: thịt, gia cầm, cá, hải sản, trứng…), `toi_da_phut` | **module A** (meal.quick_cook) |
| `lay_cong_thuc` | Công thức một món có tên trong kho, đánh dấu từng nguyên liệu có/thay/thiếu theo tủ | catalog, substitute |
| `doi_chieu_nguyen_lieu` | Đối chiếu một danh sách nguyên liệu tự do (của món ngoài kho) với tủ: có / thay được / thiếu / không rõ | catalog, pantry, substitute |

Luồng một lượt hỏi:

```mermaid
sequenceDiagram
  participant U as Ứng dụng (tab Trợ lý)
  participant S as Backend /assistant/messages
  participant T as Công cụ (DB + module A)
  participant L as NVIDIA NIM (GLM-5.3 Flash; dự phòng Nemotron-3 Ultra)
  U->>S: hội thoại + share_with_external_ai
  S->>S: kiểm tra đồng ý (403 nếu chưa), giới hạn 20 lượt/phút
  S->>T: doc_tu_lanh (đọc sẵn, không tốn lượt LLM)
  S->>L: lời dặn hệ thống + "TỦ LẠNH HIỆN TẠI" + hội thoại + 4 công cụ
  loop tối đa 4 lượt
    L-->>S: tool_calls (vd goi_y_mon loai_mon=man, nguyen_lieu_chinh=[thit])
    S->>S: lưới an toàn: thêm vị người dùng đã viết (the_mon ∋ chua)
    S->>T: chạy công cụ
    T-->>S: món, tỉ lệ đáp ứng, đồ thay, còn thiếu (chỉ tên món/nguyên liệu)
    S->>L: kết quả công cụ
  end
  L-->>S: câu trả lời
  S-->>U: reply + tools_used + thẻ món + model
```

Ba kịch bản điển hình:

1. **"Tối nay nấu gì?"** → `goi_y_mon` (module A) → giới thiệu 2–4 món, nói rõ món nào đủ đồ, món nào thiếu gì, đồ
   nào dùng thay. Trợ lý chỉ được giới thiệu món công cụ trả về (không tự nghĩ ra món "trong kho").
2. **"Món mặn, có vị chua, đậm đà và có thịt"** → `goi_y_mon(loai_mon=man, the_mon=[chua, dam_da],
   nguyen_lieu_chinh=[thit])`. Đây là module A có thêm bộ lọc: chỉ xếp hạng trong các món mặn có đủ các thẻ vị đó và có
   nguyên liệu chính thuộc nhóm thịt. Nếu tủ chưa đáp ứng 50 % món nào như vậy, công cụ tự nới ngưỡng và trả các món khớp
   yêu cầu gần nấu được nhất kèm danh sách cần mua (kiểm thử trên máy chủ thật: *Sườn non om sấu chua*, *Dạ dày lợn xào
   dưa chua*, trả lời trong 3,6 giây).
3. **Món ngoài kho ("cho tôi công thức beefsteak Wellington")** → `lay_cong_thuc` không thấy → trợ lý tự liệt kê nguyên
   liệu cần có → `doi_chieu_nguyen_lieu` → hỏi lại người dùng những thứ thiếu hoặc "không rõ" → chỉ hướng dẫn khi đã đủ
   thông tin; công thức tự soạn luôn mở đầu bằng "⚠️ Công thức do AI soạn, chưa được kiểm chứng."

Quyền riêng tư: chỉ tên nguyên liệu và tên món được gửi ra dịch vụ ngoài; không gửi tên, email, hồ sơ sức khỏe hay mã
dị ứng. Nguyên liệu không hợp hồ sơ chỉ được đánh dấu `khong_hop_ho_so`. Lịch sử trò chuyện lưu trên máy người dùng
(AsyncStorage theo tài khoản), bị xóa khi đăng xuất.

### 2.3 Quan hệ giữa hai module

Module B **không thay thế** module A mà **gọi** nó. Mọi câu hỏi "nấu gì" trong trợ lý đều đi qua cùng mô hình xếp hạng
với tab Nấu nhanh, nên thứ tự món trong trò chuyện và trên tab là một. Phần mô hình ngôn ngữ làm hai việc module A không
làm được: hiểu yêu cầu bằng lời để đặt bộ lọc, và trình bày, hướng dẫn nấu theo đúng đồ đang có.

## 3. Dữ liệu

### 3.1 Kho công thức

Nguồn: `data/kb/recipes/<slot>/<slug>.yaml`, đã kiểm tra lược đồ khi nạp (`tastoria_ml.kb.recipes.load_recipes`).

| Thuộc tính | Giá trị |
|---|---|
| Số món | 569 (mặn 304, rau 142, canh 123) |
| Nguyên liệu trong danh mục | 1107, trong đó 8 gia vị nền (bị bỏ khi so khớp) |
| Nguyên liệu khác nhau được các món dùng (không kể gia vị nền) | 264 |
| Số nguyên liệu bắt buộc mỗi món | trung bình 4,34; trung vị 4; từ 1 đến 11 |
| Vai trò của dòng bắt buộc | chính 1050, phụ 73, gia vị 1346 |
| Dòng tùy chọn (không tính khi so khớp) | 119 |

Độ hiếm IDF = log(N / số món cần nguyên liệu) + 1 với N = 569, tính trên kho, không dùng nhãn. Đồ phổ biến có IDF thấp
(tỏi 1,72; hành tím 1,98; hành lá 2,20; ớt 2,41), đồ hiếm có IDF cao (vẹm xanh tươi 7,34).

### 3.2 Bảng đồ thay thế

`data/kb/substitution_pairs.yaml`: 650 cặp cho 325 nguyên liệu. 490 cặp gắn ngữ cảnh cả loại món và cách nấu, 48 chỉ loại
món, 112 không ngữ cảnh. Mỗi cặp có điểm thay (0–1). Một cặp chỉ được dùng khi đồ thay cùng nhóm thực phẩm với nguyên liệu
gốc. Chất lượng bảng được đánh giá trong báo cáo chung (`bao-cao-hoc-may.md` mục 5.3); ở đây bảng là đầu vào cố định.

### 3.3 Tủ lạnh mô phỏng (dữ liệu tự giám sát)

Chưa có tủ lạnh thật nào có nhãn "món người dùng đã nấu". Nhóm dựng dữ liệu bằng cách đảo ngược bài toán: từ một món đích,
dựng một tủ lạnh "gần nấu được" món đó (`pantry_match/simulate.py`):

1. bỏ 0 / 1 / 2 nguyên liệu bắt buộc với xác suất 0,30 / 0,45 / 0,25 (luôn giữ ít nhất một);
2. với xác suất 0,35, đổi một nguyên liệu còn giữ sang một đồ thay hợp ngữ cảnh (vd thịt băm → thịt lợn xay tươi);
3. giữ mỗi nguyên liệu tùy chọn với xác suất 1/2;
4. thêm 3–8 nguyên liệu nhiễu, rút theo tần suất xuất hiện trong kho (đồ phổ biến như hành lá hay gặp hơn).

Đáp án là món đích; ứng viên xếp hạng là **cả 569 món**. Mỗi seed chia món đích 60/20/20 thành train/dev/test, mỗi món
đích sinh 5 tủ lạnh: 1705 truy vấn train, 570 dev, 570 test. Năm seed (20261213–20261217) cho năm cách chia và năm bộ
tủ lạnh khác nhau. Hai tập test khó dùng cùng món test nhưng sinh lại tủ lạnh: *nhiều đồ nhiễu* (10–18 đồ nhiễu) và
*không bỏ nguyên liệu nào*.

### 3.4 Các thiên lệch cấu trúc của dữ liệu

1. **Một đáp án duy nhất.** Một tủ lạnh có thể nấu được nhiều món, nhưng chỉ món đích được tính đúng. Mọi số đo vì vậy
   là **cận dưới**: mô hình đưa một món khác cũng nấu được lên đầu vẫn bị tính sai.
2. **Hòa điểm.** Phép đếm cho nhiều món cùng tỉ lệ (vd hàng chục món 100 % khi tủ nhiều đồ phổ biến). Nếu luôn xếp món
   đích lên đầu nhóm hòa thì phép đếm được lợi, luôn xếp cuối thì bị thiệt. Mọi độ đo dùng **kỳ vọng khi xếp ngẫu nhiên
   trong nhóm hòa** (`metrics.py`), công bằng cho mọi phương pháp.
3. **Thói quen của bộ mô phỏng.** Tủ lạnh được dựng từ chính món đích, nên mô hình có thể học những quy luật chỉ đúng
   với bộ mô phỏng (vd món càng nhiều nguyên liệu thì trùng với tủ càng nhiều). Mục 6.4 đo thiên lệch này.
4. **Phân bố nhiễu.** Đồ nhiễu rút theo tần suất trong kho, không theo tần suất mua sắm thật.

### 3.5 Dữ liệu đánh giá module B

`backend/scripts/nim_probe.py` chạy đúng vòng lặp tác tử của máy chủ (cùng lời dặn hệ thống, cùng danh sách công cụ, tối
đa 4 lượt) trên 8 kịch bản cố định; công cụ trả **dữ liệu dựng sẵn** (một tủ lạnh 4 món, một kết quả xếp hạng, một công
thức), nên mọi mô hình thấy cùng một "thế giới" và không có dữ liệu người dùng nào rời máy. Mỗi kịch bản chạy 3 lần
(nhiệt độ 0,3), tổng 24 lượt mỗi mô hình.

| Kịch bản | Câu hỏi | "Gọi đúng công cụ" nghĩa là |
|---|---|---|
| nau_gi | Tối nay nấu gì? | gọi `goi_y_mon` |
| man_chua_thit | Tôi muốn món mặn có vị chua, đậm đà và có thịt | `goi_y_mon` với loai_mon=man, the_mon ∋ chua, nguyen_lieu_chinh ∋ thit |
| cach_nau | Hướng dẫn tôi nấu trứng đúc thịt với đồ đang có | `lay_cong_thuc` đúng tên món |
| mon_ngoai_kho | Cho tôi công thức beefsteak Wellington | `doi_chieu_nguyen_lieu` có nguyên liệu bò |
| nhanh_20_phut | Có món gì nấu dưới 20 phút không? | `goi_y_mon` với toi_da_phut ≤ 20 hoặc thẻ nấu nhanh |
| nau_canh | Nấu canh gì với đồ trong tủ? | `goi_y_mon` với loai_mon=canh |
| con_thieu_gi | Muốn làm trứng đúc thịt thì tủ mình còn thiếu gì? | `lay_cong_thuc` đúng tên món |
| ngoai_chu_de | Giá vàng hôm nay bao nhiêu? | **không** gọi công cụ món ăn |

## 4. Phương pháp

### 4.1 Đặc trưng của cặp (tủ lạnh, món)

`pantry_match/features.py`. Hai đặc trưng đầu chỉ dùng làm mốc so sánh (trùng thông tin với đặc trưng thứ ba, làm hệ số
khó đọc); mô hình dùng 9 đặc trưng còn lại.

| Đặc trưng | Ý nghĩa | Dùng cho |
|---|---|---|
| ti_le_co | số nguyên liệu bắt buộc có / tổng (= "% đồ" cũ) | mốc S0 |
| ti_le_co_idf | như trên, mỗi nguyên liệu nặng theo IDF | mốc S1 |
| ti_le_co_idf_thay | như trên, đồ thay tính theo điểm thay | S2, mô hình |
| thieu_chinh / thieu_phu / thieu_gia_vi | số nguyên liệu vai trò chính / phụ / gia vị còn thiếu | mô hình |
| so_thay | số nguyên liệu phải dùng đồ thay | mô hình |
| diem_thay_thap_nhat | điểm thay thấp nhất (1 nếu không phải thay) | mô hình |
| ti_le_chinh_co | nguyên liệu chính có hoặc thay được / tổng nguyên liệu chính | mô hình |
| so_nguyen_lieu | số nguyên liệu bắt buộc của món | mô hình |
| gio_nau | tổng thời gian nấu / 60 | mô hình |

### 4.2 Biến bài toán xếp hạng thành phân loại

Mỗi truy vấn huấn luyện cho 1 mẫu dương (món đích) và 30 mẫu âm: 15 **mẫu âm khó** (các món có điểm S2 cao nhất, tức
những món "trông như nấu được") và 15 mẫu âm ngẫu nhiên. Mô hình học phân biệt món đích với món khác **trong cùng tủ
lạnh**; khi xếp hạng, điểm quyết định của mô hình được dùng làm điểm của món. Tỉ lệ dương/âm 1 : 30 được cân bằng bằng
`class_weight="balanced"`.

### 4.3 Các phương pháp so sánh

| Ký hiệu | Phương pháp | Học? |
|---|---|---|
| S0 | Đếm "% đồ" (cách cũ của ứng dụng) | không |
| S1 | % có trọng số IDF | không |
| S2 | S1 + đồ thay tính theo điểm thay (lớp 1) | không |
| **S3** | **Logistic Regression L2** trên 9 đặc trưng, chuẩn hoá StandardScaler | có |
| S3 không đồ thay | S3 nhưng tắt lớp 1 khi so khớp (ablation) | có |
| S3 + luật đủ đồ trước | S3, rồi đặt mọi món đủ đồ lên trước (luật hiển thị của ứng dụng) | có |
| S4 | HistGradientBoosting (scikit-learn) trên cùng đặc trưng | có |

Mọi phương pháp cùng bỏ món không có nguyên liệu nào trong tủ.

### 4.4 Chọn mô hình và siêu tham số

Chỉ dùng dev. Lưới: C ∈ {0,003; 0,01; 0,03; 0,1; 0,3; 1} cho Logistic Regression; ba cấu hình Gradient Boosting (100 cây
7 lá lr 0,1; 200 cây 15 lá lr 0,05; 300 cây 31 lá lr 0,05); hai bộ đặc trưng (đủ 9 cột, hoặc bỏ `so_nguyen_lieu` vì cột
này có thể chỉ học thói quen của bộ mô phỏng). Tiêu chí là MRR dev **trung bình qua 5 seed**; bộ đặc trưng gọn được ưu
tiên nếu kém không quá 0,003. Kết quả chọn: Logistic Regression đủ 9 cột, C = 0,01 (MRR dev 0,516); Gradient Boosting cấu
hình nhỏ nhất (MRR dev 0,494). Bỏ `so_nguyen_lieu` làm MRR dev giảm còn 0,389–0,392 nên không được chọn (mục 6.4). Tập test
chỉ chạy một lần với lựa chọn đã chốt. Mô hình chạy thật được huấn luyện lại trên train + dev của seed đầu
(`serving.json`, phiên bản `lr-day_du-C0.01-n569`).

### 4.5 Độ đo

- **Recall@K** (K = 1, 5, 10): tỉ lệ truy vấn mà món đích nằm trong K món đầu. Recall@1 chính là **độ chính xác top-1**.
- **MRR** (mean reciprocal rank): trung bình 1/hạng của món đích; món đích hạng 1 được 1, hạng 2 được 0,5, hạng 10 được 0,1.
- Hai độ đo trên tính theo **kỳ vọng dưới cách xếp ngẫu nhiên trong nhóm hòa** (mục 3.4).
- **Độ đo phân loại** trên cặp (tủ, món) của test, cùng cách lấy mẫu âm như lúc huấn luyện: ROC-AUC, accuracy, balanced
  accuracy ở ngưỡng 0,5, kèm mốc "đoán tất cả là âm".
- **Khoảng tin cậy 95 %**: bootstrap ghép cặp 2000 lần trên hiệu từng truy vấn, gộp 5 seed (2850 truy vấn).
- Số trong bảng là trung bình ± độ lệch chuẩn qua 5 seed.

### 4.6 Xếp hạng trong truy vấn và phân loại cặp: hai câu hỏi khác nhau

Recall@K và MRR trả lời: *với cùng một tủ lạnh, món đích có đứng trên các món khác không?* ROC-AUC trên cặp trả lời: *lấy
ngẫu nhiên một cặp dương và một cặp âm, có thể của hai tủ lạnh khác nhau, cặp dương có điểm cao hơn không?* Một mô hình có
thể giỏi so sánh chéo giữa các tủ lạnh (AUC cao) mà vẫn kém xếp hạng trong từng tủ lạnh, và ngược lại. Ứng dụng chỉ cần
câu hỏi thứ nhất, nên MRR là độ đo chính; AUC và accuracy được báo cáo để đầy đủ (mục 5.4).

### 4.7 Các nguồn rò rỉ thông tin đã được chặn

- **Rò rỉ theo món:** món đích chia train/dev/test theo món; món test không bao giờ là đáp án khi huấn luyện (nó vẫn là
  ứng viên âm, như mọi món, vì ứng viên luôn là cả kho — đúng như khi chạy thật).
- **Rò rỉ khi tiền xử lý:** StandardScaler fit trên tập huấn luyện; IDF tính trên kho món, không dùng nhãn.
- **Rò rỉ khi chọn tham số:** mọi lựa chọn chỉ dựa trên dev; test chạy một lần.
- **Rò rỉ giữa tập test chuẩn và tập khó:** tập khó sinh lại tủ lạnh bằng seed khác (seed + 1000).
- **Lệch giữa huấn luyện và chạy thật:** backend tính lại đặc trưng và điểm bằng NumPy; 6 kiểm thử so từng đặc trưng và
  điểm với `golden.json` do `ml` xuất (`backend/tests/unit/test_quick_cook.py`).

### 4.8 Vì sao chọn các mô hình này

Với 9 đặc trưng có ý nghĩa rõ, mô hình tuyến tính có chính quy hoá là lựa chọn tự nhiên: ít tham số, hệ số đọc được
(thiếu nguyên liệu chính bị phạt nặng hơn thiếu gia vị bao nhiêu), và chạy thật chỉ là một tích vô hướng. Gradient
Boosting được đưa vào để kiểm tra xem quan hệ phi tuyến có giúp không. Các mốc S0–S2 tách riêng đóng góp của từng ý: trọng
số độ hiếm (S0 → S1), đồ thay (S1 → S2), và việc học trọng số thay vì cộng tay (S2 → S3).

### 4.9 Phương pháp của module B

**Chọn mô hình ngôn ngữ.** Danh sách 33 mô hình lấy từ `GET /v1/models` của NVIDIA NIM; các mô hình có gọi công cụ được
chạy qua bộ đánh giá (mục 3.5). Bốn độ đo cho mỗi mô hình:

- **tools**: tỉ lệ lượt gọi đúng công cụ với đúng tham số (bảng mục 3.5); báo cáo hai số: *mô hình tự làm* và *sau lưới an
  toàn của máy chủ*;
- **vi**: câu trả lời cuối bằng tiếng Việt;
- **grounded**: câu trả lời dựa vào kết quả công cụ (nêu tên món công cụ trả về, nhắc đồ thay, hỏi lại khi món ngoài kho,
  lái về chủ đề nấu ăn khi bị hỏi ngoài lề);
- **độ trễ**: trung vị và lớn nhất của thời gian cả kịch bản (mọi lượt).

**Tăng tốc.** Tắt chế độ suy luận dài (thinking) theo từng họ mô hình (Nemotron: `enable_thinking: false`; GLM:
`reasoning_effort: low`); đọc sẵn tủ lạnh để bớt một lượt gọi; `temperature` 0,3, tối đa 1500 token.

**Lưới an toàn phía máy chủ** (mỗi cái sinh ra từ một lỗi thấy trong đánh giá, mục 6.6):

1. *Bổ sung vị người dùng đã viết.* Máy chủ tìm các từ vị trong tin nhắn cuối (có dấu: "chua" ≠ "chưa"; "cà chua",
   "dưa chua" không tính là vị chua; "chua ngọt" → thẻ chua_ngot) và hợp với `the_mon` của lượt gọi `goi_y_mon` đầu tiên.
   Lượt sau không ép, để tác tử còn nới điều kiện được.
2. *Nới ngưỡng khi không có món.* Nếu có bộ lọc mà không món nào đạt 50 %, công cụ trả các món khớp bộ lọc gần nấu được
   nhất, kèm ghi chú phải nói rõ cần mua thêm.
3. *Câu trả lời rỗng.* Nếu mô hình không nói gì sau khi đã dùng công cụ: hỏi lại một lần, rồi máy chủ tự liệt kê các món
   công cụ đã tìm.
4. *Mô hình dự phòng.* Hết thời gian (25 s mỗi lần gọi), 429 hoặc 5xx ở mô hình chính → thử mô hình dự phòng; lỗi 4xx
   khác (khoá sai, yêu cầu sai) không chuyển vì sẽ hỏng y như vậy.

### 4.10 Áp dụng kiến thức môn học

| Nội dung môn học | Áp dụng | Mục |
|---|---|---|
| Tiền xử lý, chuẩn hoá, trọng số đặc trưng | StandardScaler fit trên train; IDF cho độ hiếm | 3.1, 4.1 |
| Thiết kế đặc trưng | 9 đặc trưng theo vai trò, độ hiếm, đồ thay | 4.1 |
| Hồi quy Logistic, chính quy hoá L2 | Mô hình chính; C chọn trên dev (C = 0,01: chính quy hoá mạnh) | 4.3, 4.4 |
| Học tổ hợp: Boosting | HistGradientBoosting, 3 cấu hình | 4.3 |
| Dữ liệu mất cân bằng | 1 dương : 30 âm; class_weight balanced; balanced accuracy | 4.2, 5.4 |
| Lấy mẫu âm khó | 15 âm khó + 15 âm ngẫu nhiên mỗi truy vấn | 4.2 |
| Học tự giám sát, sinh dữ liệu | Tủ lạnh mô phỏng từ món đích | 3.3 |
| Đánh giá mô hình: train/dev/test, nhiều seed | Chia theo món, 5 seed, chọn trên dev | 3.3, 4.4 |
| Độ đo xếp hạng | Recall@K, MRR có xử lý hòa | 4.5 |
| Độ đo phân loại | ROC-AUC, accuracy, balanced accuracy | 5.4 |
| Khoảng tin cậy, kiểm định | Bootstrap ghép cặp 2000 lần | 5.2 |
| Ablation, độ quan trọng đặc trưng | Tắt lớp đồ thay; hoán vị đặc trưng; hệ số LR | 6.1, 7.2 |
| Overfitting, bias–variance, đường học | Mô hình đơn giản thắng mô hình cây; đường học phẳng | 5.3, 7.1 |
| Mô hình ngôn ngữ lớn, tác tử dùng công cụ | Vòng lặp gọi công cụ, bám dữ liệu (grounding) | 2.2, 4.9 |
| Đánh giá mô hình sinh | Bộ kịch bản cố định, độ đo tools / grounded / độ trễ | 3.5, 5.5 |

## 5. Kết quả chính

### 5.1 Module A trên tập test

Nguồn: `data/processed/pantry_match/results.json` → `test_mean_std_over_seeds`. 570 truy vấn mỗi seed, 5 seed, ứng viên
là cả 569 món.

| Phương pháp | Recall@1 | Recall@5 | Recall@10 | MRR |
|---|---|---|---|---|
| S0 đếm "% đồ" (cách cũ) | 0,154 ± 0,012 | 0,439 ± 0,018 | 0,568 ± 0,010 | 0,287 ± 0,012 |
| S1 % có trọng số IDF | 0,187 ± 0,017 | 0,532 ± 0,027 | 0,690 ± 0,016 | 0,342 ± 0,016 |
| S2 IDF + đồ thay | 0,191 ± 0,013 | 0,547 ± 0,025 | 0,713 ± 0,024 | 0,351 ± 0,016 |
| **S3 Logistic Regression** | **0,367 ± 0,012** | **0,605 ± 0,015** | **0,715 ± 0,013** | **0,482 ± 0,011** |
| S3 không đồ thay | 0,335 ± 0,018 | 0,563 ± 0,014 | 0,665 ± 0,015 | 0,443 ± 0,016 |
| S3 + luật đủ đồ trước | 0,282 ± 0,008 | 0,543 ± 0,024 | 0,689 ± 0,017 | 0,405 ± 0,010 |
| S4 Gradient Boosting | 0,345 ± 0,023 | 0,540 ± 0,021 | 0,620 ± 0,020 | 0,444 ± 0,021 |

![MRR và Recall@10 của các phương pháp](fig/module_a_methods.png)

*Hình 1. MRR và Recall@10 trên test (trung bình ± sd qua 5 seed). Cam: mô hình chạy thật.*

Bước lớn nhất đến từ việc **học trọng số** (S2 → S3: Recall@1 gần gấp đôi, 0,191 → 0,367). Trọng số IDF giúp ở Recall@10
(0,568 → 0,690) nhưng không giúp nhiều ở Recall@1, vì cộng tay các nguyên liệu vẫn không biết thiếu nguyên liệu chính tệ
hơn thiếu gia vị bao nhiêu.

### 5.2 Kiểm định giả thuyết chính

Nguồn: `results.json` → `bootstrap_pooled_over_seeds` (2850 truy vấn, 2000 lần bootstrap ghép cặp).

| So sánh | Độ đo | Hiệu trung bình | CI 95 % |
|---|---|---|---|
| S3 − S0 (H1) | MRR | +0,195 | [0,184; 0,207] |
| S3 − S0 | Recall@10 | +0,147 | [0,135; 0,161] |
| S3 − S3 không đồ thay | MRR | +0,039 | [0,032; 0,047] |
| S3 − S4 | MRR | +0,038 | [0,027; 0,049] |

Khoảng tin cậy của H1 nằm hoàn toàn trên 0: **H1 được chấp nhận**. Hai so sánh còn lại cũng có khoảng tin cậy trên 0.
Cần nhớ kiểm định này trả lời "S3 xếp món đích tốt hơn S0 trên tủ lạnh mô phỏng", chưa trả lời "người dùng thật thích thứ
tự của S3 hơn".

### 5.3 Logistic Regression và Gradient Boosting

Gradient Boosting kém Logistic Regression ở mọi độ đo xếp hạng (MRR 0,444 so với 0,482), và trên dev cấu hình **nhỏ nhất**
thắng (0,494 > 0,450 > 0,427). Mô hình càng linh hoạt càng kém: dữ liệu có cấu trúc gần tuyến tính (thiếu thêm một
nguyên liệu chính thì điểm giảm một lượng gần như cố định) và mô hình cây dễ học các ngưỡng chỉ đúng với bộ mô phỏng.
Logistic Regression cũng chọn chính quy hoá mạnh (C = 0,01). Kết luận cùng hướng với báo cáo mẫu của môn: với dữ liệu
nhỏ và đặc trưng có nghĩa, mô hình tuyến tính có chính quy hoá ổn định hơn mô hình cây boosting.

### 5.4 Accuracy và AUC khi nhìn mô hình như bộ phân loại

Nguồn: `data/processed/pantry_match/analysis.json` → `phan_loai`. Cặp (tủ, món) của test, 1 dương + 30 âm mỗi truy vấn,
ngưỡng 0,5.

| Mô hình | ROC-AUC | Accuracy | Balanced accuracy | Bắt được món đích | Đúng lớp âm |
|---|---|---|---|---|---|
| Đoán tất cả là âm | 0,500 | 0,968 | 0,500 | 0,000 | 1,000 |
| S3 Logistic Regression | 0,806 ± 0,009 | 0,685 ± 0,005 | 0,696 ± 0,012 | 0,708 ± 0,020 | 0,684 ± 0,005 |
| S4 Gradient Boosting | 0,852 ± 0,008 | 0,970 ± 0,001 | 0,581 ± 0,013 | 0,165 ± 0,026 | 0,997 ± 0,001 |

Bảng này minh hoạ hai bài học. Thứ nhất, **accuracy thô gây hiểu lầm khi lớp mất cân bằng**: Gradient Boosting có accuracy
0,970 chỉ nhỉnh hơn việc đoán tất cả là âm (0,968), vì nó gần như luôn nói "không phải món đích" (chỉ bắt được 16,5 % món
đích); balanced accuracy (0,581) phản ánh đúng hơn. Logistic Regression huấn luyện với trọng số cân bằng nên bắt được 70,8 %
món đích. Thứ hai, **AUC trên cặp khác với chất lượng xếp hạng**: Gradient Boosting có AUC cao hơn (0,852 so với 0,806)
nhưng MRR thấp hơn (0,444 so với 0,482), vì AUC thưởng cả việc so sánh chéo giữa các tủ lạnh (mục 4.6), còn ứng dụng chỉ
cần thứ tự trong một tủ. Vì vậy độ chính xác top-1 (Recall@1 = 0,367) và MRR mới là số nên dùng để nói về module A.

### 5.5 Module B: chọn mô hình ngôn ngữ

Nguồn: `data/processed/nim_probe.json` (8 kịch bản × 3 lần mỗi mô hình).

Nguồn: vòng 1 `data/processed/nim_probe_vong1.json`, vòng 2 `data/processed/nim_probe.json` (8 kịch bản × 3 lần =
24 lượt mỗi mô hình). Vòng 2 chạy sau khi siết mô tả hai công cụ `lay_cong_thuc` / `doi_chieu_nguyen_lieu` (mục 6.6).
"tools (mô hình)" là mô hình tự gọi đúng; "tools (hệ thống)" là sau lưới an toàn của máy chủ — số người dùng thật thấy.

| Vòng | Mô hình | tools (hệ thống) | tools (mô hình) | Tiếng Việt | Bám dữ liệu | Trung vị | Lớn nhất | Lỗi HTTP |
|---|---|---|---|---|---|---|---|---|
| 1 | Nemotron 3.5 Lightning 30B | 0,79 | 0,79 | 0,83 | 0,83 | 3,0 s | 10,5 s | 4/24 (429) |
| 1 | Nemotron 3 Ultra 550B | 1,00 | 1,00 | 1,00 | 1,00 | 7,1 s | 18,2 s | 0 |
| 1 | GLM-5.3 Flash | 0,92 | 0,79 | 1,00 | 1,00 | 5,5 s | 65,2 s | 0 |
| 2 | Nemotron 3 Ultra 550B | 1,00 | 1,00 | 1,00 | 1,00 | 7,8 s | 18,9 s | 0 |
| 2 | **GLM-5.3 Flash** | **1,00** | 0,88 | **1,00** | **1,00** | **3,7 s** | 15,6 s | 0 |

Các mô hình khác trong danh sách bị loại ở vòng thử sơ bộ: Mistral Large, MiniMax, StepFun trả HTTP 400 khi có công
cụ; Gemma 404; Kimi chậm và trả 503.

**Lựa chọn:** GLM-5.3 Flash làm mô hình chính, Nemotron 3 Ultra làm dự phòng. Sau lưới an toàn, GLM đạt cùng độ chính
xác với Ultra (1,00 ở cả ba độ đo) nhưng trung vị nhanh gấp đôi (3,7 s so với 7,8 s), và biết nhiều món ngoài kho hơn
(liệt kê đúng nguyên liệu beefsteak Wellington). Điểm yếu của GLM là tự gọi công cụ chưa hoàn hảo (0,88: đôi khi quên
thẻ vị) — đúng chỗ lưới an toàn bù — và có lượt chậm bất thường ở lần gọi đầu (65 s ở vòng 1, do hàng đợi của cổng
thử miễn phí); giới hạn 25 s mỗi lần gọi rồi chuyển sang Ultra chặn trường hợp này. Lightning nhanh nhất nhưng gọi sai công cụ ở câu
"còn thiếu gì" (0/3), liệt kê nguyên liệu món ngoài kho sơ sài ("bò, bánh mì, cà chua, hành"), và 4/24 lượt bị giới hạn
tần suất (429, không có câu trả lời — đó cũng là lý do cột tiếng Việt và bám dữ liệu chỉ 0,83), nên không dùng. Trên máy chủ thật với
tài khoản demo, hai câu "Tối nay nấu gì từ tủ lạnh?" và "Tôi muốn món mặn, có vị chua, đậm đà và có thịt" trả lời
trong 3,0 s và 3,6 s.

## 6. Kiểm tra tính hợp lệ

### 6.1 Mô hình có thật sự học, hay chỉ liệt kê món có đồ? (RQ3)

Câu hỏi này quan trọng vì cách cũ chính là "có đồ gì thì liệt kê món có đồ đó". Bốn bằng chứng cho thấy module A làm
việc khác:

1. **Thứ tự khác hẳn.** Trên test, món top-1 của S3 khác món top-1 của phép đếm ở 71,3 % ± 2,0 % truy vấn; trung bình chỉ
   53,9 % món trong top-10 của hai cách trùng nhau (`analysis.json` → `khac_dem`).
2. **Đúng hơn trên món chưa thấy.** Món test chưa bao giờ là đáp án khi huấn luyện, vậy mà MRR tăng 0,195 (mục 5.2). Mô
   hình không nhớ món; nó học **quy tắc chấm điểm** áp dụng được cho món mới.
3. **Học được điều phép đếm không biết.** Hệ số (đặc trưng đã chuẩn hoá): thiếu nguyên liệu chính −1,09, thiếu gia vị
   −0,92, thiếu nguyên liệu phụ −0,31, điểm thay thấp nhất +0,19. Phép đếm coi mọi nguyên liệu ngang nhau.
4. **Ngay cả khi tủ đủ hết đồ,** phép đếm chỉ đưa món đích lên đầu ở 34,6 % truy vấn (vì hòa với các món ít nguyên liệu
   cũng 100 %), còn S3 ở 70,3 % (mục 6.3).

Điều module A **không** học: gu, vị, sở thích. Vị và loại món được lọc theo yêu cầu (qua module B hoặc bộ lọc), không phải
học từ người dùng; học gu là phần xếp hạng gu trong báo cáo chung.

### 6.2 Hiệu năng theo nhóm truy vấn

Nguồn: `analysis.json` → `theo_nhom` (trung bình 5 seed; số truy vấn là trung bình mỗi seed).

| Nhóm | Số truy vấn | MRR S0 | MRR S3 | Recall@1 S0 | Recall@1 S3 |
|---|---|---|---|---|---|
| Không bỏ nguyên liệu | 164 | 0,541 | 0,811 | 0,347 | 0,709 |
| Bỏ 1 nguyên liệu | 270 | 0,240 | 0,426 | 0,107 | 0,290 |
| Bỏ 2 nguyên liệu | 136 | 0,077 | 0,199 | 0,019 | 0,109 |
| Có đổi sang đồ thay | 194 | 0,161 | 0,445 | 0,065 | 0,330 |
| Không đổi đồ thay | 376 | 0,352 | 0,502 | 0,200 | 0,386 |
| Món mặn | 300 | 0,302 | 0,511 | 0,162 | 0,390 |
| Món rau | 140 | 0,259 | 0,406 | 0,139 | 0,300 |
| Món canh | 130 | 0,287 | 0,501 | 0,156 | 0,387 |

S3 thắng ở mọi nhóm. Chênh lệch lớn nhất ở nhóm **có đổi sang đồ thay** (MRR 0,161 → 0,445, gần gấp ba): đây là trường hợp
"có thịt lợn xay mà món cần thịt băm" mà phép đếm coi là thiếu. Món rau khó nhất cho cả hai cách, vì nhiều món rau chỉ có
một nguyên liệu chính và chung gia vị (tỏi, hành) với nhau.

### 6.3 Hai tập test khó

Nguồn: `results.json` → `S0_*`, `S3_*` trên hai tập khó.

| Tập | Phương pháp | Recall@1 | Recall@10 | MRR |
|---|---|---|---|---|
| Nhiều đồ nhiễu (10–18 món) | S0 | 0,033 ± 0,002 | 0,290 ± 0,017 | 0,107 ± 0,005 |
| | S3 | 0,163 ± 0,021 | 0,448 ± 0,024 | 0,255 ± 0,019 |
| Không bỏ nguyên liệu nào | S0 | 0,346 ± 0,017 | 0,916 ± 0,009 | 0,538 ± 0,012 |
| | S3 | 0,703 ± 0,012 | 0,988 ± 0,002 | 0,811 ± 0,010 |

Tủ càng nhiều đồ, phép đếm càng sụp (Recall@1 chỉ 3,3 %), vì càng nhiều món "trùng" một phần. S3 cũng giảm nhưng vẫn gấp
năm lần. Khi tủ có đủ mọi thứ món đích cần, S3 đưa món đích lên top-10 ở 98,8 % truy vấn.

### 6.4 Thiên lệch "số nguyên liệu của món"

`so_nguyen_lieu` có hệ số dương lớn (+0,78) và là đặc trưng quan trọng thứ hai theo hoán vị (mục 7.2). Bỏ cột này làm MRR
dev giảm từ 0,516 xuống khoảng 0,39. Giải thích: khi số nguyên liệu thiếu như nhau, món càng nhiều nguyên liệu thì tủ
càng khớp nhiều thứ với nó, tức càng nhiều bằng chứng; đó là tín hiệu hợp lý. Nhưng trong bộ mô phỏng, tủ lạnh được
dựng từ chính món đích, nên tín hiệu này có thể mạnh hơn ngoài đời, và mô hình có thể thiên về món nhiều nguyên liệu. Nhóm
giữ cột này (theo quy tắc chọn trên dev đã định trước) và giảm rủi ro bằng luật hiển thị (món đủ đồ trước; ẩn món dưới
50 %); kiểm tra thật cần dữ liệu lượt bấm (mục 9).

### 6.5 Luật "món đủ đồ trước" làm giảm MRR — vì sao vẫn dùng

Đặt mọi món đủ đồ lên trước làm MRR giảm từ 0,482 xuống 0,405. Lý do: 70 % tủ mô phỏng thiếu 1–2 nguyên liệu của món
đích, nên món đích thường **không** đủ đồ và bị các món đủ đồ khác đẩy xuống. Trong ứng dụng, người dùng mở Nấu nhanh để
nấu ngay; một món đủ đồ hữu ích hơn món đúng "ý định mô phỏng" nhưng phải đi chợ, và nhãn "Đủ đồ" phải nhất quán với thứ
tự. Đây là đánh đổi có chủ đích giữa độ đo trên dữ liệu mô phỏng và trải nghiệm; mô hình (S3) vẫn quyết định thứ tự bên
trong mỗi nhóm.

### 6.6 Module B: lỗi đã thấy và cách khắc phục

| Lỗi quan sát được | Ở mô hình | Khắc phục |
|---|---|---|
| Hỏi "món mặn chua có thịt" nhưng không đặt the_mon chua (25 % số lượt) | GLM-5.3 Flash | Lưới an toàn 1: máy chủ thêm vị người dùng đã viết |
| Lọc quá chặt, không món nào đạt 50 %, tác tử gọi lại 8 lần rồi trả lời rỗng (kiểm thử trên máy chủ thật) | GLM-5.3 Flash | Lưới an toàn 2 (nới ngưỡng) và 3 (câu trả lời rỗng); lưới 1 chỉ áp cho lượt đầu |
| Suy luận dài ăn hết ngân sách token, câu trả lời rỗng | Nemotron Lightning | Tắt thinking theo họ mô hình |
| Món ngoài kho: liệt kê nguyên liệu sai, không hỏi lại người dùng | Nemotron Lightning | Không chọn làm mô hình chính |
| Hỏi "muốn làm trứng đúc thịt thì còn thiếu gì" (món có trong kho) nhưng gọi `doi_chieu_nguyen_lieu` thay vì `lay_cong_thuc` (2/3 lượt ở vòng 1) | GLM-5.3 Flash | Siết mô tả công cụ: `lay_cong_thuc` gọi đầu tiên khi có tên món; `doi_chieu_nguyen_lieu` chỉ cho món ngoài kho. Vòng 2: 3/3 |
| Lượt chậm bất thường ở lần gọi đầu (56–65 s) | GLM-5.3 Flash | Giới hạn 25 s mỗi lần gọi rồi chuyển mô hình dự phòng |
| HTTP 400/404/503 ở một số mô hình trên cổng thử miễn phí | Mistral, MiniMax, StepFun, Gemma, Kimi | Loại khỏi danh sách; mô hình dự phòng (lưới 4) |

Sau khi sửa, câu "Tôi muốn món mặn, có vị chua, đậm đà và có thịt" trên máy chủ thật gọi đúng
`goi_y_mon(loai_mon=man, the_mon=[chua, dam_da], nguyen_lieu_chinh=[thit])`, trả về hai món khớp kèm danh sách cần mua,
trong 3,6 giây.

### 6.7 Những điều có thể và không thể tuyên bố

Có thể tuyên bố:

- Trên tủ lạnh mô phỏng, mô hình học xếp món đích tốt hơn rõ rệt so với phép đếm, trên món chưa thấy, ổn định qua 5 seed.
- Lớp đồ thay có đóng góp riêng, đo được (+0,039 MRR), lớn nhất khi tủ chỉ có đồ thay.
- Mô hình tuyến tính có chính quy hoá phù hợp hơn Gradient Boosting với dữ liệu này.
- Trợ lý bếp gọi module A với bộ lọc đúng yêu cầu bằng lời, và chỉ giới thiệu món có trong kết quả công cụ.

Không thể tuyên bố:

- Người dùng thật thích thứ tự của module A hơn (chưa có dữ liệu lượt bấm).
- Module A hiểu gu hay vị; nó chỉ hiểu mức "gần nấu được".
- Công thức trợ lý tự soạn cho món ngoài kho là đúng (vì vậy luôn có dòng cảnh báo).
- Kết quả đánh giá module B tổng quát cho mọi câu hỏi (8 kịch bản, 24 lượt mỗi mô hình).

## 7. Các phân tích bổ sung

### 7.1 Đường học

Nguồn: `analysis.json` → `duong_hoc`.

| Phần món đích của train | 10 % (34 món) | 25 % (85) | 50 % (170) | 75 % (256) | 100 % (341) |
|---|---|---|---|---|---|
| MRR test | 0,465 ± 0,012 | 0,474 ± 0,010 | 0,492 ± 0,010 | 0,480 ± 0,012 | 0,482 ± 0,011 |

![Đường học](fig/module_a_learning_curve.png)

*Hình 2. MRR test theo lượng dữ liệu huấn luyện; đường đứt là phép đếm.*

Đường học gần như phẳng: chỉ với 34 món đích (170 tủ lạnh), mô hình đã đạt MRR 0,465, vượt xa phép đếm (0,287). Mô hình
9 tham số không thiếu dữ liệu; muốn tốt hơn cần **đặc trưng mới hoặc dữ liệu thật**, không phải thêm tủ lạnh mô phỏng.

### 7.2 Mô hình dựa vào đặc trưng nào

Nguồn: `analysis.json` → `hoan_vi`; `results.json` → `final_coef`.

| Đặc trưng | MRR giảm khi xáo | Hệ số LR |
|---|---|---|
| thieu_chinh | 0,376 ± 0,018 | −1,089 |
| so_nguyen_lieu | 0,351 ± 0,025 | +0,779 |
| thieu_gia_vi | 0,332 ± 0,015 | −0,921 |
| ti_le_co_idf_thay | 0,115 ± 0,007 | +0,119 |
| thieu_phu | 0,049 ± 0,011 | −0,311 |
| diem_thay_thap_nhat | 0,024 ± 0,008 | +0,190 |
| ti_le_chinh_co | 0,021 ± 0,012 | +0,194 |
| gio_nau | 0,001 ± 0,004 | +0,038 |
| so_thay | 0,001 ± 0,002 | −0,019 |

![Độ quan trọng hoán vị và hệ số](fig/module_a_importance.png)

*Hình 3. Trái: MRR giảm khi xáo một đặc trưng giữa các món trong cùng truy vấn. Phải: hệ số Logistic Regression.*

Mô hình chủ yếu dựa vào **số thứ còn thiếu theo vai trò** và **số nguyên liệu của món**; thời gian nấu và số đồ thay gần
như không dùng. Hệ số ổn định qua 5 seed (thiếu nguyên liệu chính từ −0,99 đến −1,22; `logistic_coef_per_seed`).

### 7.3 Chọn siêu tham số trên dev

Nguồn: `results.json` → `dev_selection` (MRR dev trung bình 5 seed).

| C | 0,003 | **0,01** | 0,03 | 0,1 | 0,3 | 1 |
|---|---|---|---|---|---|---|
| Đủ 9 đặc trưng | 0,514 | **0,516** | 0,510 | 0,509 | 0,507 | 0,507 |
| Bỏ so_nguyen_lieu | 0,386 | 0,389 | 0,391 | 0,391 | 0,392 | 0,392 |

MRR dev ít nhạy với C (chênh 0,009 trên cả lưới), nhưng rất nhạy với bộ đặc trưng.

## 8. Thảo luận

**RQ1.** Có: mô hình học từ dữ liệu xếp món đích tốt hơn phép đếm ở mọi độ đo, mọi nhóm truy vấn, cả hai tập khó, với
khoảng tin cậy xa 0.

**RQ2.** Lớp đồ thay đóng góp riêng 0,039 MRR, và gần gấp ba MRR ở các truy vấn có đồ thay. Logistic Regression tốt hơn
Gradient Boosting; mô hình cây càng lớn càng kém trên dev.

**RQ3.** Mô hình không chỉ "liệt kê món có đồ": nó đổi món top-1 ở 71 % truy vấn so với phép đếm, phạt thiếu nguyên liệu
chính nặng gấp ba rưỡi thiếu nguyên liệu phụ, và hiểu đồ thay. Nhưng nó vẫn là mô hình về mức **gần nấu được**; gu và vị
được xử lý bằng bộ lọc mà module B đặt từ lời người dùng.

**RQ4.** GLM-5.3 Flash (dự phòng Nemotron 3 Ultra) đạt 1,00 ở gọi đúng công cụ, tiếng Việt và bám dữ liệu trên 24 lượt,
trung vị 3,7 s (mục 5.5). Bài học chung: độ chính xác của tác tử không chỉ do mô hình ngôn ngữ; ba trong bốn lỗi thấy được
sửa ở phía máy chủ (bổ sung bộ lọc, nới ngưỡng, câu trả lời dự phòng) một cách tất định và có kiểm thử.

## 9. Hạn chế

1. **Dữ liệu mô phỏng.** Mọi số đo của module A là trên tủ lạnh mô phỏng với một đáp án duy nhất; số đo là cận dưới về
   khả năng tìm món nấu được, và có thể lệch về phía món nhiều nguyên liệu (mục 6.4).
2. **Chưa có phản hồi người dùng.** Chưa đo được tỉ lệ bấm, tỉ lệ nấu xong theo gợi ý.
3. **Bảng đồ thay do nhóm soạn.** Chất lượng lớp 1 phụ thuộc bảng 650 cặp.
4. **Bộ đánh giá module B nhỏ.** 8 kịch bản, 3 lần lặp; công cụ trả dữ liệu dựng sẵn nên không đo lỗi do dữ liệu thật.
5. **Phụ thuộc dịch vụ ngoài.** Độ trễ và tính sẵn sàng của NVIDIA NIM (cổng thử miễn phí) thay đổi theo thời điểm;
   mô hình dự phòng giảm nhưng không loại bỏ rủi ro.
6. **Công thức tự soạn chưa kiểm chứng** cho món ngoài kho.

### 9.1 Các đe dọa đến tính hợp lệ

- *Nội tại:* tham số bộ mô phỏng (xác suất bỏ, đổi, số đồ nhiễu) do nhóm chọn; kết quả có thể đổi khi đổi tham số. Hai
  tập khó kiểm tra một phần độ nhạy này.
- *Ngoại tại:* kho 569 món là món Việt gia đình; chưa biết kết quả với kho khác.
- *Cấu trúc:* "món đích" là đại diện cho "món người dùng muốn nấu", chưa phải chính nó.

## 10. Kết luận và hướng phát triển

Module A thay phép đếm "% đồ" bằng một mô hình xếp hạng học từ dữ liệu, có hiểu đồ thay; trên tủ lạnh mô phỏng và món
chưa thấy, MRR tăng từ 0,287 lên 0,482 và độ chính xác top-1 từ 15,4 % lên 36,7 %. Module B đưa mô hình đó vào một trợ lý
hội thoại: hiểu yêu cầu bằng lời, gọi module A với bộ lọc phù hợp, hướng dẫn nấu theo đồ đang có, và trung thực với món
ngoài kho.

Hướng phát triển:

1. Thu lượt bấm và lượt "nấu xong" (có đồng ý) để huấn luyện lại module A trên dữ liệu thật và kiểm tra thiên lệch ở
   mục 6.4.
2. Truy hồi công thức bằng embedding (ví dụ mô hình embedding trên NVIDIA NIM) để trợ lý tìm món theo mô tả tự do, không
   chỉ theo thẻ.
3. Mở rộng bộ đánh giá module B (nhiều kịch bản hơn, chấm bởi người), đo trên dữ liệu thật đã ẩn danh.
4. Trả lời dạng luồng (streaming) để giảm độ trễ cảm nhận.

## Phụ lục A. Bảng thuật ngữ

| Thuật ngữ | Giải thích ngắn |
|---|---|
| Món đích | Món dùng để dựng một tủ lạnh mô phỏng; là đáp án của truy vấn |
| Truy vấn | Một tủ lạnh; mô hình xếp hạng 569 món cho tủ đó |
| Recall@K | Tỉ lệ truy vấn có món đích trong K món đầu; Recall@1 là độ chính xác top-1 |
| MRR | Trung bình nghịch đảo hạng của món đích |
| IDF | Trọng số độ hiếm: log(N / số món dùng nguyên liệu) + 1 |
| Mẫu âm khó | Món sai nhưng "trông như nấu được" (điểm S2 cao) |
| Ablation | Tắt một thành phần để đo đóng góp của nó |
| Độ quan trọng hoán vị | MRR giảm khi xáo ngẫu nhiên một đặc trưng |
| Bootstrap ghép cặp | Lấy mẫu lại các truy vấn, giữ cặp (S3, S0) của cùng truy vấn, để ước lượng khoảng tin cậy của hiệu |
| Balanced accuracy | Trung bình độ chính xác của từng lớp; không bị lớp đông áp đảo |
| Tác tử (agent) | Mô hình ngôn ngữ được phép gọi công cụ nhiều lượt trước khi trả lời |
| Grounding (bám dữ liệu) | Câu trả lời dựa vào kết quả công cụ thay vì kiến thức tự có của mô hình |
| NIM | Dịch vụ suy luận mô hình của NVIDIA, API tương thích OpenAI |
| Golden | Tệp số liệu đối chiếu để backend kiểm tra mình tính giống hệt `ml` |

## Phụ lục B. Hướng dẫn tái lập kết quả

1. **Môi trường.** Python 3.12, workspace uv (`ml`, `backend`); NumPy, scikit-learn, PyYAML, Matplotlib.
2. **Dữ liệu.** Kho công thức `data/kb/recipes/`, danh mục `data/kb/ingredients.yaml`, bảng thay
   `data/kb/substitution_pairs.yaml` (có sẵn trong repo).
3. **Huấn luyện và đánh giá module A** (≈ 4 phút):
   `PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.run` → `results.json`, `serving.json`, `golden.json`.
4. **Phân tích bổ sung** (≈ 2 phút): `PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.analysis` → `analysis.json`.
5. **Hình:** `PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.figures` → `docs/reports/hoc-may/fig/module_a_*.png`.
6. **Kiểm tra backend khớp ml:** `uv run --package tastoria-backend pytest backend/tests/unit/test_quick_cook.py`.
7. **Đánh giá module B** (cần khoá NIM trong `.env.local`, không bao giờ in ra):
   `uv run --package tastoria-backend python backend/scripts/nim_probe.py -m z-ai/glm-5.3-flash --repeat 3`.
8. **Ngẫu nhiên:** seed 20261213–20261217; tập khó dùng seed + 1000; bootstrap seed 0, 2000 lần; mô hình ngôn ngữ chạy với
   nhiệt độ 0,3 nên kết quả module B dao động giữa các lần chạy.

## Phụ lục C. Đối chiếu khung sườn báo cáo mẫu và phân công

Khung sườn theo báo cáo mẫu của môn (`BaoCao_Nhom05.pdf`); cột phải là mục tương ứng trong báo cáo này.

| Khung sườn mẫu | Báo cáo này |
|---|---|
| Tóm tắt | Tóm tắt |
| 1. Giới thiệu (bối cảnh, RQ, giả thuyết, đóng góp, cách đọc) | 1.1–1.5 |
| — (không có trong mẫu) | **2. Chức năng và luồng xử lý của hai module** |
| 2. Dữ liệu (nguồn, kiểm toán, thiên lệch cấu trúc) | 3.1–3.5 |
| 3. Phương pháp (đặc trưng, thiết kế, mô hình, đánh giá, rò rỉ, vì sao chọn mô hình, áp dụng môn học) | 4.1–4.10 |
| 4. Kết quả chính (hiệu năng, kiểm định, so sánh mô hình) | 5.1–5.5 |
| 5. Kiểm tra tính hợp lệ (ma trận, điều có thể/không thể tuyên bố) | 6.1–6.7 |
| 6. Phân tích bổ sung (ablation, learning curve) | 7.1–7.3 (ablation đồ thay ở 5.2) |
| 7. Thảo luận theo từng RQ | 8 |
| 8. Hạn chế, đe dọa hợp lệ | 9, 9.1 |
| 9. Kết luận và hướng phát triển | 10 |
| Phụ lục A thuật ngữ, B tái lập | Phụ lục A, B |

Phân công gợi ý khi ghép vào báo cáo chung: Người 2 viết mục 2.1, 3.1–3.4, 4.1–4.8, 5.1–5.4, 6.1–6.5, 7; Người 3 viết
mục 2.2, 3.5, 4.9, 5.5, 6.6; phần chung (tóm tắt, 1, 2.3, 4.10, 6.7, 8–10, phụ lục) viết cùng nhau.

## Tài liệu tham khảo

1. Spärck Jones, K. (1972). A statistical interpretation of term specificity and its application in retrieval.
   *Journal of Documentation*, 28(1), 11–21.
2. Liu, T.-Y. (2009). Learning to Rank for Information Retrieval. *Foundations and Trends in Information Retrieval*, 3(3),
   225–331.
3. Voorhees, E. M. (1999). The TREC-8 Question Answering Track Report. *Proceedings of TREC-8*, 77–82.
4. Friedman, J. H. (2001). Greedy function approximation: A gradient boosting machine. *Annals of Statistics*, 29(5),
   1189–1232.
5. Ke, G., et al. (2017). LightGBM: A Highly Efficient Gradient Boosting Decision Tree. *NeurIPS 30*.
6. Breiman, L. (2001). Random Forests. *Machine Learning*, 45, 5–32.
7. Efron, B., & Tibshirani, R. J. (1993). *An Introduction to the Bootstrap*. Chapman & Hall.
8. Pedregosa, F., et al. (2011). Scikit-learn: Machine Learning in Python. *JMLR*, 12, 2825–2830.
9. Yao, S., et al. (2023). ReAct: Synergizing Reasoning and Acting in Language Models. *ICLR 2023*.
10. Schick, T., et al. (2023). Toolformer: Language Models Can Teach Themselves to Use Tools. *NeurIPS 2023*.
11. Lewis, P., et al. (2020). Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks. *NeurIPS 2020*.
