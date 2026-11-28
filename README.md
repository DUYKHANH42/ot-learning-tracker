# OT Learning Tracker

Personal Learning Evidence Management System.

## Purpose

Track a 24-month learning journey toward OT Cybersecurity.

## Features

- Roadmap management
- Study planner
- Learning journal
- Lab records
- Review scheduling
- Skill assessment
- Evidence storage
- Progress reports
- JSON export and restore

## Technology

- React
- TypeScript
- Vite
- Supabase
- PostgreSQL
- Cloudflare Pages
- GitHub

## Documentation

See:

- GEMINI.md
- .agents/skills/ot-learning-tracker/SKILL.md
- docs/PRODUCT_SPEC.md
- docs/DATA_MODEL.md
- docs/BUILD_PLAN.md
- docs/DEPLOYMENT.md
- docs/ACCEPTANCE_TESTS.md

## Database & Authentication Setup (Supabase)

### 1. Tạo Supabase Project
1. Đăng ký tài khoản miễn phí tại [supabase.com](https://supabase.com).
2. Tạo một project mới (chọn Region gần bạn nhất, ví dụ: Singapore).
3. Đặt mật khẩu cơ sở dữ liệu mạnh và lưu trữ an toàn.

### 2. Cấu hình biến môi trường
Tạo tệp `.env` tại thư mục gốc từ `.env.example`:
```bash
cp .env.example .env
```
Vào mục **Project Settings -> API** trên Supabase Dashboard để lấy:
- **Project URL**: Gán vào `VITE_SUPABASE_URL`
- **Project API Keys (anon public)**: Gán vào `VITE_SUPABASE_ANON_KEY`

> [!CAUTION]
> Tuyệt đối KHÔNG sử dụng `service_role` key trong tệp `.env` hoặc trong mã nguồn frontend.

### 3. Thực thi SQL Migrations
Mở **SQL Editor** trên Supabase Dashboard và thực thi tuần tự 2 tệp migration:
1. `supabase/migrations/20261128000001_create_schema_and_tables.sql`: Khởi tạo 10 bảng dữ liệu, ràng buộc, chỉ mục và Row Level Security (RLS) 100%.
2. `supabase/migrations/20261128000002_create_storage_bucket.sql`: Khởi tạo Storage Bucket `learning-evidence` ở chế độ Private kèm chính sách bảo vệ file theo từng user.

### 4. Kiểm tra Row Level Security (RLS)
Sau khi chạy migration, kiểm tra mục **Authentication -> Policies**:
- Toàn bộ 10 bảng ứng dụng phải hiển thị huy hiệu `RLS Enabled`.
- Mỗi bảng có 4 chính sách riêng biệt: SELECT, INSERT, UPDATE, DELETE đều bắt buộc `auth.uid() = user_id` (hoặc `id` đối với `profiles`).

### 5. Tạo tài khoản người dùng cá nhân
Vào mục **Authentication -> Users** trên Supabase Dashboard:
- Bấm **Add user** -> **Create user**.
- Nhập Email và Mật khẩu của bạn để sử dụng đăng nhập vào ứng dụng.

## Development Setup

```bash
# Cài đặt dependencies
npm install

# Chạy môi trường phát triển local
npm run dev

# Kiểm tra kiểu dữ liệu và build production
npm run build
```

## Milestone Status

- [x] **Milestone 0: Project Setup** (React + TypeScript + Vite + Tailwind CSS + Responsive Shell Layout)
- [x] **Milestone 1: Database and Authentication** (Supabase Auth Client + PostgreSQL Migrations + RLS Policies + Private Storage Config + Protected Routes)
- [ ] **Milestone 2: Roadmap Management**
- [ ] **Milestone 3: Study Journal and Planner**
- [ ] **Milestone 4: Labs and Reviews**
- [ ] **Milestone 5: Evidence Vault**
- [ ] **Milestone 6: Skill Tracker**
- [ ] **Milestone 7: Reports, Backup and Restore**
- [ ] **Milestone 8: Cloudflare Pages Deployment**

## Important

This application is designed for personal learning records.

Never upload confidential employer or customer data.
