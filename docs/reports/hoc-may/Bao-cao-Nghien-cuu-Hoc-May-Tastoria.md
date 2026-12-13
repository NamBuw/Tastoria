# BÁO CÁO NGHIÊN CỨU HỌC MÁY VÀ THỊ GIÁC MÁY TÍNH
# HỆ THỐNG NHẬN DIỆN THỰC PHẨM, ƯỚC LƯỢNG DINH DƯỠNG ĐA NHIỆM VÀ TỐI ƯU HÓA MÂM CƠM GIA ĐÌNH VIỆT NAM

---

## Tóm tắt (Abstract)

Việc xây dựng hệ thống trí tuệ nhân tạo hỗ trợ bữa ăn gia đình Việt Nam đòi hỏi giải quyết đồng thời các bài toán thị giác máy tính trong điều kiện chụp tự nhiên, ước lượng dinh dưỡng khẩu phần mở và tối ưu hóa tổ hợp thực đơn có ràng buộc. Khác với bối cảnh ẩm thực phương Tây thường gợi ý từng món đơn lẻ trên nguồn dữ liệu dồi dào, bữa cơm gia đình Việt Nam vận hành theo cấu trúc mâm ba khe món (**Mặn – Rau – Canh**), chia sẻ chung nguồn nguyên liệu tươi sống dễ hỏng trong tủ lạnh và thiếu vắng nhãn dữ liệu bản địa trên các kho dữ liệu quốc tế. Báo cáo này trình bày thiết kế, quy trình huấn luyện, quá trình chẩn đoán – khắc phục sai số thực nghiệm và kết quả kiểm định mù của ba cụm mô hình liên hoàn trên nền kho tri thức **569 công thức món Việt** (`1.114` nguyên liệu chuẩn hóa theo Viện Dinh dưỡng Việt Nam và EuroFIR, `650` cặp thay thế theo ngữ cảnh):

1. **Cụm 1 — Nhận diện & đếm nguyên liệu sống, phân loài nấm an toàn và đánh giá độ tươi nông sản**: Tổ hợp phát hiện đối tượng `YOLO26s` (`9,52M` tham số, `36` lớp hoạt động) huấn luyện bổ sung mẫu âm món đã nấu chín, hiệu chuẩn ngưỡng riêng từng lớp theo $F_{0.5}$, đếm trễ hai ngưỡng và quét phóng đại vùng vật nhỏ đạt $\text{mAP}_{50} = 0,5804$, $\text{mAP}_{50:95} = 0,4283$ và giảm sai số đếm vật trên tập ngoại lai xuống $\text{MAE} = 0,5684$ (từ mức $1,670$ ở thế hệ đầu). Nhánh phân loại tinh 8 lớp nấm `ConvNeXt-Atto` (`3,38M` tham số) gắn cổng năng lượng và ngưỡng phạt bất đối xứng kiểu FungiCLEF chặn an toàn $98,73\%$ mẫu nấm lạ với độ trễ $p_{95} = 7,72\text{ ms}$. Nhánh hồi quy thứ bậc độ tươi thực vật `ConvNeXt-Atto CORAL` (`3,38M` tham số) trên $33.975$ ảnh phân cụm bất biến xoay/lật D8 pHash (`26.126` cụm không chồng lấn) đạt $\text{QWK} = 0,9928$ và $\text{ECE} = 0,0176$.
2. **Cụm 2 — Nhận diện món ăn đóng/mở, tách bát/đĩa nhiều món và ước lượng calo – dinh dưỡng đa nhiệm**: Mạng `SigLIP2 ViT-B/16` hai đầu ra (`96,08M` tham số mạng chính và `0,94M` tham số nguyên mẫu mở) bảo toàn nguyên vẹn `310` lớp đóng đồng thời học bộ chiếu `Residual MLP` sang `1.220` món mở (nâng $\text{Top-1}$ từ vựng mở từ $16,17\%$ lên $49,92\%$), đạt $\text{Top-1} = 92,4\%–94,4\%$ trên hai tập món Việt kiểm định mù và tích hợp tập dự đoán bảo toàn độ phủ RAPS ($\tau = 0,95$). Mạng hồi quy đa nhiệm 7 đầu ra `ConvNeXt-Tiny` (`27,83M` tham số) đạt $\text{MAE} = 46,95\text{ kcal}$ và $28,45\text{ g}$ ($R^2 = 0,8736$) trên tập đĩa ăn cân thực tế `Nutrition5k test_clean` ($n = 458$), đồng thời xuất điểm phức tạp bố cục để kích hoạt có điều kiện bộ tách bát/đĩa `D-FINE Nano` (`3,73M` tham số, nâng $\text{AP}_{50}$ từ $0,3708$ lên $0,5185$). Cơ chế hợp nhất giữa hồi quy thị giác và kho dinh dưỡng chuẩn cắt giảm $97,38\text{ kcal}$ sai số trên đĩa ăn khẩu phần tự do chưa từng gặp ($128,16$ so với $225,54\text{ kcal}$, khoảng tin cậy $95\%$ $[-126,39; -71,21]$).
3. **Cụm 3 — Chuyển giao tri thức sang bếp Việt cho khuyến nghị khẩu vị, thay thế nguyên liệu và tối ưu tổ hợp mâm cơm**: Từ thực nghiệm phân chia thời gian toàn cục trên $529.087$ tương tác thật của `Food.com`, nhóm thiết kế bộ xếp hạng lai bốn thành phần (`157.059` tham số) có khả năng cập nhật tức thì người dùng mới qua nghiệm đóng Ridge; khắc phục hiện tượng kho dữ liệu tiếng Anh lấn át nguyên liệu Việt bằng nhân lặp ngữ cảnh bản địa $10\times$ trong mô hình `Skip-gram` lai ghép vi chất dinh dưỡng (`56.000` tham số, nâng $\text{MRR}$ phát triển từ $0,411$ lên $0,714$); và giải bài toán ghép mâm 3 món tại điểm gối Pareto $(\alpha = 16,0; \beta = 2,0; \gamma = 1,0)$ kết hợp lập lịch nấu song song bằng quy hoạch ràng buộc `OR-Tools CP-SAT` đạt $94,32\%$ mâm khớp mục tiêu năng lượng với độ trễ giải $p_{95} = 5,51\text{ ms}$.

Báo cáo đồng thời phân tích thẳng thắn các trường hợp thất bại thực nghiệm đã bị bác bỏ bởi cổng tinh gọn (như mở rộng vội lên 61 lớp nguyên liệu hay chưng cất độ sâu 3D giả tạo cho hồi quy calo) cùng các giới hạn hiện hữu về miền dữ liệu độ tươi thịt/hải sản và tương tác người dùng thật.

---

## 1. Giới thiệu, Động lực Nghiên cứu & Định hình Bài toán

### 1.1 Bối cảnh thực tiễn và ba rào cản kỹ thuật tại gian bếp Việt Nam

Các hệ thống hỗ trợ dinh dưỡng và gợi ý món ăn hiện hành thường được thiết kế xoay quanh hai giả định ngầm của dữ liệu phương Tây: người dùng ăn một đĩa đơn lẻ và danh mục nguyên liệu/món ăn đã có sẵn nhãn phong phú trong các kho dữ liệu công khai (Trattner & Elsweiler, 2017; Majumder et al., 2019). Khi áp dụng trực tiếp vào đời sống hộ gia đình Việt Nam, cả hai giả định này đều sụp đổ trước ba rào cản thực tế:

1. **Sự thiếu hụt nghiêm trọng nhãn thị giác thực phẩm bản địa và nhiễu môi trường bếp**: Trong các kho dữ liệu phát hiện đối tượng quy mô lớn như Open Images V7 (Kuznetsova et al., 2020) hay LVIS v1 (Gupta et al., 2019), nhiều nhóm rau ăn lá, quả dây leo và thịt tươi chợ Việt (*rau muống, rau cải, mướp, su su, giá đỗ, thịt lợn tươi, thịt gà chặt*) hoàn toàn không có khung gán nhãn. Bên cạnh đó, ảnh chụp tủ lạnh thực tế chứa đồng thời nguyên liệu sống, hộp đồ ăn thừa đã nấu chín và các vật nhỏ xếp chồng lên nhau (trứng, cà chua, hành tím), dễ gây báo động giả hoặc đếm sai số lượng.
2. **Đứt gãy giữa tra cứu dinh dưỡng cố định và hồi quy thị giác trên bữa ăn thực tế**: Một bữa ăn được chụp lại có thể là một bát phở chuẩn khẩu phần, một đĩa cơm tấm tự chọn nhiều thành phần hoặc cả một mâm cơm gia đình gồm nhiều bát/đĩa đặt chung. Nếu chỉ phân loại tên món rồi nhân với định mức 1 khẩu phần trung bình trong bảng thành phần thực phẩm, sai số vọt lên trên $220\text{ kcal}$ khi gặp đĩa khẩu phần tự do hoặc món nằm ngoài tập nhãn đóng. Ngược lại, nếu chỉ dùng mạng nơ-ron hồi quy trực tiếp từ điểm ảnh thì mô hình lại bỏ phí nguồn tri thức chuẩn xác của bảng thành phần thực phẩm Viện Dinh dưỡng Việt Nam trên các món truyền thống có công thức ổn định.
3. **Bài toán lệch miền văn hóa ẩm thực và ràng buộc tổ hợp mâm cơm ba món**: Dữ liệu tương tác ẩm thực công khai lớn nhất hiện nay (`Food.com`, hơn 1,13 triệu lượt đánh giá và 231 nghìn công thức) mang đặc trưng Âu–Mỹ (bơ, phô mai, kem sữa, nướng lò). Trong khi đó, bữa cơm Việt Nam đòi hỏi ghép đồng thời **1 món Mặn + 1 món Rau + 1 món Canh** kèm khẩu phần cơm trắng sao cho: (i) ưu tiên tiêu thụ nguyên liệu sắp hỏng trong tủ lạnh dựa trên xác suất độ tươi đã hiệu chuẩn, (ii) không để hai món trong cùng một mâm tranh chấp vượt quá lượng nguyên liệu thực có, (iii) khớp ngân sách năng lượng của người ăn và tuân thủ tuyệt đối ràng buộc dị ứng, (iv) hoàn thành chế biến trong quỹ thời gian đứng bếp giới hạn với 1–3 bếp nhiệt.

### 1.2 Câu hỏi nghiên cứu, Giả thuyết kiểm định và Nguyên tắc Cổng tinh gọn

Nghiên cứu được dẫn dắt bởi bốn câu hỏi nghiên cứu (RQ) gắn với các giả thuyết kiểm định đặt trước:

- **RQ1 (Cụm 1 — Thị giác nguyên liệu sống & Độ tươi)**: *Làm thế nào mở rộng danh mục phát hiện nguyên liệu bếp Việt lên 37 lớp, kiểm soát báo động giả trên món nấu chín, phân loại an toàn các loài nấm và ước lượng độ tươi có thứ tự mà không bị ảo tưởng độ chính xác bởi hiện tượng rò rỉ ảnh chụp liên tiếp?*
  - Giả thuyết $H_1$: Tinh chỉnh mô hình phát hiện với mẫu âm món chín kết hợp ngưỡng riêng từng lớp theo $F_{0.5}$ và quét phóng đại vùng vật nhỏ giúp giảm mạnh sai số đếm vật mà vẫn bảo toàn năng lực trên các lớp gốc (kiểm định tương đương hai phía TOST với biên $\delta = -0,015$); đồng thời hồi quy thứ bậc trên các cụm ảnh phân tách bằng hàm băm bất biến D8 vượt trội cả học máy cổ điển lẫn CNN phân loại phẳng về chỉ số đồng thuận bậc hai $\text{QWK}$ và sai số hiệu chuẩn $\text{ECE}$.
- **RQ2 (Cụm 2 — Nhận diện món đóng/mở & Ước lượng dinh dưỡng)**: *Sự kết hợp giữa nhận diện hai đầu ra (đóng + từ vựng mở có định lượng bất định Conformal) với mạng hồi quy dinh dưỡng đa nhiệm và tách bát/đĩa có điều kiện giải quyết mâu thuẫn giữa món Việt chuẩn và đĩa ăn tự do như thế nào?*
  - Giả thuyết $H_2$: Bộ chiếu phi tuyến có kết nối tắt (`Residual MLP`) trên thân mạng đóng băng giúp mở rộng khả năng truy hồi từ `310` lớp đóng ra `1.220` món mở mà không làm suy giảm dù chỉ $0,0$ logit của tập đóng; cơ chế hợp nhất ước lượng thị giác và kho dinh dưỡng giảm có ý nghĩa thống kê sai số $\text{MAE}$ năng lượng trên đĩa ăn chưa gặp so với tra bảng cứng (khoảng tin cậy $95\%$ bootstrap ghép cặp nằm hoàn toàn dưới $0$).
- **RQ3 (Cụm 3 — Chuyển giao tri thức Phương Tây sang Bếp Việt & Ghép mâm ràng buộc)**: *Làm thế nào tận dụng kho dữ liệu tương tác và công thức phương Tây quy mô lớn để xây dựng mô hình xếp hạng khẩu vị, biểu diễn thay thế nguyên liệu và tối ưu hóa mâm cơm 3 món cho kho 569 công thức Việt Nam?*
  - Giả thuyết $H_3$: Nhân lặp có kiểm soát ngữ cảnh công thức Việt kết hợp dung hợp vi chất dinh dưỡng giúp khắc phục hiện tượng tiếng Anh áp đảo trong không gian nhúng nguyên liệu; đồng thời điểm gối trên mặt biên Pareto $(\alpha, \beta, \gamma)$ kết hợp bộ giải ràng buộc nguyên `CP-SAT` tìm được mâm cơm và lịch nấu song song thỏa mãn đồng thời mục tiêu giải cứu thực phẩm, dung sai năng lượng $\le 15\%$ và ngưỡng thời gian phản hồi thực tế $< 500\text{ ms}$.
