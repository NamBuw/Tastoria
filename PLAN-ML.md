# Plan ML: Module A (xếp hạng món) và Module B (Trợ lý bếp)

Ngày 13/12/2026, nhánh `ml-modules`. Trạng thái: **chờ duyệt**. Phụ trách: Module A – Việt Dũng, Module B – Duy Anh.
Phần nhận diện ảnh, calo và độ tươi của Nam không nằm trong plan này.

## 1. Mục tiêu

1. Trợ lý trả lời **đúng thứ người dùng hỏi**: hỏi một món thì đưa nguyên liệu, chưa biết ăn gì mới đưa danh sách món.
2. Hỏi tiếp về món đang nói thì **không tra lại từ đầu**.
3. Module A chia nhóm rõ ràng, và nói được chỗ nào là luật, chỗ nào thật sự cần ML.

## 2. Flow của chatbot

```mermaid
flowchart TD
  Q(["Tin nhắn mới"]) --> S{"Cả câu chỉ là<br/>chào, cảm ơn, tạm biệt?"}
  S -- "Có" --> S1["Trả lời sẵn, không gọi AI<br/>khoảng 0 giây"]
  S -- "Không" --> C["Gom ngữ cảnh<br/>đoạn chat + tủ lạnh mới nhất<br/>+ dữ liệu đã tra ở lượt trước"]
  C --> L{{"GLM đọc hiểu cả câu<br/>rồi chọn 1 trong 5 hướng"}}

  L -- "Chưa biết ăn gì<br/>(tối nay nấu gì)" --> A["MODULE A<br/>xếp hạng món theo tủ lạnh"]
  L -- "Muốn ăn 1 món cụ thể<br/>(tôi muốn ăn phở)" --> M{"Món có trong<br/>kho 569 món?"}
  L -- "Hỏi tiếp món đang nói<br/>(xương có, hồi không có)" --> F["Dùng lại dữ liệu đã tra<br/>KHÔNG tra lại"]
  L -- "Hỏi cách nấu" --> R["Lấy công thức<br/>nếu đoạn chat chưa có"]
  L -- "Không hỏi món" --> N["Trả lời ngắn<br/>không tra gì"]

  M -- "Có" --> M1["Lấy nguyên liệu<br/>từ công thức trong kho"]
  M -- "Nhiều món gần tên<br/>(canh chua cá)" --> M2["Đưa 2–4 tên để chọn<br/>không xếp hạng"]
  M -- "Không" --> M3["GLM liệt kê nguyên liệu<br/>rồi đối chiếu với tủ"]

  A --> OA["OUTPUT: CÁC MÓN, chia 3 nhóm<br/>Nấu được ngay / Thiếu chút ít / Cần đi chợ"]
  M1 --> OM["OUTPUT: CHỈ NGUYÊN LIỆU<br/>Đã có / Thay được / Cần mua<br/>+ 1 câu hỏi lại, KHÔNG gợi ý món khác"]
  M3 --> OM
  F --> OR["OUTPUT: CÁC BƯỚC NẤU<br/>theo đúng đồ đang có"]
  R --> OR

  OA --> K[("Lưu dữ liệu vừa tra<br/>trong đoạn chat, trên máy người dùng")]
  OM --> K
  OR --> K
  K -. "lượt sau dùng lại" .-> C

  classDef ai fill:#F9A18B,stroke:#B53827,color:#1C1917,stroke-width:2px
  classDef moda fill:#E6F4EC,stroke:#23633A,color:#1C1917,stroke-width:3px
  classDef out fill:#FBECE9,stroke:#7A1E2B,color:#1C1917,stroke-width:2px
  classDef plain fill:#FBF8F1,stroke:#86694A,color:#1C1917
  class L ai
  class A moda
  class OA,OM,OR,S1,N out
  class Q,S,C,M,F,R,M1,M2,M3,K plain
```

Cam là LLM, xanh là Module A, hồng là thứ người dùng nhìn thấy. **Module A chỉ nằm trên một nhánh.**

### Mỗi kiểu hỏi trả về gì

| Người dùng hỏi | Trả về | Không trả về | Module A |
|---|---|---|---|
| "Tối nay nấu gì" | Các món, chia 3 nhóm | Cách nấu từng món | **Có** |
| "Tôi muốn ăn phở" | Nguyên liệu: đã có, thay được, cần mua | Món khác, cách nấu | Không |
| "Canh chua cá" (tên chung) | 2–4 tên món để chọn | Bảng xếp hạng | Không |
| "Xương có, hồi không có" | Các bước nấu theo đồ đang có | Danh sách nguyên liệu lặp lại | Không |
| "Cách nấu trứng đúc thịt" | Công thức trong kho, chỉnh theo tủ | Món khác | Không |
| "Nên học Python hay Java" | 1–2 câu ngắn | Đồ trong tủ, món ăn | Không |

### Hiện tại đang ra sao (thử 13/12, tủ thử có 5 nguyên liệu)

| Câu thử | Gọi Module A? | Vấn đề |
|---|---|---|
| "tôi ăn phở" và 3 câu tương tự | Không (0/4) | Vẫn chào thêm "món khác" ở 3/4 câu trả lời; "cần mua" và "không rõ" bị lặp |
| "thèm thịt kho tàu" | Không | Đúng hướng |
| "muốn ăn canh chua cá" | **Có** | Đưa cả món không phải canh chua, như *Canh cá thì là* |
| "ok", "cảm ơn nhé" giữa đoạn chat | **Có** | Liệt kê lại món; "cảm ơn" đã sửa, "ok" thì chưa |

## 3. Module A: có cần ML không?

