import type { LibraryDocumentType } from '../types/database'

export interface CurriculumV2Template {
  key: string
  title: string
  topic: string
  document_type: LibraryDocumentType
  version: string
  description: string
  suggestedWeekNumber: number
  content_markdown: string
}

export const CURRICULUM_V2_TEMPLATES: CurriculumV2Template[] = [
  {
    key: 'IT-OT-W01-v2.0',
    title: '[v2.0] Kiến trúc Workstation, Hypervisor & Lab VM cô lập an toàn',
    topic: 'IT Foundation & Virtualization',
    document_type: 'theory',
    version: '2.0',
    description: 'Tài liệu bổ sung v2.0 (độc lập với Legacy JSON W01): kèm sơ đồ tầng, bảng chế độ mạng VM, hướng dẫn kiểm chứng snapshot và tiêu chí đầu ra.',
    suggestedWeekNumber: 1,
    content_markdown: `# Kiến trúc Workstation, Hypervisor & Lab VM cô lập an toàn (v2.0)

> **Lưu ý phiên bản:** Đây là tài liệu học tập độc lập phiên bản **v2.0** bổ sung cho Tuần 1 (không ghi đè Legacy Learning Material \`W01-T/P/D\`).

## 1. Mục tiêu đầu ra
- Phân biệt rạch ròi tài nguyên vật lý của máy thật (**Host**) và tài nguyên được cấp phát cho máy ảo (**Guest**).
- Hiểu cách một yêu cầu ứng dụng đi qua các lớp: **Application → Guest OS → Hypervisor → Hardware**.
- Chọn đúng chế độ mạng VM an toàn cho bài lab phân tích ngoại tuyến và chứng minh được tác dụng/giới hạn của Snapshot.

## 2. Sơ đồ kiến trúc Host — Hypervisor — Guest

\`\`\`diagram
+-----------------------------------------------------------------------+
| PHYSICAL HOST (VD: Windows 11, 16 GiB RAM, 512 GiB SSD)               |
|  +-------------------------+   +-----------------------------------+  |
|  | Host OS & Processes     |   | Hypervisor (Hyper-V / VirtualBox) |  |
|  | (Dùng chung CPU/RAM)    |   |  +-----------------------------+  |  |
|  +-------------------------+   |  | GUEST VM (Ubuntu Server)    |  |  |
|                                |  | - 2 vCPU, 2 GiB RAM         |  |  |
|  [Ranh giới cần kiểm soát]     |  | - Virtual Disk (.vhdx/.vdi) |  |  |
|  - Shared Folders (TẮT)        |  | - vNIC: Not Attached (OFF)  |  |  |
|  - Clipboard Sharing (TẮT)     |  +-----------------------------+  |  |
|  - USB Passthrough (TẮT)       +-----------------------------------+  |
+-----------------------------------------------------------------------+
\`\`\`

## 3. So sánh các chế độ mạng máy ảo (VM Network Modes)

| Chế độ mạng | Giao tiếp với Host | Truy cập LAN/Internet | Mức độ phù hợp cho Lab phân tích OT |
|---|---|---|---|
| **Not Attached / Internal Isolated** | Không (qua vNIC) | Không | **Khuyến nghị** cho bài lab ngoại tuyến, đọc log/PCAP mẫu |
| **Host-Only** | Có | Không ra Internet trực tiếp | Dùng khi cần truyền file có kiểm soát giữa Host ↔ Guest |
| **NAT** | Qua dịch vụ NAT của Hypervisor | Ra ngoài qua IP của Host | Chỉ dùng khi cần tải gói cài đặt từ nguồn tin cậy |
| **Bridged** | Như một máy ngang hàng trong LAN | Trực tiếp vào mạng vật lý | **Tránh dùng** khi phân tích mẫu nghi ngờ hoặc gần mạng sản xuất |

## 4. Tình huống thực hành (Dữ liệu giả lập)
Giả sử bạn là nhân viên IT Support đang chuẩn bị máy lab cá nhân (16 GiB RAM, 80 GiB trống) để đọc file cấu hình HMI mẫu (synthetic export).
1. Kiểm tra danh sách cấu hình đề xuất: \`2 GiB RAM\`, \`2 vCPU\`, \`20 GiB Dynamic VHDX\`, \`vNIC = Not attached\`, \`Shared Folder = OFF\`.
2. Sau khi cài xong Guest sạch, tạo Snapshot đặt tên \`W01-clean-install\`.
3. Kiểm thử khả năng rollback: tạo một tệp đánh dấu \`/tmp/test-marker.txt\` trong Guest → kiểm tra tệp tồn tại → khôi phục Snapshot \`W01-clean-install\` → xác minh tệp đánh dấu biến mất trong khi ghi chú trên Host không bị ảnh hưởng.

## 5. Tiêu chí nghiệm thu (Completion Criteria)
- Có bảng kiểm phân biệt tài nguyên Host vs Guest (không cộng thêm RAM ảo vào RAM vật lý).
- Ghi rõ bằng chứng ảnh/lệnh chứng minh \`vNIC\` ở trạng thái ngắt mạng (không có default route ra ngoài).
- Ghi rõ ranh giới an toàn: không dùng dữ liệu công ty/khách hàng, không gắn lab vào mạng OT thực.

## 6. Nguồn tham khảo
- NIST SP 800-82 Rev. 3 — Guide to Operational Technology (OT) Security
- Microsoft Docs — Create a Virtual Machine in Hyper-V / Checkpoints
- Oracle VirtualBox Manual — Virtual Networking Modes & Snapshots`,
  },
  {
    key: 'IT-OT-W02-W03-v2.0',
    title: '[v2.0] Quản trị Windows & Linux Baseline cho OT Engineer',
    topic: 'System Administration Baseline',
    document_type: 'lab_guide',
    version: '2.0',
    description: 'Bảng đối chiếu thực hành Windows (W02) và Linux (W03) nhấn mạnh lệnh read-only, least privilege và khác biệt vận hành IT vs OT.',
    suggestedWeekNumber: 2,
    content_markdown: `# Quản trị Windows & Linux Baseline cho OT Engineer (v2.0)

> **Lưu ý phiên bản:** Tài liệu tổng hợp & hướng dẫn thực hành độc lập **v2.0** nối liền Tuần 2 (Windows) và Tuần 3 (Linux), phục vụ nền tảng System Admin trước khi học Networking & OT.

## 1. Tư duy cốt lõi: IT Support vs OT Cybersecurity
Trong IT văn phòng, khi dịch vụ treo có thể restart ngay hoặc bật cập nhật tự động. Trong hệ thống công nghiệp (HMI/SCADA/Engineering Workstation):
- **Availability & Safety ưu tiên hàng đầu:** Không tự ý dừng/khởi động lại dịch vụ hoặc đổi quyền tài khoản nếu chưa biết phụ thuộc quy trình.
- **Read-only First:** Mọi bước thu thập ban đầu phải là quan sát chỉ đọc, ghi nhận rõ nguồn lệnh và thời điểm thu thập.

## 2. Bảng đối chiếu kiểm tra Baseline (Read-only)

| Hạng mục kiểm tra | Windows (PowerShell / CLI) | Linux (Ubuntu / systemd) | Ý nghĩa bảo mật OT |
|---|---|---|---|
| **Tài khoản & Nhóm** | \`Get-LocalUser\`, \`Get-LocalGroupMember Administrators\` | \`cat /etc/passwd\`, \`getent group sudo\` | Phát hiện tài khoản bảo trì của nhà cung cấp bị bỏ quên quyền Admin |
| **Dịch vụ đang chạy** | \`Get-Service \| Where Status -eq 'Running'\` | \`systemctl list-units --type=service --state=running\` | \`Running\` không tự động nghĩa là an toàn hoặc cần thiết — phải đối chiếu baseline |
| **Nhật ký hệ thống** | \`Get-WinEvent -LogName Security -MaxEvents 20\` | \`journalctl -n 50 --no-pager\` | Xác minh thời gian (timezone/NTP) trước khi kết luận sự cố |
| **Quyền truy cập tệp** | \`icacls <path>\` | \`ls -la <path>\` (rwx theo owner/group/other) | Đảm bảo file cấu hình/log chỉ nhóm được phép mới đọc/sửa được |

## 3. Phân tích quyền Linux \`rwx\` trên tệp và thư mục

\`\`\`text
-rw-r----- 1 root telemetry-read 4096 readings.csv
│└──┬──┴──┘   │         │
│   │         │         └── Nhóm sở hữu: chỉ được ĐỌC (r--)
│   │         └──────────── Chủ sở hữu (root): ĐỌC + GHI (rw-)
│   └────────────────────── Other: KHÔNG có quyền (---)

drwxr-x--- 2 root telemetry-read 4096 /var/lib/telemetry/reports
└────────────────────────── Thư mục cần bit 'x' (search/traverse) để đi vào bên trong!
\`\`\`

## 4. Bài tập thực hành an toàn (Trên VM cô lập)
1. Chạy các lệnh read-only ở bảng trên trong VM disposable (hoặc phân tích đầu ra giả lập).
2. Lập bảng 3 cột bắt buộc: **Quan sát trực tiếp (Fact)** | **Nguồn & Thời gian (Provenance)** | **Câu hỏi cần xác minh với Asset Owner (Unknowns)**.
3. Tuyệt đối **không** đoán nguyên nhân gốc từ một dòng log đơn lẻ khi thiếu lịch bảo trì hoặc ngữ cảnh đồng hồ hệ thống.

## 5. Nguồn tham khảo
- Microsoft Docs — Windows Services, UAC & Windows Event Logging
- Linux / systemd Documentation — \`systemctl(1)\`, \`journalctl(1)\`, File Permissions`,
  },
  {
    key: 'IT-OT-W05-v2.0',
    title: '[v2.0] Thiết kế IPv4 Subnetting & Phân tách vùng mạng tiền đề cho OT',
    topic: 'Networking Foundation',
    document_type: 'theory',
    version: '2.0',
    description: 'Tài liệu nền tảng Tuần 5 (Phase 1 Month 2): giải thích chia subnet IPv4 từ nhị phân đến thiết kế vùng mạng phân tách.',
    suggestedWeekNumber: 5,
    content_markdown: `# Thiết kế IPv4 Subnetting & Phân tách vùng mạng tiền đề cho OT (v2.0)

> **Lưu ý phiên bản:** Tài liệu học tập độc lập **v2.0** bổ sung cho Tuần 5 (\`W05-T/P/D\`) nhằm khắc phục tình trạng dàn ý ngắn trong JSON gốc.

## 1. Vì sao OT Cybersecurity bắt buộc phải vững Subnetting?
Trong kiến trúc OT (theo Purdue Model & IEC 62443), các thiết bị được chia theo vùng chức năng (Zones) như **Enterprise IT**, **OT DMZ**, **Control Network (SCADA/HMI)** và **Cell/Area Zone (PLC/RTU)**. Nếu tính sai Subnet Mask hoặc Gateway:
- Hai vùng lẽ ra tách biệt lại bị gộp chung một broadcast domain.
- Rule Firewall chặn nhầm hoặc mở quá rộng dải IP (\`/16\` thay vì \`/24\` hoặc \`/26\`).

## 2. Quy tắc tính nhanh Subnet IPv4 (CIDR)

| Prefix (CIDR) | Subnet Mask | Số địa chỉ IP tổng | Số Host khả dụng (\`2^h - 2\`) | Ví dụ ứng dụng giả lập |
|---|---|---|---|---|
| \`/24\` | \`255.255.255.0\` | 256 | 254 | Mạng văn phòng nhỏ hoặc 1 phân xưởng chuẩn |
| \`/25\` | \`255.255.255.128\` | 128 | 126 | Chia đôi 1 mạng \`/24\` thành 2 vùng độc lập |
| \`/26\` | \`255.255.255.192\` | 64 | 62 | Một Cell sản xuất gồm PLC, HMI cục bộ, Switch |
| \`/27\` | \`255.255.255.224\` | 32 | 30 | Vùng DMZ chứa Historian Relay hoặc Jump Host |
| \`/30\` | \`255.255.255.252\` | 4 | 2 | Liên kết điểm-điểm (Point-to-Point) giữa 2 Router/Firewall |

## 3. Ví dụ thực hành có lời giải: Chia dải \`10.20.0.0/24\` cho 3 vùng giả lập

Yêu cầu giả lập: Từ mạng \`10.20.0.0/24\`, hãy cấp phát 3 subnet không chồng lấn cho:
- **Vùng A (OT Control Cells):** cần tối đa 50 thiết bị → chọn \`/26\` (62 host).
- **Vùng B (OT DMZ / Management):** cần tối đa 25 thiết bị → chọn \`/27\` (30 host).
- **Vùng C (Maintenance Sandbox):** cần tối đa 12 thiết bị → chọn \`/28\` (14 host).

\`\`\`diagram
10.20.0.0/24 (256 IPs: .0 -> .255)
 ├── 10.20.0.0/26   (.0  - .63)   | Vùng A: OT Control (Usable: .1 - .62, Broadcast: .63)
 ├── 10.20.0.64/27  (.64 - .95)   | Vùng B: OT DMZ     (Usable: .65 - .94, Broadcast: .95)
 ├── 10.20.0.96/28  (.96 - .111)  | Vùng C: Sandbox    (Usable: .97 - .110, Broadcast: .111)
 └── 10.20.0.112 -> .255          | Dự phòng (Chưa cấp phát)
\`\`\`

## 4. Checklist tự kiểm tra trước khi cấu hình Firewall (Tuần 7)
1. Kiểm tra 3 dải IP có giao nhau (overlap) không? → Không.
2. Địa chỉ Network ID (\`.0\`, \`.64\`, \`.96\`) và Broadcast (\`.63\`, \`.95\`, \`.111\`) có bị gán cho host không? → Không được phép.
3. Mỗi vùng có Default Gateway riêng nằm trong chính subnet đó không? → Ví dụ \`.1\`, \`.65\`, \`.97\`.

## 5. Nguồn tham khảo
- RFC 9293 — Transmission Control Protocol (TCP)
- RFC 8200 — Internet Protocol, Version 6 (IPv6) Specification
- NIST SP 800-82 Rev. 3 — Network Segmentation & Architecture`,
  },
]