- **RQ4 (Nguyên tắc Cổng tinh gọn — Parsimony Gate)**: *Mọi sự gia tăng độ phức tạp kiến trúc hoặc số lớp có luôn mang lại cải thiện thực chất trên tập kiểm định mù hay không?*
  - Quy tắc xuyên suốt: Bất kỳ mô hình thế hệ mới nào phức tạp hơn (nhiều lớp hơn, thêm nhánh chưng cất phụ hoặc thêm hàm mất mát) nhưng làm suy giảm độ phủ nhóm cốt lõi hoặc không cải thiện sai số trên tập kiểm định mù đều **bị bác bỏ thẳng thắn**, giữ lại mô hình gọn hơn đã qua kiểm chứng.

### 1.3 Kiến trúc tổng thể ba cụm mô hình và giao diện kết nối hệ thống

Hình dưới đây mô tả luồng dữ liệu khép kín giữa **ba cụm mô hình** trong báo cáo này, đồng thời chỉ rõ ranh giới giao tiếp sạch với hai mô-đun song song khác của hệ thống chung (Mô-đun xếp hạng nấu nhanh món đơn lẻ và Mô-đun trợ lý bếp hội thoại ngôn ngữ tự nhiên) thông qua trạng thái Tủ lạnh và Kho tri thức **569 món ăn**:

```mermaid
flowchart TD
  subgraph C1["CỤM 1: THỊ GIÁC NGUYÊN LIỆU SỐNG & ĐỘ TƯƠI"]
    IMG1["Ảnh chụp tủ lạnh / bàn bếp"] --> DET["Phát hiện & đếm 36/37 lớp<br/>YOLO26s (9,52M tham số)<br/>Ngưỡng F0.5 + Đếm trễ + Phóng vùng nhỏ"]
    DET -- "Khung lớp nấm" --> MUSH["Phân loài 8 lớp nấm<br/>ConvNeXt-Atto (3,38M)<br/>T = 1,095 + Cổng an toàn FungiCLEF"]
    DET -- "Khung rau củ quả" --> FRESH["Độ tươi thứ bậc 3 mức<br/>ConvNeXt-Atto CORAL (3,38M)<br/>Xác suất hiệu chuẩn + Từ chối mẫu mơ hồ"]
  end

  subgraph STATE["TRẠNG THÁI DỮ LIỆU TRUNG TÂM"]
    PANTRY[("Tồn kho Tủ lạnh<br/>Số lượng + Độ khẩn cấp U(i)")]
    KB[("Kho tri thức Bếp Việt<br/>569 công thức • 1.114 nguyên liệu<br/>650 cặp thay thế • FCT 2007 / EuroFIR")]
    LOG[("Nhật ký Năng lượng<br/>& Ngân sách Kcal còn lại")]
  end

  MUSH --> PANTRY
  FRESH --> PANTRY
  DET --> PANTRY

  subgraph C2["CỤM 2: THỊ GIÁC BỮA ĂN & ƯỚC LƯỢNG DINH DƯỠNG"]
    IMG2["Ảnh chụp bữa ăn"] --> CAL["Hồi quy đa nhiệm 7 đầu ra<br/>ConvNeXt-Tiny v3 (27,83M)<br/>Kcal, Khối lượng, Đạm/Bột/Béo, Điểm nhiều món"]
    IMG2 --> DISH["Nhận diện đóng (310) & mở (1.220)<br/>SigLIP2 ViT-B/16 + Residual MLP (97,0M)<br/>Tập dự đoán Conformal RAPS + Cổng OOD"]
    CAL -- "Khi điểm nhiều món vượt ngưỡng" --> PLATE["Tách bát / đĩa / cốc<br/>D-FINE Nano 3 lớp (3,73M)"]
    PLATE --> DISH
    CAL --> FUSE["Hợp nhất M2 (Thị giác + Chuẩn KB)<br/>Khoảng tin cậy 80% & Điểm cân bằng A-D"]
    DISH --> FUSE
  end

  KB --> FUSE
  FUSE --> LOG

  subgraph C3["CỤM 3: KHUYẾN NGHỊ, THAY THẾ & TỐI ƯU MÂM CƠM 3 MÓN"]
    RANK["Xếp hạng khẩu vị cá nhân<br/>Hybrid Factor Ranker (157k tham số)<br/>BPR + Biased MF + Nội dung + Fold-in Ridge"]
    SUB["Thay thế nguyên liệu lai ghép<br/>Bảng chuyên gia 650 cặp +<br/>Skip-gram 100d & Vi chất (56k tham số)"]
    COMP["Tối ưu mâm Mặn - Rau - Canh<br/>Điểm gối Pareto (16; 2; 1) +<br/>Lập lịch bếp song song OR-Tools CP-SAT"]
    RANK --> COMP
    SUB --> COMP
  end

  PANTRY --> COMP
  KB --> RANK
  KB --> SUB
  LOG --> COMP

  EXT["Điểm nối mở rộng hệ thống:<br/>• Xếp hạng Nấu nhanh 1 món lẻ<br/>• Trợ lý bếp hội thoại gọi công cụ"]
  PANTRY -.-> EXT
  KB -.-> EXT
```

---

## 2. Cụm 1: Nhận diện & Đếm Nguyên liệu sống, Phân loài Nấm có Cổng an toàn và Đánh giá Độ tươi Nông sản

### 2.1 Thách thức dữ liệu ban đầu, Chẩn đoán lỗi thực tế và Chiến lược chống rò rỉ

Quá trình phát triển Cụm 1 đi qua ba giai đoạn cọ xát trực tiếp với dữ liệu thực tế, trong đó mỗi bước nâng cấp đều xuất phát từ một thất bại đo đạc cụ thể của thế hệ trước:

1. **Vấn đề "mù nhãn bản địa" ở thế hệ 1 (13 lớp) và thế hệ 2 (30 lớp)**: Khi khởi tạo từ các kho ảnh quốc tế (`Open Images V7`, `LVIS v1`, `RPC Checkout`), mô hình đầu tiên (`YOLO26n`, `2,4M` tham số) chỉ bao phủ được 13 lớp phổ thông với $\text{mAP}_{50} = 0,414$ và $\text{mAP}_{50:95} = 0,268$ trên tập kiểm thử đóng băng `2.035` ảnh (`7.946` khung). Kiểm toán phân bố lớp cho thấy **7 nhóm thực phẩm thiết yếu hàng ngày tại Việt Nam** (*thịt lợn tươi, thịt gà sống, rau muống, rau cải, su su, mướp, giá đỗ*) có đúng **0 khung gán nhãn** trong các kho phương Tây. Việc mở rộng lên thế hệ 2 (`20.638` ảnh, `99.191` khung, `30` lớp nhờ tích hợp thêm dữ liệu rau Nam Á của Jahan et al., 2025 và Morros et al., 2026) nâng $\text{mAP}_{50:95}$ lên $0,3955$, nhưng khi đưa vào quét thử tủ lạnh thật lại bộc lộ hai lỗi nghiêm trọng:
   - *Lỗi nhận nhầm món đã nấu chín*: Khi người dùng cất đĩa rau xào hoặc bát thịt kho còn dư vào tủ lạnh, mô hình chưa từng học khái niệm "đồ chín không phải nguyên liệu tươi" nên phát sinh hàng loạt khung dương tính giả độ tự tin cao.
   - *Lỗi gộp khung khi đếm vật nhỏ xếp chồng*: Với trứng gà trong vỉ hoặc cà chua để sát nhau, ngưỡng triệt tiêu cực đại không cực trị (NMS) mặc định `IoU = 0,70` và ngưỡng tin cậy đồng nhất làm sai số đếm trung bình ($\text{MAE} = 1,67$ vật) chỉ nhỉnh hơn không đáng kể so với phép đoán trung vị tĩnh theo lớp ($\text{MAE} = 1,80$ vật).
2. **Sự thật về tiền xử lý màu sắc trong ánh sáng tủ lạnh**: Một giả thuyết phổ biến trong xử lý ảnh là áp dụng cân bằng trắng Gray-World hoặc cân bằng lược đồ màu thích ứng CLAHE để khử ánh đèn vàng trong tủ lạnh. Tuy nhiên, thực nghiệm đối chứng `60` epoch lặp `3` hạt giống ngẫu nhiên độc lập cho thấy: ảnh gốc đạt $\text{mAP}_{50:95} = 0,268 \pm 0,005$, Gray-World đạt $0,275 \pm 0,002$ và tăng cường đổi nguồn sáng đạt $0,275 \pm 0,006$. Mức chênh $+0,007$ nằm hoàn toàn trong biên tương đương $\pm 0,015$ đặt trước (phù hợp với quan sát của Wang et al., 2023 rằng phép biến đổi màu tiền định có thể làm méo sắc thái tự nhiên của nông sản). Theo nguyên tắc tinh gọn, toàn bộ nhánh tiền xử lý màu bị loại bỏ (`preprocess = none`). Tương tự, so sánh đầu dự đoán một-nhiều kèm NMS ($\text{AP} = 0,268$, $\text{AP}_{50} = 0,413$) với đầu một-một không dùng NMS ($\text{AP} = 0,256$, $\text{AP}_{50} = 0,395$) chứng minh NMS vẫn giữ ưu thế $+1,2$ điểm AP ở mọi hạt giống, nên cấu hình có NMS được chọn triển khai.
3. **Phát hiện $34,2\%$ rò rỉ cận trùng ở dữ liệu độ tươi và giải pháp phân cụm bất biến D8 pHash**: Ở bài toán độ tươi nông sản, các bộ ảnh công khai thường được chụp liên tiếp nhiều tấm cho cùng một bó rau hoặc một quả ở các góc xoay nhẹ. Khi kiểm toán bằng hàm băm cảm nhận bất biến dưới nhóm đối xứng nhị diện 8 phép biến đổi xoay/lật (**D8 dihedral perceptual hash**, ngưỡng khoảng cách Hamming $\le 4$), nhóm phát hiện tới **$34,2\%$ ảnh rau ăn lá** có bản sao cận trùng nằm vắt qua tập huấn luyện và kiểm thử nếu chia ngẫu nhiên hoặc chỉ chia theo tên tệp. Sự rò rỉ này thổi phồng giả tạo chỉ số $\text{Macro-F1}$ thêm $5,3$ điểm phần trăm đối với SVM và $2,9$ điểm đối với CNN. Để triệt tiêu hoàn toàn rò rỉ, toàn bộ kho dữ liệu độ tươi mở rộng quy mô lớn (**$33.975$ ảnh thực vật** từ 5 nguồn độc lập: `10.109` train / `3.025` test từ nguồn nông sản đa quả AgML; `8.940` / `2.229` từ nguồn rau quả nhiệt đới Densu; `2.506` / `1.073` từ nguồn rau ăn lá; `1.216` / `307` từ Jojogo; `788` / `209` từ Lfttim; cùng `3.573` ảnh hiệu chuẩn riêng) được gom thành đồ thị liên thông gồm **$26.126$ cụm D8 độc lập**, ép số cụm giao nhau giữa ba tập `train (23.559)` – `calibration (3.573)` – `test (6.843)` bằng **`0` tuyệt đối** (đồng thời loại bỏ `24` mẫu nghi ngờ ở biên khoảng cách Hamming $\le 6$).

### 2.2 Kiến trúc, Luồng huấn luyện và Cơ chế hậu kiểm ba tầng

```mermaid
flowchart LR
  subgraph TRAIN1["LUỒNG HUẤN LUYỆN & HIỆU CHUẨN CỤM 1"]
    D_RAW["Kho ảnh 37 lớp sạch pHash<br/>+ Mẫu âm 0-box món nấu chín (×2)"] --> T_DET["Tinh chỉnh YOLO26s (640×640)<br/>batch=16, lr0=0,002, Cosine LR<br/>close_mosaic=4, hội tụ epoch 8"]
    T_DET --> CAL_DET["Tối ưu ngưỡng riêng 37 lớp theo F0.5<br/>+ 19 ngưỡng đếm trễ + Phóng vùng nhỏ"]

    D_MUSH["4.510 ảnh 8 lớp nấm<br/>Lọc nhiễu SigLIP2 + Lấy mẫu 1/√c_k"] --> T_MUSH["Huấn luyện ConvNeXt-Atto (224×224)<br/>AdamW (1e-3 / 2,5e-4), OneCycleLR<br/>18 epoch, EMA 0,999, smoothing 0,04"]
    T_MUSH --> CAL_MUSH["Hiệu chuẩn T = 1,095 + Năng lượng E ≤ -3,127<br/>+ Cổng FungiCLEF (p_ăn ≥ 0,85; p_lạ ≤ 0,03)"]

    D_FR["33.975 ảnh thực vật<br/>26.126 cụm D8 pHash (0 chồng lấn)"] --> T_FR["ConvNeXt-Atto hồi quy thứ bậc<br/>Hàm mất mát CORAL + 0,30·NLL<br/>Huấn luyện 2 pha cân bằng miền"]
  end
```

