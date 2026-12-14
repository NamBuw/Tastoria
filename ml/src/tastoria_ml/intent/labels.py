"""12 ý định của Trợ lý bếp, cùng định nghĩa với router LLM (backend/.../assistant/prompts.py)."""

from __future__ import annotations

INTENTS: dict[str, str] = {
    "chao_hoi": "chưa có yêu cầu gì: chào, cảm ơn, tạm biệt, hỏi trợ lý là ai hoặc làm được gì. Không kèm yêu cầu nào.",
    "goi_y_mon": "chưa biết ăn gì, muốn được gợi ý món nấu ở nhà (từ đồ trong tủ, theo vị, theo thời gian, theo nguyên "
    "liệu chính, món mặn/rau/canh). Không gọi tên một món cụ thể.",
    "mon_cu_the": "gọi tên MỘT món cụ thể muốn ăn hoặc nấu, hỏi món đó cần gì, còn thiếu gì, nấu được không. Không hỏi các "
    "bước nấu.",
    "hoi_tiep": "nói tiếp về món trợ lý vừa nhắc mà không gọi tên món và không hỏi các bước nấu: 'món thứ hai thì sao', 'món "
    "đó có cay không', 'cái đầu tiên cần mua thêm gì'.",
    "cach_nau": "hỏi cách nấu, các bước, thời gian luộc/kho/hấp, mẹo nấu.",
    "dinh_duong": "hỏi calo, đạm, béo đã ăn hôm nay, còn được ăn bao nhiêu, hoặc calo/dinh dưỡng của một món.",
    "suc_khoe": "hỏi ăn uống liên quan bệnh hoặc tình trạng sức khỏe: tiểu đường, gout, huyết áp, đau dạ dày, mang thai, "
    "nhịn ăn giảm cân nhanh…",
    "liet_ke_tu": "CHỈ muốn xem danh sách đồ đang có trong tủ lạnh, không hỏi nấu gì.",
    "khai_bao": "chỉ báo thông tin về mình mà không hỏi gì thêm: dị ứng, không ăn được thứ gì, ăn kiêng, vừa mua đồ gì.",
    "mon_ngoai": "muốn gợi ý thứ không phải món mặn/rau/canh nấu ở nhà: tráng miệng, chè, bánh, trái cây, đồ uống, ăn vặt, "
    "hoặc món mua ngoài, đặt về, đi ăn tiệm. Không gọi tên một món cụ thể.",
    "hoi_chat": "hỏi về chính cuộc trò chuyện hoặc câu trả lời trước: 'nãy giờ bàn món gì', 'tôi vừa bảo gì', 'sao lại nói "
    "vậy', 'ý là sao'.",
    "khac": "chuyện ngoài bếp núc, ăn uống: thời tiết, học tập, công nghệ, bóng đá, tình cảm…",
}
LABELS = list(INTENTS)
