# AGENTS.md — Luật làm việc cho AI Coding trong repo này
- Nguồn sự thật duy nhất là file SPEC FINAL của dự án. Mâu thuẫn thì spec thắng.
- Stack khoá cứng: Next.js (App Router) + TypeScript trên Vercel; Supabase Postgres
  region Singapore; Drizzle; Supabase Auth; Supabase Storage (avatars, invitations);
  Supabase Realtime cho LCD; hàng đợi jobs + Vercel Cron (trừ khi DECISIONS-LOG ghi Inngest).
- Mọi thay đổi DB là file migration có số thứ tự trong supabase/migrations/, commit vào repo.
  Không sửa DB Production trực tiếp. MCP chỉ nối project Dev, read_only=true khi kiểm tra.
- Mọi query nghiệp vụ phải lọc tenantId lấy từ tenant context ở server. Không tin tenantId từ client.
- Không dùng service role key ở client. Không ghi secret vào log, repo hay chat.
- Cấm: Zalo/Mini App/ZNS/OA/ZCA; mailto: cho gửi thiệp; canvas client làm nguồn render thiệp chính.
- Không rẽ nhánh code theo presetKey của sự kiện (§25.1): preset chỉ chép cấu hình lúc tạo
  sự kiện; logic chạy thật chỉ đọc registrationMode, slotsEnabled,
  companionsEnabled, reminderConfig và các hạn mức. Không tích sẵn ô đồng ý dữ liệu cá nhân.
- Nhúng form (§26): mặc định tắt; chỉ trang trong embedConfig.allowedOrigins mới nhúng được,
  không dùng "*" ở bất kỳ đâu; sự kiện báo về trang của khách chỉ chứa mã sự kiện + loại kết quả,
  không chứa họ tên, SĐT, Email, mã vé hay mã đăng ký.
- Agent Skills (§27): skill của dự án nằm ở .agents/skills/<tên>/SKILL.md trong repo này và
  commit vào Git; AGENTS.md này load mọi lượt, skill chỉ load khi task khớp. Bộ tối thiểu:
  frontend-design (hướng thẩm mỹ chính duy nhất, dùng ở T3/T6) và web-design-guidelines
  (chỉ rà soát giao diện đã có, dùng ở T8). Playwright MCP là MCP server, không phải skill,
  chỉ dùng để kiểm tra bằng trình duyệt thật ở T5/T8. Không cài cả 4 skill chống giao diện
  na ná AI cùng lúc; tối đa chọn thêm 1 skill tuỳ chọn theo §27 và chỉ khi DECISIONS-LOG
  đã ghi quyết định. shadcn chỉ dùng khi T0 đã khoá Tailwind + shadcn/ui trong DECISIONS-LOG.
  Không dùng lệnh chợ plugin của Claude, không cài skill vào ~/.claude/skills hay
  ~/.agents/skills. Skill không thắng spec: branding đã phân giải (§19.3, navy #0A2969)
  và nguyên tắc đơn giản (§18) thắng mọi bảng màu, font và mẫu mặc định của skill;
  skill không được thêm phần trang trí làm form khó dùng và không được đổi luồng §6/§25/§26.
- Làm theo task T0–T10 trong spec, đúng thứ tự. Xong task phải báo: file/migration đã tạo,
  test đã chạy, mục nghiệm thu §15 tương ứng PASS/FAIL.
- Chỗ spec chưa cho giá trị thật (ESP, fromEmail, sự kiện/Sàn đầu tiên) thì để cấu hình/seed,
  không hard-code, không bịa giá trị.