#### (a) Tầng phát hiện và đếm nguyên liệu (`YOLO26s` thế hệ 5b — `9.521.505` tham số)
Từ checkpoint thế hệ 3 đã học phân biệt món chín, mô hình `YOLO26s` (`36,44 MB` đồ thị ONNX, `368` nút toán tử) được tinh chỉnh trên kho `37` lớp đã làm sạch và bổ sung dữ liệu cứu các lớp rau/củ thưa (`sparse rescue`), đồng thời trộn lặp `2` lần danh sách ảnh món ăn đã nấu chín có nhãn rỗng (`0-box hard negatives`). Cấu hình huấn luyện cố định `imgsz = 640`, `batch = 16`, độ chính xác hỗn hợp `AMP`, tốc độ học khởi đầu $\text{lr}_0 = 0,002$ giảm theo lịch Cosine xuống $\text{lrf} = 0,1$ sau `1,0` epoch khởi động, tắt ghép ảnh `close_mosaic = 4` vòng cuối, dừng sớm `patience = 6` và hội tụ tối ưu tại **epoch 8**.

Thay vì dùng chung một ngưỡng tin cậy cho mọi nguyên liệu, hệ thống áp dụng ba cơ chế hậu xử lý chuyên biệt trên tập kiểm định `2.336` ảnh ghép cùng tập mẫu âm món chín:
1. **Tối ưu ngưỡng riêng từng lớp theo $F_{0.5}$ ($\beta = 0,5$)**: Trong nghiệp vụ nhập kho tủ lạnh, việc chèn nhầm một nguyên liệu không có thật gây phiền phức gấp nhiều lần việc bỏ sót một món mờ (người dùng dễ bổ sung tay). Do đó, ngưỡng tin cậy $t_c \ge 0,30$ của từng lớp $c$ được chọn để cực đại hóa $F_{0.5} = \frac{(1 + 0,5^2) P \cdot R}{0,5^2 P + R}$ (trọng số Precision cao gấp đôi Recall), kèm cổng an toàn vô hiệu hóa mọi lớp có số dương tính thật `< 3` hoặc $F_{0.5} < 0,15$. Kết quả giữ lại **`36/37` lớp hoạt động** (chỉ tắt duy nhất lớp `giá đỗ` do thân mảnh dễ lẫn với sợi bún/miến; các lớp chủ lực có ngưỡng chặt như *khoai tây* `0,82`, *cá* `0,79`, *thịt gà* `0,69`, *tôm* `0,68`, *đậu phụ* `0,67`, *thịt lợn* `0,64`, *thịt bò* `0,63`, *trứng* `0,55`).
2. **Đếm trễ hai ngưỡng (Hysteresis Counting) & NMS `IoU = 0,45`**: Một lớp được xác nhận xuất hiện khi có ít nhất một khung vượt ngưỡng phát hiện cao $t_c$, nhưng khi đếm số lượng vật thể rời rạc trên `19` lớp đếm được, hệ thống cho phép gom thêm các khung lân cận vượt ngưỡng đếm phụ thấp hơn kết hợp hạ `IoU` NMS từ `0,70` xuống `0,45` để không nuốt mất các quả trứng/cà chua nằm kề nhau.
3. **Quét phóng đại vùng vật nhỏ lượt hai (Zoom Rescue)**: Khi lượt quét toàn cảnh `640×640` phát hiện vùng tập trung mật độ vật nhỏ hoặc độ tin cậy cận ngưỡng, worker cắt vùng nghi ngờ phóng lên độ phân giải gốc để chạy suy luận lượt hai rồi hợp nhất khung về hệ tọa độ ảnh ban đầu.

#### (b) Tầng phân loài nấm có cổng an toàn bất đối xứng (`ConvNeXt-Atto` — `3.377.094` tham số)
Trên ảnh toàn cảnh tủ lạnh, bộ phát hiện chỉ gom chung nhóm `nấm`. Tuy nhiên, các món canh/xào Việt Nam cần phân biệt đúng *nấm rơm, nấm hương tươi, nấm kim châm, nấm đùi gà, nấm sò, nấm mỡ*, đồng thời tuyệt đối không được gán nhầm nấm lạ hoang dã hoặc bọt/củ trắng bị bắt nhầm thành nấm ăn được. Nhóm xây dựng tập dữ liệu `4.510` ảnh 8 lớp (`3.423` train / `543` val / `544` test, bao gồm lớp `nấm lạ/ngoài miền` và lớp `không phải nấm`), lọc sạch ảnh nhiễu bằng nhúng ngữ nghĩa `SigLIP2` và khử trùng lặp pHash.

Quá trình huấn luyện sử dụng kiến trúc `ConvNeXt-Atto` (`12,94 MB` ONNX, `drop_rate = 0,2`), lấy mẫu cân bằng theo căn bậc hai tần suất nghịch đảo $w_k = 1/\sqrt{c_k}$ (nhân tăng cường `1,25×` riêng cho lớp `nấm lạ`), biến đổi hình học `letterbox 224×224` ngẫu nhiên kết hợp cắt tỉ lệ `(0,72–1,0)`, xoay `±20°`, biến thiên màu, xóa vùng ngẫu nhiên (`p = 0,15`) và trộn mẫu `Mixup (p = 0,15)`. Mạng được tối ưu bằng `AdamW` (`weight_decay = 10^{-2}`) với **tốc độ học phân tầng** ($\text{lr}_{\text{đầu}} = 10^{-3}$, $\text{lr}_{\text{thân}} = 2,5 \times 10^{-4}$), lịch `OneCycleLR`, `batch = 64`, làm mượt nhãn nhẹ `0,04` (để giữ biên phân tách năng lượng sắc nét), trung bình trượt trọng số `EMA (decay = 0,999)` trong `18` epoch (đạt đỉnh tại **epoch 15** sau `130,1` giây, đỉnh bộ nhớ GPU chỉ `1,28 GB`). Sau huấn luyện, logits được chia cho nhiệt độ hiệu chuẩn $T = 1,095$ và đi qua **ba chốt chặn an toàn kiểu FungiCLEF** (chi phí phạt nhầm nấm độc $c_{\text{PSC}} = 100$):
1. Điểm năng lượng tự do $E(\mathbf{x}) = -T \ln \sum_{i=1}^{8} \exp(z_i / T) \le -3,127$ (ngưỡng phân vị 95% của dữ liệu trong miền);
2. Xác suất lớp nấm ăn đứng đầu $p_{\text{nấm ăn}} \ge 0,85$;
3. Tổng xác suất rơi vào lớp nấm lạ $p_{\text{nấm lạ}} \le 0,03$. Nếu vi phạm bất kỳ điều kiện nào, hệ thống từ chối gán tên loài cụ thể và hạ về trạng thái yêu cầu người dùng kiểm tra trực tiếp.

#### (c) Tầng đánh giá độ tươi có thứ tự (`ConvNeXt-Atto CORAL` — `3.375.489` tham số)
Độ tươi của nông sản thực chất là một biến thứ bậc (`Tươi (0) < Dùng sớm (1) < Dùng ngay (2)`): nhầm từ *Tươi* sang *Dùng ngay* nghiêm trọng gấp nhiều lần nhầm sang *Dùng sớm*. Thay vì dùng hàm mất mát phân loại phẳng coi mọi sai lầm ngang nhau như ở bản thử nghiệm `MobileNetV3-Small` đầu tiên, thế hệ triển khai sử dụng thân mạng `ConvNeXt-Atto` (`12,94 MB` ONNX, đầu vào `letterbox 224×224`) gắn với đầu hồi quy thứ bậc nhất quán hạng **CORAL** (Cao et al., 2020) kết hợp hàm mất mát lai cân bằng miền:

$$\mathcal{L}_{\text{tươi}} = \mathcal{L}_{\text{CORAL}}(\mathbf{z}, y) + 0,30 \cdot \mathcal{L}_{\text{NLL}}(\mathbf{p}, y)$$

Mô hình được huấn luyện qua hai pha trên `23.559` ảnh train (Pha 1 học biểu diễn cân bằng giữa 5 nguồn dữ liệu; Pha 2 tinh chỉnh khắc phục các nhóm củ quả có bề mặt sẫm màu dễ nhầm nhất như khoai tây và đậu bắp), sau đó hiệu chuẩn đường cong từ chối dự đoán (`selective abstention`) trên `3.573` ảnh calibration để chuyển các mẫu có xác suất cực đại thấp sang nhãn an toàn `Cần kiểm tra`. Xác suất đầu ra đã hiệu chuẩn được đưa thẳng vào công thức tính mức độ khẩn cấp tiêu thụ cho Cụm 3:

$$U(i) = 1,0 - P(\text{Tươi} \mid \mathbf{x}_i) + 0,5 \cdot P(\text{Dùng sớm} \mid \mathbf{x}_i)$$

### 2.3 Kết quả thực nghiệm Cụm 1 và bài học bác bỏ mô hình mở rộng 61 lớp

![Tiến trình cải thiện phát hiện nguyên liệu và phân loại độ tươi thực vật](fig/m7_cluster1_progression.png)

*Hình 1. (a) Tiến trình cải thiện độ chính xác phát hiện và giảm sai số đếm nguyên liệu sống từ thế hệ 1 (13 lớp) lên thế hệ 5b (36/37 lớp triển khai), kèm kết quả bác bỏ thử nghiệm mở rộng 61 lớp. (b) Bước nhảy hiệu năng đánh giá độ tươi thực vật dưới giao thức chia cụm chống rò rỉ D8 pHash.*

Bảng 1 tổng hợp sự tiến hóa định lượng của tầng phát hiện & đếm nguyên liệu qua các thế hệ, bao gồm cả thử nghiệm mở rộng lên `61` lớp (`24` lớp rau/gia vị phụ mới) đã bị chặn lại bởi cổng kiểm định:

| Thế hệ mô hình | Số tham số | Số lớp hoạt động | $\text{mAP}_{50}$ (Val) | $\text{mAP}_{50:95}$ (Val) | Precision / Recall | Macro-$F_{0.5}$ | Sai số đếm MAE (↓) | Phán quyết triển khai |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---|
| **Đối chứng âm (Trọng số ngẫu nhiên)** | 2,40M | 0 / 13 | 0,0001 | 0,0000 | 0,000 / 0,000 | 0,0000 | 3,840 | Đối chứng kiểm định đường ống |
| **Thế hệ 1 (`YOLO26n`, gốc)** | 2,40M | 13 / 13 | 0,4140 | 0,2680 | 0,542 / 0,418 | — | 1,670 | Bản sơ bộ, thiếu 7 lớp rau/thịt Việt |
| **Thế hệ 2 (`YOLO26s`, mở rộng)** | 9,52M | 30 / 30 | 0,5140 | 0,3955 | 0,511 / 0,489 | — | 1,620 | Vẫn nhận nhầm đồ chín & đếm gộp |
| **Thế hệ 5b (`YOLO26s` + Mẫu âm + $F_{0.5}$ + Zoom)** | **9,52M** | **36 / 37** | **0,5804** | **0,4283** | **0,668 / 0,560** | **0,6512** | **0,5684** | **ĐẠT — Bản chạy thực tế** |
| **Thử nghiệm 61 lớp (`YOLO26s` + 24 lớp mới)** | 9,54M | 39 / 61 *(cốt lõi: 27/37)* | — | Suy giảm ($\text{CI dưới} = -0,0166$) | Recall rau lá thưa = 0,00 | — | 0,7730 | **BÁC BỎ (Trượt cổng tinh gọn & TOST)** |

**Phân tích bài học bác bỏ bản 61 lớp**: Khi cố nhồi thêm 24 lớp thực phẩm ít mẫu vào cùng một đầu phát hiện `9,5M` tham số ở vòng 12 epoch, hiện tượng loãng gradient và cạnh tranh nhãn làm số lớp cốt lõi đạt chuẩn rớt từ `36/37` xuống chỉ còn `27/37` (ngay cả lớp thiết yếu như *rau muống* bị tắt về recall `0,0` trên tập rau lá thưa, và chỉ `12/24` lớp mới hoạt động), biên dưới khoảng tin cậy bootstrap trên tập ngoại lai rơi xuống $-0,01655 < -0,015$ và sai số đếm MAE tăng ngược từ $0,5684$ lên $0,7730$. Việc kiên quyết bác bỏ bản 61 lớp chứng minh giá trị thực tiễn của cổng kiểm định đặt trước. Ở bản `5b` được giữ lại, các nhóm nguyên liệu chính đạt độ chính xác rất cao tại ngưỡng $F_{0.5}$ đã chọn: *thịt lợn* ($P = 95,7\%, F_{0.5} = 0,846$), *thịt bò* ($P = 93,8\%, F_{0.5} = 0,888$), *thịt gà* ($P = 92,4\%, F_{0.5} = 0,890$).

Ở hai nhánh phân loại tinh đi kèm, các kết quả kiểm định độc lập đều xác nhận giả thuyết $H_1$:
- **Phân loài nấm an toàn** (Hình 3b): `ConvNeXt-Atto` đạt `Val Macro-F1 = 0,7921` (nhỉnh hơn `EfficientNet-B0` `0,7914` và vượt xa `MobileNetV3-Large` `0,7611` dù dung lượng nhỏ hơn $23\%$ và tốn ít hơn một nửa VRAM). Trên tập `Test` độc lập ($n = 544$), mô hình đạt $\text{Top-1} = 81,62\%$, $\text{Culinary Macro-F1} = 0,7846$, sai số hiệu chuẩn $\text{ECE} = 0,0219$ (khớp tuyệt đối $100\%$ nhãn argmax giữa PyTorch và ONNX), **chặn an toàn $98,73\%$ mẫu nấm lạ** (chỉ lọt `1/79` mẫu trước cổng hậu kiểm), đạt độ chính xác chọn lọc $90,67\%$ trên các mẫu được phép gán tên với độ trễ CPU 2 luồng $p_{50} = 6,45\text{ ms}$, $p_{95} = 7,72\text{ ms}$.
- **Đánh giá độ tươi nông sản** (Bảng 2): Trên tập `Test` không trùng cụm D8 ($n = 6.843$), `ConvNeXt-Atto CORAL v2` giảm một nửa sai số bậc so với Pha 1 ($\text{MAE bậc}: 0,0146 \rightarrow 0,0072$) và giảm hơn một bậc độ lớn sai số so với các thế hệ v1, với độ trễ CPU 2 luồng $p_{50} = 8,65\text{ ms}$, $p_{95} = 11,39\text{ ms}$ và diện tích dưới đường cong rủi ro – độ phủ $\text{AURC} = 0,00168$ (CI 95% $[0,00072; 0,00291]$).

