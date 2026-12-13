"""Module A — xếp hạng món "gần nấu được" từ đồ trong tủ lạnh (thay cho phép đếm "% đồ" của tab Nấu nhanh).

Ba lớp:
1. ``substitutes``  hiểu nguyên liệu tương đương: bảng thay thế ``data/kb/substitution_pairs.yaml`` (cùng luật ngữ cảnh
                    và cùng nhóm thực phẩm như ``backend/.../substitute/service.py``) → mỗi nguyên liệu: có / thay / thiếu.
2. ``features`` + ``model``  mô hình xếp hạng tự học (Logistic Regression; Gradient Boosting để so sánh) trên các
                    đặc trưng của cặp (tủ lạnh, món).
3. xếp hạng trên cả kho món (569 món), không chỉ 24 món đầu.

Dữ liệu huấn luyện là tủ lạnh mô phỏng (``simulate``): lấy nguyên liệu của một món, bỏ bớt, đổi sang đồ thay thế,
thêm đồ nhiễu; món gốc là đáp án. Không cần dữ liệu người dùng thật.

Chạy (từ gốc repo)::

    uv run --package tastoria-ml python -m tastoria_ml.pantry_match.run
    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.run --pantry "cà chua,hành lá,rau muống,thịt lợn xay tươi,trứng gà"
"""
