/**
 * ==============================================================================
 * GOOGLE APPS SCRIPT WEBHOOK — NHẬN DỮ LIỆU CHECK-IN & ĐĂNG KÝ (§25.8)
 * ==============================================================================
 * Hướng dẫn cấu hình:
 * 1. Mở Google Sheets -> Tiện ích mở rộng (Extensions) -> Apps Script.
 * 2. Dán toàn bộ đoạn mã này vào Code.gs và điền SIGNING_SECRET (nếu bật ký HMAC).
 * 3. Triển khai (Deploy) -> Triển khai mới (New deployment) -> Ứng dụng web (Web app):
 *    - Execute as: Me | Who has access: Anyone.
 * 4. Sao chép Web App URL dán vào Admin -> Bước 3 -> Tích hợp dữ liệu ngoài.
 * ==============================================================================
 */

var SIGNING_SECRET = "DIEN_KHOA_BI_MAT_TAI_DAY";
var SHEET_NAME = "Sheet1";

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ error: "Missing post data" });
    }

    var rawBody = e.postData.contents;
    var receivedSig = "";
    if (e.parameter && e.parameter.signature) {
      receivedSig = String(e.parameter.signature);
    } else if (e.headers && (e.headers["X-Picity-Signature"] || e.headers["x-picity-signature"])) {
      receivedSig = String(e.headers["X-Picity-Signature"] || e.headers["x-picity-signature"]);
    }

    if (SIGNING_SECRET && SIGNING_SECRET !== "DIEN_KHOA_BI_MAT_TAI_DAY") {
      var computedSig = computeHmacSha256(rawBody, SIGNING_SECRET);
      var normalizedSig = receivedSig.replace(/^sha256=/i, "");
      if (computedSig !== normalizedSig) {
        return jsonResponse({ error: "Invalid HMAC signature" });
      }
    }

    var payload = JSON.parse(rawBody);
    var dedupeKey = payload.dedupeKey || "";
    var eventKind = payload.eventKind || "UNKNOWN";
    var timestamp = payload.timestamp || new Date().toISOString();
    var reg = payload.registration || {};

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Thời gian đẩy",
        "Loại sự kiện",
        "Khoá chống trùng (dedupeKey)",
        "ID đăng ký",
        "Mã vé",
        "Họ và tên",
        "Số điện thoại",
        "Email",
        "Sàn / Đại lý",
        "Loại khách",
        "Khung giờ",
        "Đi cùng dự kiến",
        "Tổng người dự kiến đã đến",
        "Trạng thái",
        "Nguồn",
        "Giờ đăng ký",
        "Giờ duyệt",
        "Giờ check-in",
      ]);
      sheet.getRange(1, 1, 1, 18).setFontWeight("bold").setBackground("#f1f5f9");
    }

    if (dedupeKey && sheet.getLastRow() > 1) {
      var existingKeys = sheet.getRange(2, 3, sheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < existingKeys.length; i++) {
        if (existingKeys[i][0] === dedupeKey) {
          return jsonResponse({ success: true, duplicateIgnored: true, dedupeKey: dedupeKey });
        }
      }
    }

    sheet.appendRow([
      timestamp,
      eventKind,
      dedupeKey,
      reg.id || "",
      reg.ticketCode || "",
      reg.fullName || "",
      reg.phone ? "'" + reg.phone : "",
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
      reg.checkedInAt || "",
    ]);

    return jsonResponse({ success: true, dedupeKey: dedupeKey, eventKind: eventKind });
  } catch (err) {
    return jsonResponse({ error: String(err) });
  }
}

function doGet() {
  return ContentService.createTextOutput("Picity Checkin Webhook Receiver active.");
}

function computeHmacSha256(message, secret) {
  var sigBytes = Utilities.computeHmacSignature(
    Utilities.MacAlgorithm.HMAC_SHA_256,
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  var hex = "";
  for (var i = 0; i < sigBytes.length; i++) {
    var byte = sigBytes[i];
    if (byte < 0) byte += 256;
    var h = byte.toString(16);
    hex += h.length === 1 ? "0" + h : h;
  }
  return hex;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