**Liệt kê món theo đồ đang có thì không cần ML.** So từng nguyên liệu rồi đếm là đủ, và app vẫn làm bước đó bằng luật.
**ML chỉ lo một việc: xếp món nào lên trước**, vì đếm coi mọi nguyên liệu như nhau.

Ví dụ thật, tủ có trứng gà, cà chua, hành lá, rau muống, thịt lợn xay:

| Món | Còn thiếu | Đếm | Thứ hạng theo app |
|---|---|---|---|
| Canh cà chua trứng | hành tím (gia vị) | 75% | 5 |
| Bắp cải xào trứng cà chua | **bắp cải (nguyên liệu chính)** | 75% | 8 |
| Trứng đúc thịt | không thiếu, dùng thịt xay thay thịt băm | 67% | **1** |

Đếm cho hai món đầu bằng điểm, dù xào bắp cải mà không có bắp cải thì không nấu được.

### Phần nào do luật, phần nào do ML

| Cách xếp (trên tủ lạnh mô phỏng) | Món đúng đứng đầu | MRR |
|---|---|---|
| Đếm % đồ | 15,4% | 0,287 |
| Luật: đồ hiếm nặng hơn + biết đồ thay | 19,1% | 0,351 |
| **ML (Logistic Regression)** | **36,7%** | **0,482** |
| ML + luật "món đủ đồ lên trước" (bản trong app) | 28,2% | 0,405 |

MRR càng gần 1 thì món đúng càng đứng gần đầu. Nguồn: `data/processed/pantry_match/results.json`.

**Điểm yếu cần nói thẳng:**

- Số đo trên tủ lạnh **mô phỏng**, chưa có người dùng thật.
- Một phần điểm của model đến từ "món có nhiều nguyên liệu", có thể do cách mô phỏng. Bỏ đặc trưng này thì MRR trên tập
  dev giảm từ 0,516 xuống 0,389.
- **Chưa so với một luật tự đặt trọng số** (ví dụ thiếu đồ chính trừ 3 điểm, thiếu gia vị trừ 1). Nếu luật này ngang
  model thì phần ML hiện tại chưa thật sự cần. Phải đo trước khi bảo vệ.

ML sẽ đáng giá hơn khi có **lượt bấm và lượt nấu thật**, vì lúc đó nó học được người dùng hay chọn món nào, điều mà luật
không viết sẵn được.

### Chia nhóm mới

```mermaid
flowchart LR
  P[("Tủ lạnh")] --> B1["So từng nguyên liệu<br/>có / thay được / thiếu<br/>(LUẬT)"]
  K[("Kho 569 món")] --> B1
  B1 --> B2["Chia nhóm<br/>(LUẬT)"]
  B2 --> G1["Nấu được ngay<br/>đủ đồ, kể cả nhờ đồ thay"]
  B2 --> G2["Thiếu chút ít<br/>chỉ thiếu gia vị hoặc đồ phụ"]
  B2 --> G3["Cần đi chợ<br/>thiếu nguyên liệu chính"]
  G1 --> B3["Xếp món lên trước<br/>trong từng nhóm<br/>(MODEL ML)"]
  G2 --> B3
  G3 --> B3
  B3 --> O["Danh sách món<br/>+ thiếu gì, thay bằng gì"]
  classDef rule fill:#FBF8F1,stroke:#86694A,color:#1C1917
  classDef ml fill:#E6F4EC,stroke:#23633A,color:#1C1917,stroke-width:3px
  class P,K,B1,B2,G1,G2,G3,O rule
  class B3 ml
```

Với tủ thử ở trên, 232 món trùng ít nhất một nguyên liệu chia thành: 4 món nấu được ngay, 10 món thiếu chút ít, 218 món
cần đi chợ. Nhóm "Cần đi chợ" vì vậy chỉ hiện vài món đầu.

## 4. Việc cần làm

| # | Việc | Module | Trạng thái |
|---|---|---|---|
| 1 | Trả lời ngay câu chào, cảm ơn | B | Xong |
| 2 | Gửi lại dữ liệu đã tra cho lượt sau | B | Có bản nháp |
| 3 | Không chạy lại khi vừa tra y hệt và tủ chưa đổi | B | Chưa làm |
| 4 | Hỏi món cụ thể: chỉ trả nguyên liệu, dạng thẻ Đã có / Thay được / Cần mua | B | Chưa làm |
| 5 | Tên chung: đưa 2–4 tên để chọn, không gọi Module A | B | Chưa làm |
| 6 | Chia 3 nhóm trong Nấu nhanh và trong chat | A + B | Chưa làm |
| 7 | So model với luật tự đặt trọng số | A | Chưa làm |
| 8 | Sửa câu xin đồng ý: app còn gửi cả lượng còn lại và độ tươi, không chỉ tên nguyên liệu | B | Chưa làm |

Thứ tự: 2 → 3 → 4 → 5 → 8 (Module B), song song với 7 → 6 (Module A, cần Việt Dũng đồng ý).

## 5. Thế nào là đạt

Thử khoảng 30 câu, mỗi câu 3 lần: câu ngắn, câu dài lan man, hỏi món cụ thể, hỏi tiếp.

| Chỉ số | Mục tiêu |
|---|---|
| Chọn đúng hướng | ≥ 90% |
| Gọi Module A khi không cần | 0 lần |
| Hỏi một món mà trả lời kèm món khác | 0 lần |
| Hỏi tiếp về món đang nói | 1 lượt gọi GLM |
| Module A | Hơn luật tự đặt trọng số, khoảng tin cậy 95% nằm trên 0 |
