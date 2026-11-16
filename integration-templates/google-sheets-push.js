/**
 * ==============================================================================
 * MẪU GOOGLE APPS SCRIPT ĐẨY DỮ LIỆU ĐĂNG KÝ VÀO GOOGLE SHEETS (§25.8)
 * ==============================================================================
 * Hướng dẫn triển khai cho Admin / IT của đơn vị tổ chức:
 *
 * 1. Mở trang tính Google Sheets đích (nơi bạn muốn lưu danh sách đăng ký).
 * 2. Trên thanh menu, chọn Tiện ích mở rộng (Extensions) > Apps Script.
 * 3. Xoá toàn bộ mã mặc định trong tệp `Code.gs` và dán toàn bộ nội dung tệp này vào.
 * 4. Điền khoá bí mật `SIGNING_SECRET` trùng khớp với khoá ký bạn đã đặt trong Admin
 *    (Tab Tích hợp dữ liệu của sự kiện).
 * 5. Bấm "Triển khai" (Deploy) > "Triển khai mới" (New deployment).
 *    - Chọn loại: "Ứng dụng web" (Web app).
 *    - Mô tả: "Picity Checkin Data Push Receiver".
 *    - Thực thi dưới dạng (Execute as): "Tôi" (Me).
 *    - Ai có quyền truy cập (Who has access): "Bất kỳ ai" (Anyone).
 * 6. Bấm "Triển khai" và cấp quyền truy cập bảng tính khi Google yêu cầu.
 * 7. Sao chép "URL ứng dụng web" (Web App URL, dạng https://script.google.com/macros/s/.../exec).
 * 8. Dán URL này vào ô "Địa chỉ nhận (URL Web App)" trong Admin của sự kiện và bấm "Gửi thử".
 * ==============================================================================
 */

// ĐIỀN KHOÁ KÝ BÍ MẬT TRÙNG KHỚP VỚI CẤU HÌNH TRONG ADMIN SỰ KIỆN:
var SIGNING_SECRET = "DIEN_KHOA_BI_MAT_TAI_DAY";

// Tên trang tính (sheet tab) để ghi dữ liệu (mặc định là Sheet1 / Trang tính1):
var SHEET_NAME = "Sheet1";

/**
 * Xử lý yêu cầu POST gửi tới từ Webhook hệ thống
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput(
        JSON.stringify({ error: "Missing post data" })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var rawBody = e.postData.contents;

    // 1. Kiểm tra chữ ký HMAC-SHA256
    var receivedSignature = "";
    if (e.parameter && e.parameter.signature) {
      receivedSignature = e.parameter.signature;
    } else if (e.headers && (e.headers["X-Picity-Signature"] || e.headers["x-picity-signature"])) {
      receivedSignature = e.headers["X-Picity-Signature"] || e.headers["x-picity-signature"];
    }

    if (SIGNING_SECRET && SIGNING_SECRET !== "DIEN_KHOA_BI_MAT_TAI_DAY") {
      var computedSignature = computeHmacSha256(rawBody, SIGNING_SECRET);
      var normalizedReceived = receivedSignature.replace(/^sha256=/i, "");

      if (computedSignature !== normalizedReceived) {
        return ContentService.createTextOutput(
          JSON.stringify({ error: "Invalid signature" })
        ).setMimeType(ContentService.MimeType.JSON);
      }
    }

    // 2. Parse dữ liệu JSON
    var payload = JSON.parse(rawBody);
    var dedupeKey = payload.dedupeKey || "";
    var eventKind = payload.eventKind || "UNKNOWN";
    var timestamp = payload.timestamp || new Date().toISOString();
    var reg = payload.registration || {};

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();

    // 3. Khởi tạo dòng tiêu đề nếu trang tính còn trống
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Thời gian đẩy",
        "Loại sự kiện",
        "Khóa chống trùng (dedupeKey)",
        "Mã đăng ký",
        "Mã vé",
        "Họ và tên",
        "Số điện thoại",
        "Email",
        "Sàn / Đơn vị",
        "Loại khách",
        "Khung giờ",
        "Người đi cùng (dự kiến)",
        "Tổng người dự kiến đã đến",
        "Trạng thái",
        "Nguồn đăng ký",
        "Thời gian đăng ký",
        "Thời gian duyệt",
        "Thời gian check-in"
      ]);
      // Định dạng đậm dòng tiêu đề
      sheet.getRange(1, 1, 1, 18).setFontWeight("bold").setBackground("#f1f5f9");
    }

    // 4. Khử trùng: kiểm tra xem dedupeKey đã tồn tại chưa (§25.8)
    if (dedupeKey && sheet.getLastRow() > 1) {
      var dedupeColumnValues = sheet.getRange(2, 3, sheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < dedupeColumnValues.length; i++) {
        if (dedupeColumnValues[i][0] === dedupeKey) {
          // Đã tồn tại -> Bỏ qua không ghi trùng và trả về thành công
          return ContentService.createTextOutput(
            JSON.stringify({ success: true, message: "Duplicate delivery ignored", dedupeKey: dedupeKey })
          ).setMimeType(ContentService.MimeType.JSON);
        }
      }
    }

    // 5. Ghi thêm đúng 1 dòng vào bảng tính (§25.8)
    sheet.appendRow([
      timestamp,
      eventKind,
      dedupeKey,
      reg.id || "",
      reg.ticketCode || "",
      reg.fullName || "",
      reg.phone ? "'" + reg.phone : "", // Dấu nháy đơn giữ số 0 đầu SĐT
      reg.email || "",
      reg.agencyName || "",
      reg.attendeeTypeName || "",
      reg.timeSlotLabel || "",
      reg.plannedGuestCount !== undefined ? reg.plannedGuestCount : "",
      reg.checkedInPartySize !== undefined && reg.checkedInPartySize !== null ? reg.checkedInPartySize : "",
      reg.status || "",
      reg.registrationSource || "",
      reg.createdAt || "",
      reg.approvedAt || "",
      reg.checkedInAt || ""
    ]);

    return ContentService.createTextOutput(
      JSON.stringify({ success: true, dedupeKey: dedupeKey, eventKind: eventKind })
    ).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: error.toString() })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Tính toán HMAC-SHA256 hex string bằng Utilities của Google Apps Script
 */
function computeHmacSha256(message, secret) {
  var signatureBytes = Utilities.computeHmacSignature(
    Utilities.MacAlgorithm.HMAC_SHA_256,
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  var hex = "";
  for (var i = 0; i < signatureBytes.length; i++) {
    var byte = signatureBytes[i];
    if (byte < 0) byte += 256;
    var byteHex = byte.toString(16);
    if (byteHex.length === 1) byteHex = "0" + byteHex;
    hex += byteHex;
  }
  return hex;
}

/**
 * Hỗ trợ kiểm tra nhanh qua trình duyệt (GET request)
 */
function doGet(e) {
  return ContentService.createTextOutput(
    "Picity Checkin Webhook Receiver is active. Please send POST requests."
  );
}
