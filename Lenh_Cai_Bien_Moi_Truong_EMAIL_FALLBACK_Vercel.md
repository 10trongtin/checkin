# Lệnh Antigravity — Cài biến môi trường dự phòng EMAIL_FALLBACK_* trên Vercel (lưới an toàn cho email)

**Bối cảnh:** Email SYSTEM hiện chạy tốt qua cấu hình trong Super Admin console (SYSTEM provider=SMTP, relay Brevo `smtp-relay.brevo.com:587`). Biến môi trường là **lưới an toàn**: hệ thống chỉ dùng tới khi cấu hình trong DB bị thiếu/hỏng. Cài 1 lần rồi thôi, không cần đổi sau này. Gói sửa SMTP (file `Lenh_Sua_SMTP_SYSTEM_Khong_Mac_Dinh_Localhost.md`) đã quy định thứ tự phân giải: DB SYSTEM → env dự phòng → báo lỗi rõ ràng, không kết nối localhost.

**Quy tắc chung:** Không sửa spec. Lệch spec thì ghi vào `DECISIONS-LOG.md` và báo. Không hard-code giá/tên/email/SĐT. Không commit `.env` hay secret. **Không ghi giá trị mật khẩu/SMTP key vào file, commit hay báo cáo** — mật khẩu chỉ do user nhập trực tiếp trên Vercel Dashboard.

---

## 1. Xác nhận tên biến môi trường thật trong repo (không tự đặt tên mới)

- Tìm trong code chỗ đọc cấu hình email dự phòng (theo spec §13, tiền tố `EMAIL_FALLBACK_*`). Liệt kê **đúng tên biến thật** trong repo (ví dụ host/port/user/pass — chỉ ghi tên biến nào code thực sự đọc, không đoán thêm).
- Nếu code chưa đọc biến dự phòng nào (chỉ đọc DB), ghi rõ vào `DECISIONS-LOG.md` + báo ở F.4, và nêu rõ là phải làm gói sửa SMTP trước thì biến dự phòng mới có tác dụng.
- Đối chiếu với spec §13: nếu tên biến trong code khác spec thì báo rõ (không tự đổi tên biến để khớp spec).

## 2. Xác nhận logic dự phòng đọc đúng biến

- Kiểm tra code phân giải cấu hình email: khi DB SYSTEM thiếu host (hoặc thiếu user/pass khi provider=SMTP) thì code có đọc biến dự phòng không; khi cả 2 nơi đều thiếu thì có báo lỗi cấu hình rõ ràng không (không kết nối localhost). Đây là cùng logic với mục 2 của gói sửa SMTP — nếu gói sửa SMTP chưa làm xong thì ghi rõ là bước này phụ thuộc vào gói đó.
- Không cần viết lại logic ở gói này nếu gói sửa SMTP đã làm — chỉ cần xác nhận và báo kết quả kiểm tra.

## 3. Xuất danh sách cài đặt cho Vercel (để user tự nhập)

- Xuất 1 danh sách rõ ràng, sẵn sàng để user copy vào Vercel Dashboard → Settings → Environment Variables (áp dụng cho cả Production và Preview, hoặc theo đúng môi trường deploy staging đang dùng):
  - Tên biến + giá trị **không bí mật**: host `smtp-relay.brevo.com`, port `587`, user `c2d76d001@smtp-brevo.com` (lấy đúng giá trị đang lưu trong cấu hình SYSTEM, đối chiếu lại trong DB/code, không tự bịa).
  - Tên biến mật khẩu: ghi rõ là **user tự nhập trên Vercel** — giá trị là SMTP key của Brevo (cùng key đã nhập trong Super Admin console, user là người giữ key này). Không ghi giá trị key vào bất kỳ file hay báo cáo nào.
  - Ghi rõ mỗi biến áp dụng cho môi trường nào (Production / Preview / Development) và có cần redeploy không (có — biến môi trường chỉ có hiệu lực sau khi deploy lại).
- Danh sách này đưa vào F.4 để user làm theo.

## 4. Hướng dẫn user thao tác trên Vercel (ghi vào F.4)

- Ghi các bước cho user (ngắn gọn, đúng tên nút trên Vercel Dashboard): Vercel → chọn project `checkin-one-beta` → Settings → Environment Variables → thêm từng biến ở mục 3 (chọn môi trường Production + Preview) → bấm Save → Deployments → chọn bản deploy mới nhất → bấm Redeploy (không cần đổi code).
- Lưu ý: sau khi redeploy xong mới kiểm tra được biến dự phòng có hiệu lực không.

## 5. Kiểm tra sau khi user cài xong (làm sau khi user báo đã cài + redeploy)

- Sau khi user báo đã cài biến + redeploy, kiểm tra rằng ứng dụng đọc được biến dự phòng (ví dụ: kiểm tra log khởi động / health check / hoặc tạm thời gây ra trường hợp DB thiếu host để xem hệ thống có dùng biến dự phòng không — chỉ làm trên staging, không làm trên production thật, và khôi phục lại ngay sau kiểm tra).
- Báo kết quả: biến dự phòng có được đọc không, gửi mail qua đường dự phòng có thành công không.

---

## Mẫu báo cáo F.4 (báo sau khi làm xong)

1. **Commit:** mã commit + link (nếu có). Ghi rõ gói này chủ yếu là xác nhận + danh sách cài đặt (không nhất thiết có commit code nếu chỉ kiểm tra).
2. **Tên biến thật trong repo:** liệt kê đúng tên biến `EMAIL_FALLBACK_*` mà code đọc.
3. **Logic dự phòng:** code có đọc biến dự phòng không; có báo lỗi rõ khi cả 2 nơi đều thiếu không.
4. **Danh sách cài Vercel:** tên biến + giá trị không bí mật (host/port/user) + tên biến mật khẩu (ghi rõ user tự nhập).
5. **Lệch spec:** có/không — nếu có, ghi vào `DECISIONS-LOG.md` + nêu rõ ở đây.
6. **Còn mở:** việc gì chưa xong hoặc cần user quyết (ví dụ: user chưa cài biến trên Vercel, chưa redeploy).