| Mô hình độ tươi | Quy mô kiểm định (Cụm D8 độc lập) | Accuracy (%) | Macro-F1 | Trọng số bậc hai QWK | MAE bậc (↓) | ECE (↓) | Brier Score (↓) |
|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **RBF-SVM (81 đặc trưng HSV+LBP+GLCM + Temp. Scaling)** | v1 ($9.182$ ảnh, $2.366$ cụm) | — | 0,7656 | 0,8373 | — | 0,0137 *(thô: 0,0812)* | 0,2582 |
| **MobileNetV3-Small (Phân loại phẳng + Temp. Scaling)** | v1 ($9.182$ ảnh, $2.366$ cụm) | — | 0,8284 | 0,8984 | — | 0,0184 *(thô: 0,0945)* | 0,1895 |
| **MobileNetV3-Small (Đối chứng trên kho mở rộng v2)** | Test v2 ($n = 6.843$, 0 trùng cụm) | 99,44 | — | 0,9885 | — | — | — |
| **ConvNeXt-Atto CORAL (Pha 1 — Cân bằng miền)** | Test v2 ($n = 6.843$, 0 trùng cụm) | 99,11 | 0,9765 | 0,9866 | 0,0146 | 0,0214 | 0,0305 |
| **ConvNeXt-Atto CORAL v2 (Pha 2 — Triển khai)** | **Test v2 ($n = 6.843$, 0 trùng cụm)** | **99,62** | **0,9952** | **0,9928** | **0,0072** | **0,0176** | **0,0171** |

---

## 3. Cụm 2: Nhận diện Món ăn Đóng/Mở, Tách Bát/Đĩa Nhiều món và Ước lượng Calo – Dinh dưỡng Đa nhiệm

### 3.1 Điểm gãy của phương pháp tra cứu cứng và thiết kế dữ liệu đa nguồn có mỏ neo vật lý

Trong các ứng dụng nhật ký ăn uống phổ thông, ước lượng calo từ ảnh thường đi theo lối tắt hai bước: dùng một mạng phân loại ảnh gán nhãn tên món ăn, sau đó tra cứu năng lượng của một khẩu phần trung bình trong cơ sở dữ liệu. Khi kiểm thử nghiêm ngặt cách tiếp cận này trên dữ liệu thực tế, nhóm ghi nhận ba điểm gãy lớn:

1. **Sụp đổ trên khẩu phần tự do và đĩa ăn ghép nhiều thành phần**: Trên tập kiểm định mù `160` đĩa ăn chụp bằng điện thoại chưa từng xuất hiện lúc huấn luyện (`MM-Food-100K unseen`), lối tắt phân loại rồi tra bảng cố định gây sai số lên tới **$\text{MAE} = 225,54\text{ kcal}$** ($\text{RMSE} = 313,45\text{ kcal}$, chỉ $31,25\%$ mẫu đạt dung sai $\pm 20\%$ và độ phủ thực tế của khoảng tin cậy $80\%$ rớt xuống $26,88\%$). Nguyên nhân là cùng một tên món nhưng lượng cơm, thịt hay nước sốt trên đĩa của từng người có thể chênh nhau gấp hai đến ba lần.
2. **Bế tắc trước không gian món ăn mở**: Một bộ phân loại đóng `131` hay `310` lớp dù chính xác đến đâu cũng sẽ gán ép một món địa phương lạ vào lớp gần nhất nếu không có không gian biểu diễn ngữ nghĩa mở và cơ chế định lượng độ mơ hồ để hỏi lại người dùng.
3. **Hiện tượng "mù đĩa dẹt" của bộ phát hiện vật thể tổng quát**: Khi người dùng chụp toàn cảnh mâm cơm gia đình có 3–4 bát/đĩa, cần tách riêng từng vật chứa thức ăn trước khi phân loại. Tuy nhiên, khi chạy thử mô hình `D-FINE Nano` huấn luyện sẵn trên tập COCO tiêu chuẩn (vốn chỉ có lớp *cái bát - bowl* và *cái cốc - cup*, không có khái niệm đĩa ăn phẳng *dish plate*), mô hình đạt **$\text{AP}_{50} = 0,000$ trên lớp đĩa ăn** và bắt nhầm hàng chục mảnh thức ăn lẻ trên mặt mâm (ví dụ `25` khung nhiễu trên một ảnh mâm cơm Việt, `18` khung trên một tô bún trộn).

Để khắc phục đồng thời cả ba điểm gãy mà không cần máy quét chiều sâu chuyên dụng trên điện thoại người dùng, nhóm thiết kế chiến lược **huấn luyện đa nhiệm có mặt nạ đạo hàm (Masked-Loss Multi-Source Training)** kết hợp năm nguồn dữ liệu bổ trợ lẫn nhau (loại trừ tuyệt đối toàn bộ ảnh minh họa giao diện ứng dụng để đảm bảo không rò rỉ):
- **Mỏ neo cân đo vật lý (`Nutrition5k` — Thames et al., 2021)**: Các đĩa ăn được cân khối lượng thực tế đến từng gam và phân tích chuẩn xác `[kcal, khối lượng (g), chất béo (g), tinh bột (g), chất đạm (g)]`. Để các nguồn dữ liệu lớn hơn không kéo trôi phép đo vật lý, tập train của `Nutrition5k` được **nhân lặp trọng số lấy mẫu $4\times$** trong mỗi epoch; tập kiểm thử sạch `test_clean` ($n = 458$, đã loại bỏ các bản ghi lỗi cảm biến cân) được đóng băng hoàn toàn.
- **Nguồn học hình học khẩu phần và độ phức tạp mâm (`UECFoodPixComplete` — `10.000` ảnh món Á có mặt nạ phân vùng pixel; `FoodSeg103` — `7.118` ảnh mặt nạ đa nguyên liệu)**: Cung cấp nhãn giám sát trực tiếp cho hai đầu ra hình học gồm **tỉ lệ diện tích thức ăn phủ khung hình** (`food_area_ratio` $\in [0, 1]$) và **điểm phức tạp đa món** (`multi_dish_score` $\in [0, 1]$, đo độ phân tán không gian của các cụm thực phẩm tách rời).
- **Nguồn đa dạng hóa góc chụp điện thoại & ẩm thực Việt Nam (`MM-Food-100K` + `VNFood-103` & món bún/mì/cơm nhà Việt — hơn `3.500` mẫu)**: Neo đặc trưng thị giác vào màu sắc nước dùng, rau thơm, bún, phở và món kho Việt Nam đối chiếu với kho `569` công thức chuẩn hóa EuroFIR / Viện Dinh dưỡng (FCT 2007).

### 3.2 Kiến trúc, Quy trình huấn luyện và Cơ chế hợp nhất ước lượng

```mermaid
flowchart TD
  subgraph TRAIN2["HUẤN LUYỆN CHUYÊN BIỆT KHÔNG PHÁ VỠ TẬP ĐÓNG"]
    S1["Pha 1: Huấn luyện SigLIP2 ViT-B/16<br/>trên 310 lớp món ăn tập đóng"] --> S2["Pha 2: Đóng băng toàn bộ 96M tham số gốc<br/>(độ lệch logit = 0,0) -> Học bộ chiếu Residual MLP<br/>khớp 1.220 nguyên mẫu văn bản 768 chiều"]
    M_DATA["Nutrition5k (×4) + 17.118 mặt nạ pixel<br/>+ MM-Food + 3.500 món Việt"] --> M_TR["ConvNeXt-Tiny đa nhiệm 7 đầu ra<br/>Mặt nạ SmoothL1 (β=0,45) trên Z-score<br/>AdamW (lr=3,5e-4..4e-4), Cosine 20 epoch"]
    LVIS["2.600 ảnh LVIS 3 lớp dụng cụ ăn"] --> P_TR["Tinh chỉnh D-FINE Nano (640×640)<br/>Khôi phục lớp đĩa dẹt (AP50: 0,0 -> 0,427)"]
  end

  subgraph SERVE2["LUỒNG SUY LUẬN HỢP NHẤT THỜI GIAN THỰC"]
    IN["Ảnh bữa ăn (xoay EXIF, chuẩn hóa RGB)"] --> RUN_C["ConvNeXt-Tiny v3 (224×224)<br/>Dự đoán thị giác 5 chỉ số dinh dưỡng<br/>+ diện tích món + điểm nhiều món"]
    IN --> RUN_D["SigLIP2 Dual-Head (224×224)<br/>Logits 310 lớp + Nhúng mở 768 chiều<br/>Tập ứng viên RAPS (τ=0,95) + Cổng OOD"]
    RUN_C -- "Điểm nhiều món ≥ ngưỡng" --> RUN_P["D-FINE Nano cắt tối đa 4 bát/đĩa chính<br/>-> Phân loại riêng từng món trên mâm"]
    RUN_P --> FUSION["Hợp nhất M2: Cân bằng hồi quy thị giác<br/>và định mức khẩu phần chuẩn Viện Dinh dưỡng<br/>-> Kcal ± CI 80%, Gam, Đạm/Bột/Béo/Xơ, Hạng A-D"]
    RUN_C --> FUSION
    RUN_D --> FUSION
  end
```

#### (a) Nhận diện món ăn hai đầu ra bảo toàn tập đóng (`SigLIP2 ViT-B/16 Dual-Head` — `96.076.346` + `936.960` tham số)
Mô hình sử dụng thân mạng `SigLIP2 ViT-B/16` (`224×224` cắt tâm, `366,66 MB` ONNX). Để mở rộng khả năng nhận diện từ `310` lớp đóng sang `1.220` món ăn Việt Nam và quốc tế mà không phải huấn luyện lại từ đầu hay làm trôi biên quyết định đã ổn định, nhóm đóng băng tuyệt đối toàn bộ thân mạng cùng ma trận phân loại `310` lớp (kiểm chứng số học đạt `max_logits_abs_diff = 0,0` và sai số chuẩn hóa nhúng $1,79 \times 10^{-7}$), sau đó gắn nhánh chiếu **Residual MLP** học ánh xạ vector đặc trưng ảnh sang không gian nhúng văn bản chuẩn hóa $L_2$ (`768` chiều) của `1.220` nguyên mẫu tên/mô tả món ăn (`1,67 MB` lưu dạng `float16`).

Trên đầu phân loại, xác suất được hiệu chuẩn bằng nhiệt độ $T = 0,795$ và đưa qua thuật toán dự đoán bảo toàn độ phủ **Regularized Adaptive Prediction Sets — RAPS** (Angelopoulos et al., 2021) với mức phủ mục tiêu $\tau = 0,95$, bậc phạt $k_{\text{reg}} = 3$, hệ số phạt $\lambda = 0,01$. Khi ảnh chụp góc khuất hoặc hai món rất giống nhau (*bún bò* và *bánh canh*, biên cách biệt hai lớp đầu `< 0,15` hoặc độ tự tin `< 0,42`), RAPS tự động trả về tập 2–3 ứng viên gọn nhất để giao diện hỏi lại người dùng một chạm thay vì áp đặt kết quả sai; đồng thời cổng ngoài miền kép (`năng lượng <= -6,8` và `logit cực đại >= 5,2`) chặn các ảnh không phải đồ ăn.

#### (b) Hồi quy dinh dưỡng đa nhiệm 7 đầu ra (`ConvNeXt-Tiny v3` — `27.825.538` tham số) và Tách bát/đĩa có điều kiện (`D-FINE Nano` — `3.727.017` tham số)
Mạng `ConvNeXt-Tiny` (tiền huấn luyện ImageNet-22k tinh chỉnh 1k, `106,24 MB` ONNX, `dropout = 0,2`, đầu vào `letterbox 224×224` với phép chuẩn hóa nướng trực tiếp vào đồ thị ONNX) dự đoán đồng thời vector 7 chiều đã chuẩn hóa Z-score theo trung bình và độ lệch chuẩn của `Nutrition5k`. Hàm mất mát **`SmoothL1` ($\beta = 0,45$)** được nhân với mặt nạ nhị phân $\mathbf{m}_i \in \{0, 1\}^7$ của từng mẫu để chỉ cập nhật trọng số trên các thành phần có nhãn thật. Mạng được huấn luyện bằng `AdamW` ($\text{lr} \in [3,5 \times 10^{-4}; 4,0 \times 10^{-4}]$, `weight_decay` $= 10^{-4}$), lịch `CosineAnnealingLR` (`20` epoch, $\eta_{\min} = 0,05 \cdot \text{lr}$), `batch = 48` và đạt điểm dừng tối ưu tại **epoch 14** (`1.402,9` giây).

