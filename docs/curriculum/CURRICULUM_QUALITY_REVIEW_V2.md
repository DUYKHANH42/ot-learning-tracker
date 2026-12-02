# Đánh giá chất lượng giáo trình 24 tháng (Giai đoạn 2 — Curriculum Quality Review)

## 1. Phạm vi rà soát
- Nguồn gốc đối chiếu: `docs/curriculum/ot-cybersecurity-24-month-curriculum.json` (`version: 1.0-review-draft`), `docs/curriculum/CONTENT_QC_REPORT.md`, `docs/curriculum/REFERENCES.md`.
- Nguyên tắc: **Không sửa hay xóa** file JSON gốc (`ot-cybersecurity-24-month-curriculum.json`), **không tự chuyển Week/Phase** của người học. Mọi tài liệu cải tiến được lưu độc lập theo phiên bản (`v2.0`) trong Learning Library.

## 2. Đánh giá tổng thể theo lộ trình 7 Phase / 24 Tháng

| Phạm vi | Hiện trạng trong JSON gốc | Điểm mạnh | Hạn chế cần bổ sung (v2.0) |
|---|---|---|---|
| **Phase 1 — Month 01 (`W01`–`W04`, 12 items)** | Đã mở rộng đầy đủ 12 phần (Objectives, Prerequisites, Theory, Vietnamese explanation, Glossary, Notes, Practical exercise, Expected results, Case study, Knowledge check, Completion criteria, Safety boundary). | Trình tự hợp lý từ kiến trúc máy trạm/VM (`W01`) → Windows baseline (`W02`) → Linux baseline (`W03`) → Hardening & Change Control (`W04`); nhấn mạnh ranh giới an toàn và tách biệt fact/inference. | Thiếu sơ đồ kiến trúc trực quan dạng code/diagram block; phần thực hành chủ yếu là bài tập giấy nên cần thêm phiên bản Lab Guide thực hành trên VM cô lập có lệnh kiểm chứng và rollback rõ ràng. |
| **Phase 1 — Month 02–03 (`W05`–`W12`, 24 items)** | Mới ở mức dàn ý ngắn (~300–600 ký tự/mục), chưa có giải thích chi tiết, chưa có giải thích tiếng Việt, chưa có ví dụ thực tế hay câu hỏi tự kiểm tra có lời giải. | Mục tiêu tuần (`W05` IPv4/IPv6 Subnetting, `W06` Ethernet/ARP/VLAN, `W07` Routing/Firewall, `W08` DNS/DHCP/Ports) nối tiếp đúng từ OS sang Networking để làm nền cho Cybersecurity và OT Segmentation. | Cần tài liệu `v2.0` cho từng tuần (bắt đầu từ `W05` Subnetting & phân tách vùng mạng) có bảng tính subnet, sơ đồ VLAN/Routing và bài tập tình huống. |
| **Phase 2–7 (`M04`–`M24`, `W13`–`W96`, 252 items)** | Cấu trúc khung chuẩn (3 items/tuần: `theory`, `practical`, `documentation` = 510 phút/tuần) và `reference_ids` hợp lệ (0 lỗi tham chiếu theo `CONTENT_QC_REPORT.md`). | Lộ trình tiến dần từ Cybersecurity (`M04–M06`) → Industrial Systems PLC/HMI/SCADA/Modbus/OPC UA (`M07–M09`) → OT Cybersecurity (`M10–M12`) → IEC 62443 (`M13–M15`) → Portfolio & Practice (`M16–M24`), không bị nhảy cóc kiến thức tiên quyết. | Nội dung bài học hiện chỉ là prompt khung (`Objective`, `Focus`, `Safety`), chưa đủ chiều sâu để tự học trực tiếp nếu chưa gắn tài liệu mở rộng trong Learning Library. |

## 3. Kiểm tra tính liên thông IT Foundation → System Admin → Cybersecurity → OT Cybersecurity

1. **IT & OS Foundation (`M01`) → System Administration (`M01–M02`)**:
   - Đạt trình tự: Hiểu tài nguyên vật lý vs ảo hóa (`W01`) → quản trị user/group/service/log trên Windows (`W02`) và Linux (`W03`) → đối chiếu chéo & kiểm soát thay đổi (`W04`).
   - Lưu ý sư phạm cho người làm IT Support: Cần nhấn mạnh sự khác biệt giữa **xử lý nhanh sự cố IT văn phòng** (khởi động lại dịch vụ ngay, cài vá tự động) với **môi trường OT** (không tự ý restart, mọi thay đổi phải qua change control và bảo toàn tính sẵn sàng/an toàn).
2. **System Admin → Networking & Cybersecurity (`M02–M06`)**:
   - Đạt trình tự: Subnetting (`W05`) → Layer 2 ARP/VLAN (`W06`) → Layer 3 Routing/Firewall (`W07`) → Dịch vụ mạng (`W08`) → Packet capture Wireshark (`W09–M03`).
3. **Cybersecurity → Industrial Systems & OT (`M07–M15`)**:
   - Đạt trình tự: Nắm vững TCP/IP, port, log và least privilege ở Phase 1–2 trước khi đọc Modbus TCP, OPC UA, Purdue Model và IEC 62443 Zones & Conduits.

## 4. Tài liệu v2.0 độc lập đã biên soạn bổ sung

Để giữ nguyên bản cũ (`Legacy Learning Material`) nhưng nâng cao chất lượng đọc và thực hành ngay trong Learning Library, 3 tài liệu phiên bản `2.0` độc lập đã được chuẩn bị sẵn trong `src/lib/curriculumV2LibraryTemplates.ts` để người học nạp tùy chọn vào Learning Library:

1. **`IT-OT-W01-v2.0`**: Kiến trúc Workstation, Hypervisor & Thiết lập Lab VM cô lập (bổ sung sơ đồ tầng Host/Hypervisor/Guest, bảng so sánh chế độ mạng Bridged/NAT/Host-Only/Not Attached, quy trình snapshot & rollback kiểm chứng).
2. **`IT-OT-W02-W03-v2.0`**: Nền tảng Quản trị Windows & Linux cho OT Engineer (bảng đối chiếu quyền, dịch vụ, log giữa Windows và Linux; ví dụ lệnh read-only; ranh giới IT Support vs OT Safety).
3. **`IT-OT-W05-v2.0`**: Thiết kế Subnet IPv4 & Phân vùng mạng cơ bản (giải thích từ nhị phân/CIDR đến bảng chia mạng thực tế cho 3 vùng giả lập, kèm sơ đồ VLAN/Firewall tiền đề cho Purdue Model).