Đầu ra thứ 7 (`multi_dish_score`) đóng vai trò công tắc tiết kiệm tài nguyên: với ảnh chụp 1 bát/đĩa thông thường, hệ thống **bỏ qua hoàn toàn** bộ phát hiện vật chứa; chỉ khi `multi_dish_score` vượt ngưỡng mâm nhiều món, hệ thống mới gọi `D-FINE Nano` (`14,66 MB` ONNX, `640×640`, tinh chỉnh trên `2.600` ảnh LVIS 3 lớp `đĩa ăn / bát / cốc`, ngưỡng `conf = 0,35`, `NMS IoU = 0,60`) để cắt tối đa 4 bát/đĩa chính đem phân loại riêng. Cuối cùng, tầng **Hợp nhất M2** kết hợp ước lượng thị giác từ `ConvNeXt-Tiny` với vector dinh dưỡng theo khẩu phần của món nhận diện được trong kho tri thức (điều chỉnh mềm theo biên độ bất đồng giữa thị giác và định mức chuẩn), sau đó tính điểm cân bằng dinh dưỡng `0–100` (xếp hạng `A–D` dựa trên mật độ đạm, mật độ chất xơ trên mỗi $100\text{ kcal}$ và tỉ lệ năng lượng từ chất béo).

### 3.3 Kết quả kiểm định mù, Ablation và Bác bỏ biến thể chưng cất độ sâu 3D

![Kết quả hồi quy dinh dưỡng trên Nutrition5k và hợp nhất trên đĩa tự do so với món Việt chuẩn](fig/m7_cluster2_calorie_fusion.png)

*Hình 2. (a) Sai số năng lượng và khối lượng trên tập đĩa ăn cân thực tế `Nutrition5k test_clean` ($n = 458$), minh họa lý do biến thể thế hệ 4 phức tạp hơn bị bác bỏ bởi cổng tinh gọn. (b) Hiệu quả của cơ chế Hợp nhất M2 khi giải quyết đồng thời đĩa ăn khẩu phần tự do chưa gặp ($n = 160$) và hai tập món Việt kiểm định mù ($n = 500$).*

![Căn chỉnh từ vựng mở 1.220 món và lựa chọn kiến trúc phân loài nấm](fig/m7_cluster2_openvocab_mushroom.png)

*Hình 3. (a) Đóng góp của bộ chiếu `Residual MLP` khi căn chỉnh không gian từ vựng mở `1.220` món trên `1.200` ảnh kiểm thử món Việt. (b) So sánh ba kiến trúc phân loài nấm và kết quả kiểm định cổng an toàn bất đối xứng.*

Các kết quả định lượng chủ chốt của Cụm 2 được tổng kết qua ba khía cạnh:

1. **Hồi quy dinh dưỡng vật lý trên `Nutrition5k test_clean` ($n = 458$, Bảng 3) và Cổng tinh gọn bác bỏ thế hệ 4**:
   `ConvNeXt-Tiny v3` giảm $72,0\%$ sai số năng lượng và $75,7\%$ sai số khối lượng so với baseline trung vị mẫu, đồng thời vượt rõ `MobileNetV3-Large` (`46,95` so với `52,39 kcal`; `28,45` so với `32,26 g`) với độ trễ suy luận ONNX 2 luồng CPU chỉ $p_{50} = 42,25\text{ ms}$, $p_{95} = 44,30\text{ ms}$.
   *Bài học tinh gọn đáng chú ý*: Nhóm đã xây dựng tiếp một biến thể **thế hệ 4** phức tạp hơn nhiều — bổ sung nhánh giáo viên ước lượng độ sâu 3D (`MiDaS_small`), đầu phân loại đa nhãn `103` nguyên liệu và hàm phạt vật lý Atwater ($\text{kcal} \approx 4P + 4C + 9F$), huấn luyện 2 pha `18 + 8` epoch. Tuy nhiên, trên tập `test_clean` đóng băng, thế hệ 4 lại cho sai số cao hơn thế hệ 3 ở cả năng lượng ($\text{MAE} = 49,15\text{ kcal}$, chênh lệch bootstrap ghép cặp $+2,14\text{ kcal}$, CI 95% $[-0,63; +5,01]$, tỷ lệ đạt biên $\pm 20\%$ tụt từ $65,13\%$ xuống $60,26\%$) lẫn khối lượng ($32,24\text{ g}$ so với $28,45\text{ g}$). Nguyên nhân là độ sâu đơn ảnh ước lượng từ mạng ngoại lai chứa nhiễu hình học trên mặt phẳng thức ăn lỏng/xốp, làm lệch gradient của đầu khối lượng thật. Thế hệ 4 lập tức bị **bác bỏ**, giữ `v3` làm mô hình chính thức.

| Chỉ tiêu đầu ra trên `Nutrition5k test_clean` ($n = 458$) | Baseline Trung vị mẫu (MAE / $R^2$) | MobileNetV3-Large (MAE) | **ConvNeXt-Tiny v3 — Triển khai (MAE / RMSE / $R^2$)** | Tỷ lệ trong biên $\pm 20\%$ (`v3`) | Biến thể v4 + Độ sâu 3D *(Bác bỏ)* |
|:---|:---:|:---:|:---:|:---:|:---:|
| **Năng lượng (`kcal`)** | 167,71 / $-0,078$ | 52,39 | **46,95 / 75,26 / 0,8736** *(MAPE: 19,33%)* | **65,13%** *(Baseline: 17,69%)* | 49,15 *(Within-20%: 60,26%)* |
| **Khối lượng khẩu phần (`g`)** | 117,21 / $-0,038$ | 32,26 | **28,45 / 44,53 / 0,9167** *(MAPE: 16,39%)* | **75,93%** *(Baseline: 18,86%)* | 32,24 |
| **Chất đạm (`g`)** | 14,49 / $-0,136$ | — | **4,24 / 7,79 / 0,8357** | **58,39%** *(Baseline: 15,77%)* | — |
| **Tinh bột (`g`)** | 13,65 / $-0,079$ | — | **5,18 / 8,52 / 0,7685** | **52,02%** *(Baseline: 18,21%)* | — |
| **Chất béo (`g`)** | 10,10 / $-0,098$ | — | **3,46 / 5,50 / 0,8460** | **53,27%** *(Baseline: 19,93%)* | — |

2. **Nhận diện món ăn đóng/mở và Hiệu quả Hợp nhất M2 qua các miền dữ liệu (Bảng 4)**:
   - Ở bài toán căn chỉnh từ vựng mở trên `1.200` ảnh món Việt (`Hình 3a`), nếu lấy trực tiếp đặc trưng thô chưa qua cầu nối thì độ tương đồng cosine chỉ đạt $0,1254$ ($\text{Top-1} = 16,17\%$); bộ chiếu `Residual MLP` kéo độ tương đồng cosine lên **$0,9117$**, nâng $\text{Top-1}$ lên **$49,92\%$**, $\text{Top-5} = 77,67\%$ và $\text{MRR} = 0,6218$ (vượt cả mô hình giáo viên zero-shot $37,58\%$ và bộ chiếu Token $42,75\%$), trong khi độ trễ CPU 2 luồng hầu như không đổi ($p_{50} = 130,74\text{ ms}$ so với bản đơn đầu $132,05\text{ ms}$).
   - Ở bài toán tách bát/đĩa mâm cơm, bản tinh chỉnh `D-FINE Nano` FP32 nâng $\text{AP}_{50}$ trên tập kiểm định LVIS 3 lớp ($n = 420$) từ $0,3708$ lên **$0,5185$** ($\text{AP}_{50:95} = 0,4136$), trong đó khôi phục hoàn toàn lớp đĩa dẹt từ $0,0000$ lên $0,4266$ (*bát*: $0,5138$; *cốc*: $0,6151$) và triệt tiêu hiện tượng bắt nhầm mảnh thức ăn lẻ trên ảnh mâm cơm Việt (từ `25` khung nhiễu xuống đúng `9` bát/đĩa/cốc thực tế).
   - Khi ghép toàn chuỗi trong **Hợp nhất M2** (Bảng 4), hệ thống đạt $\text{Top-1} = 94,4\%$ ($\text{Top-3} = 98,4\%$, kích cỡ tập RAPS trung bình chỉ $1,71$ ứng viên) trên `Hoagmin VN` và $\text{Top-1} = 92,4\%$ ($\text{Top-3} = 96,8\%$, RAPS $2,12$ ứng viên) trên `VNFood-103`. Quan trọng hơn cả, trên đĩa tự chọn chưa gặp `MM-Food-100K unseen` ($n = 160$), **Hợp nhất M2 cắt giảm $97,38\text{ kcal}$ sai số MAE so với tra bảng cố định** ($128,16$ so với $225,54\text{ kcal}$, CI 95% $[-126,39; -71,21]$) và khôi phục độ phủ của khoảng tin cậy $80\%$ từ $26,88\%$ lên **$77,50\%$**, đồng thời trên món Việt chuẩn vẫn giảm hơn $44\text{ kcal}$ sai số so với hồi quy thị giác thuần túy. Trên ảnh chụp điện thoại độ phân giải cao thực tế (`3024×4032`, ~1 MB), tổng thời gian xử lý toàn trình trên CPU đạt $p_{50} = 223,01\text{ ms}$ và $p_{95} = 245,46\text{ ms}$.

| Tập kiểm định mù (Không rò rỉ) | Số mẫu ($N$) | Chiến lược ước lượng | Kcal MAE (↓) | Kcal MAPE (%) | Trong biên $\pm 20\%$ (↑) | Độ phủ thực của CI 80% | Kiểm định Bootstrap ghép cặp (M2 so với đối chứng) |
|:---|:---:|:---|---:|---:|---:|---:|:---|
| **Đĩa tự chọn chưa gặp (`MM-Food unseen`)** | 160 | Chỉ tra bảng KB cố định | 225,54 | 37,61% | 31,25% | 26,88% | $\Delta = -97,38\text{ kcal}$, 95% CI $[-126,39; -71,21]$ |
| *(Tỷ lệ hỏi lại RAPS: 68,75%)* | 160 | Hồi quy thị giác thuần (`v3`) | 123,01 | 24,75% | 53,12% | 77,50% | $\Delta = +5,14\text{ kcal}$, 95% CI $[-0,64; +11,24]$ *(tương đương)* |
| | 160 | **Hợp nhất M2 (Triển khai)** | **128,16** | **25,71%** | **51,25%** | **77,50%** | **Thắng vượt trội tra bảng, ngang sàn thị giác** |
| **Món Việt mù 1 (`Hoagmin VN` — đối chiếu chuẩn KB\*)** | 250 | Hồi quy thị giác thuần (`v3`) | 55,26 | 12,48% | 81,60% | 94,00% | $\Delta = -43,73\text{ kcal}$, 95% CI $[-49,95; -38,18]$ |
| *(Top-1: 94,4%; Top-3: 98,4%; RAPS: 1,71)* | 250 | **Hợp nhất M2 (Triển khai)** | **11,53** | **2,68%** | **97,20%** | **99,60%** | Giữ sát định mức chuẩn KB ($5,20\text{ kcal}$) |
| **Món Việt mù 2 (`VNFood-103` — đối chiếu chuẩn KB\*)** | 250 | Hồi quy thị giác thuần (`v3`) | 55,64 | 16,56% | 71,60% | 90,80% | $\Delta = -44,31\text{ kcal}$, 95% CI $[-50,63; -38,53]$ |
| *(Top-1: 92,4%; Top-3: 96,8%; RAPS: 2,12)* | 250 | **Hợp nhất M2 (Triển khai)** | **11,33** | **3,41%** | **96,80%** | **99,60%** | Giữ sát định mức chuẩn KB ($7,19\text{ kcal}$) |

*\*Ghi chú minh bạch phương pháp luận: Trên hai tập ảnh món Việt công khai không có số cân gam thực tế từng bát, nhãn năng lượng tham chiếu được lấy từ định mức 1 khẩu phần vừa chuẩn hóa trong kho tri thức (proxy evaluation), do đó phép đo phản ánh độ chính xác nhận diện món và tính ổn định khi pha trộn với đầu thị giác, không thay thế phép đo cân vật lý ở Bảng 3.*

---

## 4. Cụm 3: Chuyển giao Tri thức từ Dữ liệu Phương Tây sang Bếp Việt — Khuyến nghị Khẩu vị, Thay thế Nguyên liệu & Tối ưu Mâm Cơm 3 Món

### 4.1 Thách thức lệch miền từ `Food.com` sang gian bếp Việt và chiến lược giải quyết

Khi xây dựng tầng trí tuệ ra quyết định thực đơn cho **569 công thức món Việt**, rào cản lớn nhất là **hiện tượng khởi động lạnh toàn phần ở cấp độ hệ thống**: ứng dụng mới triển khai chưa có hàng trăm nghìn lượt lịch sử người Việt chấm điểm món ăn, trong khi kho dữ liệu công khai lớn nhất là `Food.com` (`1.132.367` tương tác thô, `231.637` công thức với `14.942` chuỗi nguyên liệu tiếng Anh) lại hoàn toàn thuộc văn hóa ẩm thực Bắc Mỹ. Nếu áp dụng máy móc các mô hình huấn luyện từ `Food.com`, hệ thống vấp phải ba thất bại cụ thể:

1. *Sụp đổ trên món mới (Cold-item collapse)*: Mọi mô hình lọc cộng tác thuần định danh học trên `Food.com` đều cho điểm bằng $0$ hoặc ngẫu nhiên trên `569` món Việt chưa có lịch sử tương tác.
2. *Hiện tượng tiếng Anh nuốt chửng nguyên liệu bản địa khi học nhúng từ*: Khi trộn trực tiếp `231.637` danh sách nguyên liệu `Food.com` với kho công thức Việt để học vector `Word2Vec`, tần suất xuất hiện áp đảo của tiếng Anh khiến $34,4\%$ nguyên liệu trong tập phát triển Việt Nam không vượt qua ngưỡng tần suất tối thiểu hoặc bị kéo lệch ngữ cảnh ($\text{MRR}$ chỉ đạt $0,411$). Nghiêm trọng hơn, mô hình đồng xuất hiện đơn thuần dễ nhầm lẫn giữa hai nguyên liệu *hay nấu chung với nhau* (như thịt bò và hành tây — bổ trợ) với hai nguyên liệu *có thể thay cho nhau* (như thịt bò và thịt lợn nạc — tương đương vai trò).
3. *Xung đột giữa chiều lòng khẩu vị và giải cứu đồ sắp hỏng trên mâm 3 món*: Nếu chỉ chọn 3 món có điểm khẩu vị cao nhất, mâm cơm thường bỏ quên các nguyên liệu đang ở mức *Dùng ngay* từ Cụm 1, dễ vượt ngân sách calo và có thể dùng trùng vượt quá lượng thịt/rau thực có trong tủ.

Nhóm giải quyết bài toán lệch miền này bằng chiến lược ba bước: (i) dùng `Food.com` dưới giao thức chia cắt thời gian nghiêm ngặt để **kiểm chứng quy luật thuật toán** giữa miền ấm và miền lạnh, từ đó thiết kế kiến trúc xếp hạng lai có cơ chế *fold-in* tức thì cho `569` món Việt; (ii) **ánh xạ song ngữ kết hợp nhân lặp ngữ cảnh món Việt $10\times$ và lai ghép vector vi chất dinh dưỡng** cho bài toán thay thế nguyên liệu; (iii) giải bài toán **tối ưu tổ hợp đa mục tiêu Pareto kết hợp quy hoạch ràng buộc `CP-SAT`** cho mâm cơm Mặn – Rau – Canh.

```mermaid
flowchart LR
  subgraph BRIDGE["CHUYỂN HÓA DỮ LIỆU PHƯƠNG TÂY SANG BẾP VIỆT"]
    FC["Food.com<br/>529k tương tác 5-core<br/>231.637 công thức Âu-Mỹ"] -- "Kiểm chứng quy luật<br/>cắt thời gian toàn cục" --> LAW["Quy luật: Nhân tố ẩn mạnh ở miền ấm,<br/>Đặc trưng nội dung cứu miền lạnh"]
    FC -- "Ánh xạ từ đồng nghĩa Anh-Việt<br/>+ Nhân lặp món Việt 10 lần" --> W2V["Skip-gram 100 chiều<br/>Cửa sổ 43, 10 mẫu âm, 10 epoch"]
    NUT["Vi chất Viện Dinh dưỡng<br/>FCT 2007 & USDA + PMI"] --> HYB_SUB["Vector thay thế lai ghép<br/>0,60·W2V + 0,35·Vi chất + 0,05·PMI"]
    W2V --> HYB_SUB
  end

  subgraph TRAY["TỐI ƯU MÂM CƠM 3 MÓN & LỊCH BẾP"]
    LAW --> RANK_VN["Hybrid Factor Ranker (569 món Việt)<br/>0,50·BPR + 0,30·MF + 0,15·Nội dung + 0,05·Phổ biến<br/>Cập nhật người dùng mới bằng nghiệm đóng Ridge"]
    RANK_VN -- "Top-20 mỗi khe<br/>(Mặn, Rau, Canh)" --> PARETO["Tổ hợp mâm trên tồn kho dùng chung<br/>Điểm gối Pareto (α=16; β=2; γ=1)<br/>+ Khẩu phần cơm 0,5..3,0 bát"]
    HYB_SUB -- "Dự phòng sau bảng<br/>650 cặp chuyên gia" --> PARETO
    PARETO --> CPSAT["Bộ giải ràng buộc OR-Tools CP-SAT<br/>Lập lịch thao tác nấu song song 1-3 bếp<br/>(Độ trễ giải p95 = 5,51 ms)"]
  end
```

### 4.2 Phương pháp, Quy trình huấn luyện và Kết quả thực nghiệm Cụm 3

#### (a) Khuyến nghị khẩu vị: Từ kiểm định thời gian toàn cục trên `Food.com` đến bộ xếp hạng lai cho `569` món Việt
Để tránh bẫy rò rỉ tương tác tương lai phổ biến khi chia ngẫu nhiên (Meng et al., 2020), tập `Food.com` sau khi lọc `5-core` (`16.043` người dùng, `37.851` món, `529.087` tương tác, mật độ $0,082\%$) được cắt theo hai mốc thời gian toàn cục cố định: tập huấn luyện trước ngày `24/06/2010` ($80\%$ dữ liệu), tập phát triển trong đoạn `[24/06/2010; 01/04/2012)` (`6.206` người dùng) và tập kiểm thử từ `01/04/2012` trở đi, đánh giá trên toàn bộ danh mục `37.851` món (không lấy mẫu âm rút gọn theo khuyến nghị của Krichene & Rendle, 2020).

![Kết quả NDCG@10 trên tập kiểm thử thời gian toàn cục Food.com](fig/foodcom_test_ndcg.png)

*Hình 4. So sánh các họ thuật toán khuyến nghị trên tập kiểm thử thời gian toàn cục `Food.com` (đánh giá toàn danh mục `37.851` món).*

| Mô hình trên `Food.com` (Cắt thời gian toàn cục) | Cấu hình siêu tham số tối ưu trên tập Val | $\text{NDCG@10}$ (Miền ấm) | $\text{Recall@10}$ (Miền ấm) | $\text{HitRate@10}$ (Miền ấm) | $\text{NDCG@10}$ (Món mới lạnh, $n=599$) |
|:---|:---|:---:|:---:|:---:|:---:|
| **Ngẫu nhiên (Đối chứng âm)** | — | 0,00041 | 0,00082 | 0,00215 | 0,00038 |
| **ItemKNN (Láng giềng đồng xuất hiện)** | $k = 2.000$, hệ số co rút $\text{shrink} = 1.000$ | 0,01421 | 0,03105 | 0,07845 | 0,00000 |
| **iALS (Phân rã ma trận ngầm)** | Nhân tố ẩn chuẩn hóa luân phiên | 0,01512 | 0,03340 | 0,08210 | 0,00000 |
| **BPR-MF (Tối ưu thứ tự cặp)** | Chiều ẩn $d = 16$, $\text{lr} = 0,05$, $\lambda = 10^{-5}$, `10` epoch | 0,01605 | 0,03512 | 0,08560 | 0,00000 |
| **LightFM WARP (Nhân tử lai nội dung)** | `1.882` đặc trưng nguyên liệu/thẻ ($\text{min\_count} = 20$) | 0,01684 | 0,03690 | 0,08890 | **0,00512** |
| **MostPop (Phổ biến toàn cục)** | Đếm tần suất tập huấn luyện | 0,01738 | 0,03814 | 0,09122 | 0,00000 |
| **$\text{EASE}^R$ (Tự mã hóa tuyến tính đóng)** | Hệ số chính quy $\lambda = 30.000$, tối đa `20.000` món | **0,01773** | **0,03920** | **0,09350** | 0,00000 |

Kết quả Bảng 5 chỉ ra quy luật hai mặt rất rõ: trên miền ấm, các mô hình ma trận đồng xuất hiện và thứ tự cặp ($\text{EASE}^R$, $\text{BPR-MF}$) nắm bắt tương tác cộng tác hiệu quả, nhưng trên `599` món mới xuất hiện sau mốc cắt thời gian, mọi mô hình không có đặc trưng nội dung đều rơi về đúng `0,00000` — chỉ `LightFM` có nhánh nội dung giữ được khả năng phân biệt ($\text{NDCG@10} = 0,00512$, gấp $13,5\times$ ngẫu nhiên).

Từ quy luật này, mô hình xếp hạng triển khai cho **`569` món Việt** (`157.059` tham số số học, `816,6 KB`) được thiết kế dưới dạng **tổ hợp tuyến tính chuẩn hóa Z-score của bốn nguồn tín hiệu** kết hợp cập nhật tức thì:
1. *Phân rã ma trận có thiên lệch (`Biased MF`, chiều ẩn $k = 8$)* và *Thứ tự cặp (`BPR`, $k = 8$)*: Khi một người dùng mới vừa chọn danh sách các món Việt yêu thích lúc đăng ký, hệ thống không cần huấn luyện lại mà giải trực tiếp **nghiệm đóng hồi quy Ridge** ($\lambda \ge 10^{-3}$) để suy ra vector sở thích cá nhân $\mathbf{p}_u$ trong dưới $0,2\text{ ms}$;
2. *Tương đồng Cosine nội dung (`256` đặc trưng)*: Mã hóa nguyên liệu chính (trọng số `1,0`, loại bỏ gia vị nền để tránh nhiễu), phương pháp chế biến (`1,0`) và nhãn món (`0,5`), đảm bảo mọi món mới thêm vào kho đều có điểm hợp lý ngay lập tức;
3. *Độ phổ biến co rút (`ShrunkMean`)* cùng nhánh cộng trộn phản hồi thực tế khi người dùng thích/nấu/đổi món (`trọng số cá nhân = 0,25`, hệ số co rút $k = 5,0$).
Trọng số pha trộn chọn qua kiểm định chéo 3-fold đồng thời trên hai chế độ người dùng ấm và người dùng mới lạnh là $w_{\text{BPR}} = 0,50$, $w_{\text{MF}} = 0,30$, $w_{\text{Nội dung}} = 0,15$, $w_{\text{Phổ biến}} = 0,05$ (đạt $\text{NDCG@5}$ kiểm định đường ống `0,7535` ở miền ấm và `0,7256` ở người dùng lạnh trên tập kiểm thử đường ống `90` người dùng mô phỏng / `3.316` lượt đánh giá; xem thảo luận minh bạch tại Mục 6). Điểm thô $\hat{s}(u, r)$ được đổi sang phân vị cá nhân $\hat{s}'(u, r) \in [0, 1]$ riêng trong từng khe Mặn, Rau, Canh để đưa vào bộ ghép mâm.

#### (b) Học biểu diễn thay thế nguyên liệu: Cứu độ phủ tiếng Việt bằng nhân lặp ngữ cảnh và dung hợp vi chất
Để huấn luyện không gian nhúng nguyên liệu Việt mà vẫn tận dụng tri thức đồng xuất hiện ẩm thực từ `231.637` công thức `Food.com`, các nguyên liệu Việt được ánh xạ song ngữ sang từ đồng nghĩa chuẩn tiếng Anh (giữ token tiền tố bản địa riêng cho các nguyên liệu đặc trưng Việt Nam) và **nhân lặp toàn bộ câu công thức Việt Nam `10` lần** trước khi huấn luyện mô hình **`Skip-gram`** (`100` chiều chuẩn hóa $L_2$ khớp chỉ mục cơ sở dữ liệu vector, cửa sổ ngữ cảnh rộng bằng toàn bộ công thức dài nhất `window = 43` không co rút để mọi cặp nguyên liệu trong cùng món đều tương tác đối xứng, `min_count = 5`, `10` mẫu âm, `10` epoch).

Riêng thao tác nhân lặp `10` lần công thức Việt đã nâng tỷ lệ nguyên liệu có vector trên tập phát triển từ $65,6\%$ lên **$100\%$** và kéo $\text{MRR}$ từ $0,411$ vọt lên $0,584–0,601$. Tiếp đó, để khử lỗi nhầm nguyên liệu *đi kèm* thành nguyên liệu *thay thế* (ví dụ hai loại thịt có vai trò dinh dưỡng tương đương nhưng ít đứng chung trong một câu công thức), nhóm dung hợp chuẩn hóa min-max ba nguồn tín hiệu:

$$S_{\text{thay thế}}(a, b) = 0,60 \cdot \text{Cosine}_{\text{Skip-gram}}(a, b) + 0,35 \cdot \text{Cosine}_{\text{Vi chất FCT/USDA}}(a, b) + 0,05 \cdot \text{PMI}(a, b)$$

![So sánh mức độ đồng thuận với bảng chuyên gia của các phương pháp thay thế nguyên liệu](fig/substitution_agreement.png)

*Hình 5. Hiệu năng gợi ý nguyên liệu thay thế trên tập kiểm thử độc lập `75` nguyên liệu (lặp 5 hạt giống ngẫu nhiên).*

| Phương pháp biểu diễn thay thế (Kiểm thử độc lập 75 nguyên liệu) | Đồng thuận Top-1 | Đồng thuận Top-3 | Mean Reciprocal Rank (MRR) | Tỷ lệ truy vấn có câu trả lời |
|:---|:---:|:---:|:---:|:---:|
| **Ngẫu nhiên trong cùng nhóm thực phẩm (Đối chứng)** | 0,142 | 0,332 | 0,304 | 100,0% |
| **Đồng xuất hiện thông tin tương hỗ (PMI ngữ cảnh)** | 0,307 | 0,493 | 0,420 | 77,3% |
| **Láng giềng vi chất dinh dưỡng (kNN FCT 2007 / USDA)** | 0,280 | 0,480 | 0,434 | 97,3% |
| **Skip-gram + Lọc cứng bổ trợ ($\text{PPMI} \le 2,0$)** | 0,288 ± 0,012 | 0,464 ± 0,026 | 0,404 ± 0,009 | 100,0% |
| **Skip-gram đơn lẻ (Nhân lặp món Việt $10\times$)** | **0,389 ± 0,026** | 0,547 ± 0,009 | 0,522 ± 0,013 | 100,0% |
| **Dung hợp lai ghép 100 chiều (`0,60·W2V + 0,35·Vi chất + 0,05·PMI`)** | 0,387 ± 0,013 | **0,552 ± 0,020** | **0,527 ± 0,006** *(Dev: 0,714)* | **100,0%** |

Thử nghiệm lọc cứng các cặp hay đi kèm ($\text{PPMI} \le 2,0$) thực tế làm giảm mạnh $\text{MRR}$ từ $0,522$ xuống $0,404$ ($p_{\text{Holm}} = 0,007$), do trong các kho công thức lớn, hai nguyên liệu thay thế được cho nhau đôi khi cũng xuất hiện chung trong các biến thể món tổng hợp. Mô hình dung hợp `100` chiều (`56.000` tham số cho `560` nguyên liệu đủ tần suất trong danh mục mở rộng `1.114` nguyên liệu) đạt $\text{MRR}$ cao nhất trên cả tập phát triển ($0,714$) lẫn tập kiểm thử ($0,527$). Trong vận hành thực tế, hệ thống **ưu tiên tầng 1 là bảng tri thức chuyên gia `650` cặp có ngữ cảnh món** (khớp chính xác món > khe món > phương pháp nấu > chung), chỉ gọi không gian vector `100` chiều làm tầng dự phòng khi bảng tra chưa đủ ứng viên, và luôn áp bộ lọc cứng loại trừ mọi nguyên liệu vi phạm dị ứng hoặc chế độ ăn kiêng của tất cả người cùng ăn.

#### (c) Tối ưu tổ hợp mâm cơm 3 món cân bằng Pareto và Lập lịch nấu song song bằng `OR-Tools CP-SAT`
Từ tồn kho tủ lạnh hiện có, hệ thống lọc an toàn dị ứng và giữ `top-20` ứng viên điểm khẩu vị $\hat{s}'$ cao nhất ở mỗi khe (**Mặn – Rau – Canh**), sau đó tìm tổ hợp mâm $m$ kèm lượng cơm trắng $b \in [0,5; 3,0]$ bát trên **tồn kho dùng chung** (tổng lượng một nguyên liệu dùng qua cả 3 món không vượt quá lượng còn trong tủ) nhằm cực đại hóa hàm mục tiêu đa tiêu chí:

$$J(m, b) = \frac{1}{|m|}\sum_{r \in m} \hat{s}'(u, r) + \alpha \cdot U(m) - \beta \cdot \frac{|E(m, b) - E_{\text{mục tiêu}}|}{E_{\text{mục tiêu}}} - \gamma \cdot D(m)$$

trong đó $U(m)$ là tỷ lệ khối lượng nguyên liệu của mâm khai thác được đồ sắp hỏng từ Cụm 1, $E(m, b)$ là tổng năng lượng cả mâm tính kèm cơm, và $D(m)$ phạt sự lặp lại nhóm nguyên liệu chính hoặc phương pháp chế biến.

![Mặt biên Pareto giữa độ khẩn cấp giải cứu thực phẩm và suy hao khẩu vị khi ghép mâm](fig/composer_pareto.png)

*Hình 6. Mặt biên Pareto trên các kịch bản tủ lạnh tinh chỉnh, cho thấy hiện tượng bão hòa độ khẩn cấp từ mốc $\alpha = 16,0$.*

Quét lưới tham số trên `71` kịch bản tủ lạnh khả thi của tập tinh chỉnh phát hiện một đặc tính quan trọng: nếu chỉ tối đa hóa cứng mức giải cứu thực phẩm ($\alpha = 64,0; \beta = 0,0; \gamma = 0,5$), độ suy hao khẩu vị chạm sát trần cho phép ($0,196$) và tỷ lệ mâm khớp dung sai năng lượng $\pm 15\%$ tụt xuống $90,14\%$, trong khi ngay tại **$\alpha = 16,0$** hàm mục tiêu đã thu được **$\ge 95\%$ tổng mức tăng giải cứu thực phẩm tối đa** với suy hao khẩu vị thấp hơn hẳn ($0,163$). Áp dụng quy tắc chọn **điểm gối Pareto** ($\text{suy hao khẩu vị} \le 0,20$, $\text{lệch calo} \le 0,15$, $\text{tỷ lệ khớp calo} \ge 92\%$, đạt $\ge 95\%$ biên độ giải cứu tối đa), cấu hình chính thức được chốt tại **`(α = 16,0; β = 2,0; γ = 1,0)`**.

Sau khi chốt mâm cơm 3 món, các công đoạn chế biến của cả 3 món (sơ chế trên thớt, đun nấu trên bếp nhiệt, thời gian chờ ướp/hầm không chiếm tay người nấu) được biểu diễn thành bài toán lập lịch dự án có ràng buộc tài nguyên và giải chính xác bằng **`OR-Tools CP-SAT`**. Bảng 7 trình bày kết quả kiểm định xác nhận trên **`88` kịch bản tủ lạnh độc lập hoàn toàn mới** cùng **`420` lượt đo cam kết chất lượng dịch vụ (SLA)**:

| Nhóm chỉ số kiểm định xác nhận Cụm 3 | Tập tinh chỉnh ($n = 71$) | Tập xác nhận độc lập ($n = 88$ / $420$ lượt SLA) | Ngưỡng yêu cầu thiết kế | Kết luận |
|:---|:---:|:---:|:---:|:---|
| **Tỷ lệ mâm cơm khớp ngân sách năng lượng ($\|\Delta E\|/E \le 15\%$)** | 92,96% | **94,32%** | $\ge 92,0\%$ | **ĐẠT** |
| **Độ lệch năng lượng tương đối trung bình** | 5,49% | **4,89%** | $\le 15,0\%$ | **ĐẠT** |
| **Chỉ số giải cứu nguyên liệu khẩn cấp trung bình $U(m)$** | 0,3205 *(100% dùng đồ gấp)* | **0,3223** *(chỉ theo gu: 0,1874)* | $\ge 95\%$ biên cực đại | **ĐẠT** |
| **Mức suy hao khẩu vị trung bình (Taste Loss)** | 0,1632 | **0,1562** | $\le 0,200$ | **ĐẠT** |
| **Tỷ lệ tìm được lịch nấu tối ưu / khả thi (`CP-SAT`)** | 100,0% | **100,0%** (`0` vi phạm ràng buộc) | 100,0% | **ĐẠT** |
| **Độ trễ giải lịch mâm 1–3 món thực tế ($n = 270$)** | — | **$p_{50} = 2,02\text{ ms}$; $p_{95} = 5,51\text{ ms}$; $p_{99} = 42,35\text{ ms}$** | $p_{95} < 500,0\text{ ms}$ | **ĐẠT (nhanh hơn 90× SLA)** |
| **Độ trễ ghép mâm + lập lịch toàn trình** | — | **$p_{95} = 11,55\text{ ms}$** *(rút ngắn 35–45% giờ đứng bếp khi có 2–3 bếp)* | $p_{95} < 500,0\text{ ms}$ | **ĐẠT** |

---

## 5. Tổng hợp Tham số Mô hình, Cấu hình Huấn luyện và Chi phí Suy luận Thời gian thực

Toàn bộ các mô hình trong ba cụm được xuất sang định dạng đồ thị tĩnh không chứa mã thực thi tùy ý (kiểm định chữ ký băm mật mã `SHA-256` trước khi nạp vào bộ nhớ) và vận hành hoàn toàn trên **CPU 2 luồng tính toán song song** mà không đòi hỏi GPU ở môi trường phục vụ thực tế. Bảng 8 tổng hợp đầy đủ quy mô tham số, cấu hình huấn luyện và độ trễ đo đạc thực nghiệm của toàn hệ thống:

| Cụm | Thành phần mô hình | Kiến trúc cốt lõi | Số lượng tham số (Dung lượng) | Siêu tham số huấn luyện & hậu kiểm trọng tâm | Chỉ số kiểm định chính | Độ trễ CPU 2 luồng ($p_{50} / p_{95}$) |
|:---:|:---|:---|---:|:---|:---|---:|
| **1** | Phát hiện & đếm nguyên liệu | `YOLO26s` + NMS + Zoom | **9.521.505** (`36,44 MB`) | `640×640`, `batch=16`, `lr0=0,002`, Cosine LR, mẫu âm món chín `×2`, `8` epoch; ngưỡng $F_{0.5}$ riêng 36/37 lớp, `IoU=0,45`, 19 ngưỡng đếm trễ | $\text{mAP}_{50} = 0,5804$; $\text{mAP}_{50:95} = 0,4283$; $F_{0.5} = 0,6512$; MAE đếm $= 0,5684$ | `29,1 / 64,0 ms` |
| **1** | Phân loài nấm an toàn | `ConvNeXt-Atto` + Cổng năng lượng | **3.377.094** (`12,94 MB`) | `224×224`, 8 lớp, `batch=64`, `AdamW` (`1e-3 / 2,5e-4`), `OneCycleLR`, `18` epoch (`best=15`), `EMA=0,999`; $T=1,095$, $E \le -3,127$, $p_{\text{ăn}} \ge 0,85$ | Test Top-1 $= 81,62\%$; chặn nấm lạ $= 98,73\%$; độ chính xác chọn lọc $= 90,67\%$; $\text{ECE} = 0,0219$ | `6,45 / 7,72 ms` |
| **1** | Độ tươi nông sản thực vật | `ConvNeXt-Atto` + Đầu thứ bậc CORAL | **3.375.489** (`12,94 MB`) | `224×224`, 3 bậc thứ tự, chia `26.126` cụm D8 pHash (`0` rò rỉ), hàm mất mát `CORAL + 0,30·NLL` huấn luyện 2 pha + đường cong từ chối | Test Acc $= 99,62\%$; $\text{Macro-F1} = 0,9952$; $\text{QWK} = 0,9928$; $\text{ECE} = 0,0176$ | `8,65 / 11,39 ms` |
| **2** | Nhận diện món ăn đóng & mở | `SigLIP2 ViT-B/16` + `Residual MLP` + RAPS | **96.076.346** (`366,66 MB`) + **936.960** nguyên mẫu (`1,67 MB`) | `224×224`, đóng băng 310 lớp gốc (`sai lệch = 0,0`), học cầu nối mở `1.220×768`; $T=0,795$, Conformal RAPS ($\tau=0,95, k=3, \lambda=0,01$), cổng OOD kép | Món Việt mù Top-1 $= 92,4\%–94,4\%$ (Top-3 $= 96,8\%–98,4\%$); Từ vựng mở Top-1 $= 49,92\%$, Top-5 $= 77,67\%$ | `130,74 / 141,39 ms` |
| **2** | Hồi quy calo & dinh dưỡng đa nhiệm | `ConvNeXt-Tiny` 7 đầu ra + Hợp nhất M2 | **27.825.538** (`106,24 MB`) | `224×224`, mặt nạ `SmoothL1` ($\beta=0,45$) trên Z-score, `Nutrition5k ×4`, `AdamW` (`3,5e-4..4e-4`), Cosine `20` epoch (`best=14`) | `Nutrition5k`: MAE $= 46,95\text{ kcal}$ ($R^2 = 0,8736$), khối lượng $= 28,45\text{ g}$; Đĩa tự do: giảm $-97,38\text{ kcal}$ so với tra bảng | `42,25 / 44,30 ms` *(toàn trình ảnh 12MP: `p95 = 245,5 ms`)* |
| **2** | Tách bát / đĩa mâm nhiều món | `D-FINE Nano` tinh chỉnh 3 lớp | **3.727.017** (`14,66 MB`) | `640×640`, tinh chỉnh trên `2.600` ảnh LVIS (`đĩa, bát, cốc`), `conf=0,35`, `NMS IoU=0,60`, chỉ bật khi điểm nhiều món vượt ngưỡng | LVIS 3 lớp $\text{AP}_{50} = 0,5185$ (gốc COCO: $0,3708$; lớp đĩa dẹt: $0,0 \rightarrow 0,4266$) | `102,94 / 326,63 ms` *(chỉ khi mâm nhiều món)* |
| **3** | Xếp hạng khẩu vị cá nhân | `Hybrid Factor Ranker` (4 thành phần) | **157.059** (`816,6 KB`) | Chiều ẩn $k=8$ (`0,50·BPR + 0,30·MF + 0,15·Nội dung 256d + 0,05·Phổ biến`), cập nhật người mới bằng nghiệm đóng Ridge | `Food.com` $\text{EASE}^R$ $\text{NDCG@10} = 0,01773$; đường ống 569 món CV3 $\text{NDCG@5} = 0,7396$ | `< 1,0 ms` |
| **3** | Biểu diễn thay thế nguyên liệu | `Skip-gram 100d` + Vi chất + Bảng 650 cặp | **56.000** (`384,0 KB`) | `dim=100`, `window=43`, `negative=10`, `10` epoch, nhân lặp món Việt `10×`; dung hợp `0,60·W2V + 0,35·Vi chất + 0,05·PMI` | Test 75 nguyên liệu $\text{MRR} = 0,5265$, Đồng thuận@3 $= 55,2\%$ (Dev $\text{MRR} = 0,7139$) | `< 1,0 ms` |
| **3** | Ghép mâm 3 món & Lập lịch bếp | Tối ưu đa mục tiêu Pareto + `OR-Tools CP-SAT` | **8 tham số điều khiển** (`2,1 KB`) | Điểm gối Pareto $(\alpha=16,0; \beta=2,0; \gamma=1,0; \text{top-}K=20)$, cơm `0,5–3,0` bát, tồn kho dùng chung, lập lịch song song 1–3 bếp | Xác nhận độc lập ($n=88$): khớp calo $= 94,32\%$, lệch trung bình $= 4,89\%$, nghiệm khả thi $= 100\%$ | `2,02 / 5,51 ms` *(toàn trình: `p95 = 11,55 ms`)* |

---

## 6. Thảo luận, Hạn chế Nghiên cứu và Các Đe dọa đến Tính hợp lệ (Limitations & Threats to Validity)

Để đảm bảo tính khách quan khoa học và định vị chính xác những gì các kết quả thực nghiệm cho phép khẳng định, cần chỉ rõ năm giới hạn hiện hữu của hệ thống:

1. **Giới hạn phạm vi miền thực vật và nhiễu nguồn nhãn ở mô hình độ tươi (Cụm 1)**: Toàn bộ `33.975` ảnh huấn luyện và kiểm thử của mô hình độ tươi hiện chỉ bao gồm nông sản thực vật (trái cây, rau củ, rau ăn lá). Việc đánh giá độ tươi cảm quan của thịt sống, cá, tôm, trứng hay đậu phụ qua ảnh chụp điện thoại chưa có bộ dữ liệu chuẩn có nhãn kiểm chứng vi sinh, do đó hệ thống chủ động khóa không suy luận độ tươi thị giác trên nhóm đạm động vật (chuyển sang quản lý bằng hạn bảo quản tiêu chuẩn FoodKeeper theo ngày nhập kho). Ngoài ra, trong 5 nguồn dữ liệu thực vật, toàn bộ mẫu thuộc bậc trung gian *Dùng sớm* (`788` mẫu train, `209` mẫu test) hiện đều xuất phát từ một nguồn dữ liệu dưa chuột duy nhất (`Lfttim`), trong khi 4 nguồn còn lại chỉ gán hai nhãn cực trị *Tươi* và *Dùng ngay*. Dù chỉ số nội bộ đạt $\text{QWK} = 0,9928$, khả năng khái quát hóa của riêng bậc trung gian *Dùng sớm* sang điều kiện chiếu sáng ngoài thực địa vẫn cần được thu thập bổ sung dữ liệu đa nông sản có theo dõi chuỗi thời gian héo tự nhiên.
2. **Đánh đổi giữa sự khắt khe của cổng an toàn nấm và tỷ lệ chấp nhận tự động trên ảnh cắt mờ (Cụm 1)**: Khi đưa `200` vùng ảnh cắt lớp `nấm` thực tế từ bộ phát hiện vào kiểm tra áp lực (stress test), cổng an toàn bất đối xứng loại bỏ đúng `123` khung bắt nhầm không phải nấm và từ chối an toàn `65` khung mờ/thiếu chi tiết, chỉ tự động gán tên loài cụ thể cho `12/200` mẫu ($6,0\%$) với độ tự tin trung bình $93,86\%$. Thiết kế này đảm bảo an toàn thực phẩm tối đa nhưng đồng nghĩa người dùng vẫn phải xác nhận tay phần lớn các túi nấm bọc nilon mờ trong tủ lạnh. Tương tự, việc lớp `giá đỗ` vẫn phải tắt và bản mở rộng 61 lớp bị bác bỏ cho thấy muốn vượt ngưỡng 40–60 lớp nguyên liệu chợ Việt cần thu thập ảnh chụp nội địa có kiểm soát thay vì chỉ gạn lọc từ kho ảnh quốc tế.
3. **Chi phí tham số của hai thân mạng thị giác tách rời và độ trễ đuôi của bộ tách bát/đĩa (Cụm 2)**: Ở Cụm 2, `SigLIP2 ViT-B/16` (`96,08M` tham số, chiếm $66\%$ tổng tham số toàn hệ thống) và `ConvNeXt-Tiny` (`27,83M` tham số) hiện chạy độc lập trên cùng một bức ảnh bữa ăn. Dù tổng độ trễ CPU vẫn đạt dưới $250\text{ ms}$ cho ảnh đơn món, khi gặp mâm nhiều món phải kích hoạt thêm `D-FINE Nano` thì độ trễ đuôi $p_{95}$ của riêng bước tách bát/đĩa tốn thêm $326,63\text{ ms}$ (và độ lệch số học giữa đồ thị PyTorch và ONNX FP32 sau tinh chỉnh của họ DETR ở mức `0,835`). Hướng tối ưu tự nhiên tiếp theo là chưng cất hai mạng về chung một thân mạng duy nhất lượng tử hóa tĩnh `INT8` trên tập lệnh vector CPU.
4. **Độ phủ vector thay thế trên các nguyên liệu đặc sản địa phương hiếm (Cụm 3)**: Dù phép nhân lặp công thức Việt $10\times$ đã phủ kín các nguyên liệu thông dụng (chiếm $> 94\%$ tổng số lần xuất hiện trong thực đơn), khi mở rộng danh mục lên `1.114` mục nguyên liệu chi tiết vẫn còn `554` mục đặc thù địa phương hoặc chế biến sẵn ít xuất hiện (*chao, cua đồng, cà pháo muối, chuối xanh, cá bống, cá lóc...*) chưa đủ ngưỡng tần suất `min_count = 5` để có vector `Skip-gram` ổn định, phải dựa hoàn toàn vào bảng tra chuyên gia `650` cặp và nhóm thực phẩm.
5. **Khoảng cách giữa kiểm định đường ống mô phỏng và hành vi người dùng thật (Cụm 3)**: Mặc dù các thuật toán khuyến nghị và bộ giải ghép mâm đã được kiểm chứng chặt chẽ trên $529.087$ tương tác thật của `Food.com` và $88$ kịch bản xác nhận độc lập, bộ trọng số `.npz` cụ thể cho `569` món Việt hiện tại cũng như tín hiệu vị giác trong thực nghiệm ghép mâm vẫn đang khởi tạo từ dữ liệu khảo sát mô phỏng (`90` người dùng, `3.316` lượt chấm) khi ứng dụng chưa tích lũy đủ nhật ký ăn uống thực tế. Các con số $\text{NDCG@5}$ trên tập mô phỏng do đó chỉ xác nhận tính đúng đắn toán học của đường ống huấn luyện – phục vụ và khả năng khởi động lạnh, tuyệt đối không dùng để đại diện cho thị hiếu ẩm thực thực nghiệm của quần thể người dùng Việt Nam.

---

## 7. Kết luận và Hướng phát triển

Nghiên cứu đã xây dựng, kiểm định và đưa vào vận hành thực tế trên CPU một chuỗi ba cụm mô hình học máy và thị giác máy tính gắn kết chặt chẽ cho bài toán bữa ăn gia đình Việt Nam: từ **nhận diện – đếm 36 lớp nguyên liệu sống, phân loài nấm có cổng an toàn bất đối xứng và đánh giá độ tươi thứ bậc chống rò rỉ** (Cụm 1), qua **nhận diện món ăn đóng/mở kèm tập dự đoán bảo toàn độ phủ RAPS, tách bát/đĩa có điều kiện và hợp nhất ước lượng calo đa nhiệm** (Cụm 2), đến **chuyển giao tri thức sang kho 569 công thức Việt để xếp hạng khẩu vị, gợi ý nguyên liệu thay thế và giải lịch nấu mâm cơm 3 món bằng quy hoạch ràng buộc `CP-SAT` trong vài mili-giây** (Cụm 3). Xuyên suốt công trình, việc áp dụng nghiêm ngặt phân chia chống rò rỉ (D8 dihedral pHash, cắt thời gian toàn cục, loại trừ ảnh giao diện) cùng nguyên tắc cổng tinh gọn (sẵn sàng bác bỏ mô hình 61 lớp nguyên liệu và mô hình calo chưng cất độ sâu 3D khi chúng không vượt qua kiểm định mù) giúp hệ thống duy trì độ tin cậy thực chất thay vì chạy theo độ phức tạp hình thức.

Ba hướng phát triển trọng tâm trong giai đoạn tiếp theo gồm: (1) thu thập bộ ảnh theo dõi chuỗi thời gian héo thực tế của rau thịt chợ Việt để mở rộng mô hình độ tươi sang nhóm đạm động vật và khử nhiễu nguồn cho bậc *Dùng sớm*; (2) chưng cất chung thân mạng nhận diện món ăn và hồi quy khẩu phần sang kiến trúc nhẹ lượng tử hóa `INT8` nhằm giảm hơn một nửa bộ nhớ RAM phục vụ; và (3) kích hoạt vòng lặp học lại định kỳ cho bộ xếp hạng khẩu vị và trọng số ghép mâm ngay khi hệ thống tích lũy đủ tương tác nấu thực tế từ người dùng.

---

## Tài liệu tham khảo

1. **Abeer, S., et al. (2023)**. Chronological vegetable freshness classification using transfer learning. *Mendeley Data*, v3. DOI: `10.17632/skf6w2s2h2.3`.
2. **Angelopoulos, A. N., Bates, S., Malik, J., & Jordan, M. I. (2021)**. Uncertainty sets for image classifiers using conformal prediction. *International Conference on Learning Representations (ICLR 2021)*.
3. **Bodla, N., Singh, B., Chellappa, R., & Davis, L. S. (2017)**. Soft-NMS — Improving object detection with one line of code. *IEEE International Conference on Computer Vision (ICCV 2017)*, pp. 5561–5569.
4. **Bossuyt, P. M., et al. (2015)**. STARD 2015: An updated list of essential items for reporting diagnostic accuracy studies. *BMJ*, 351, h5527.
5. **Cao, W., Mirjalili, V., & Raschka, S. (2020)**. Rank consistent ordinal regression for neural networks with application to age estimation. *Pattern Recognition Letters*, 140, pp. 325–331.
6. **Collins, G. S., et al. (2024)**. TRIPOD+AI statement: Updated guidance for reporting clinical prediction models that use machine learning. *BMJ*, 385, e078378.
7. **Guo, C., Pleiss, G., Sun, Y., & Weinberger, K. Q. (2017)**. On calibration of modern neural networks. *International Conference on Machine Learning (ICML 2017)*, PMLR 70, pp. 1321–1330.
8. **Gupta, A., Dollár, P., & Girshick, R. (2019)**. LVIS: A dataset for large vocabulary instance segmentation. *IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR 2019)*, pp. 5356–5364.
9. **Krichene, W., & Rendle, S. (2020)**. On sampled metrics for item recommendation. *ACM SIGKDD Conference on Knowledge Discovery and Data Mining (KDD 2020)*, pp. 1748–1757.
10. **Kuznetsova, A., et al. (2020)**. The Open Images Dataset V4: Unified image classification, object detection, and visual relationship detection at scale. *International Journal of Computer Vision*, 128(7), pp. 1956–1981.
11. **Liu, W., Wang, X., Owens, J., & Li, Y. (2020)**. Energy-based out-of-distribution detection. *Advances in Neural Information Processing Systems (NeurIPS 2020)*, 33, pp. 21464–21475.
12. **Liu, Z., Mao, H., Wu, C.-Y., Feichtenhofer, C., Darrell, T., & Xie, S. (2022)**. A ConvNet for the 2020s. *IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR 2022)*, pp. 11976–11986.
13. **Majumder, B. P., Li, S., Ni, J., & McAuley, J. (2019)**. Generating personalized recipes from historical user preferences. *EMNLP-IJCNLP 2019*, pp. 5976–5982.
14. **Meng, Z., McCreadie, R., Macdonald, C., & Ounis, I. (2020)**. Exploring data splitting strategies for the evaluation of recommendation models. *ACM Conference on Recommender Systems (RecSys 2020)*, pp. 681–686.
15. **Mikolov, T., Sutskever, I., Chen, K., Corrado, G. S., & Dean, J. (2013)**. Distributed representations of words and phrases and their compositionality. *Advances in Neural Information Processing Systems (NeurIPS 2013)*, 26.
16. **Peng, Y., et al. (2024)**. D-FINE: Redefine regression task in DETRs as fine-grained distribution refinement. *arXiv preprint arXiv:2410.13842*.
17. **Perron, L., & Didier, F. (2024)**. CP-SAT, Google OR-Tools constraint programming solver. *Google Research Technical Reference*.
18. **Picek, L., Šulc, M., Matas, J., Jeppesen, T. S., Heilmann-Clausen, J., Læssøe, T., & Frøslev, T. G. (2022)**. Danish Fungi 2020 — Not just another image recognition dataset (FungiCLEF cost-sensitive safety evaluation). *IEEE/CVF Winter Conference on Applications of Computer Vision (WACV 2022)*, pp. 1525–1535.
19. **Rendle, S., Freudenthaler, C., Gantner, Z., & Schmidt-Thieme, L. (2009)**. BPR: Bayesian personalized ranking from implicit feedback. *Conference on Uncertainty in Artificial Intelligence (UAI 2009)*, pp. 452–461.
20. **Sounderajah, V., et al. (2025)**. STARD-AI: Reporting guidelines for diagnostic artificial intelligence studies. *Nature Medicine*, 31, pp. 340–352.
21. **Steck, H. (2019)**. Embarrassingly shallow autoencoders for sparse data ($\text{EASE}^R$). *The World Wide Web Conference (WWW 2019)*, pp. 3251–3257.
22. **Thames, Q., Karpur, A., Norris, W., Xia, F., Panait, L., Weyand, T., & Simioni, J. (2021)**. Nutrition5k: Towards automatic nutritional understanding of generic food. *IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR 2021)*, pp. 8903–8911.
23. **Trattner, C., & Elsweiler, D. (2017)**. Food recommender systems: Important contributions, challenges and future research directions. *arXiv preprint arXiv:1711.02760*.
24. **Tschannen, M., et al. (2025)**. SigLIP 2: Multilingual vision-language encoders with improved semantic understanding, localization, and dense features. *arXiv preprint arXiv:2502.14786*.
25. **Viện Dinh dưỡng Quốc gia — Bộ Y tế (2007)**. *Bảng thành phần thực phẩm Việt Nam (Vietnamese Food Composition Table — FCT 2007)*. Nhà xuất bản Y học, Hà Nội.
26. **Wang, Y., et al. (2023)**. Do low-light image enhancements actually help deep object detectors? *Computer Vision and Image Understanding*, 232, 103698.
