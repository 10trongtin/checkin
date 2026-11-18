-- Migration 0015: Seed 5 premium system invitation templates (GÓI U2.1, §19.2, §22)
-- Idempotent insert: does not touch the 4 existing default templates and ignores conflicts by key.

INSERT INTO public.invitation_templates (
  key,
  name,
  layout,
  "isSystem",
  "tenantId",
  "isActive",
  "sortOrder"
)
VALUES
  (
    'vang-kim',
    'Vàng kim',
    '{
      "theme": "royal-gold",
      "isDark": true,
      "headerSubtitle": "THIỆP MỜI VIP • LỄ MỞ BÁN",
      "dimensions": { "width": 1080, "height": 1350 },
      "backgroundColor": "#071A3E",
      "backgroundGradient": "linear-gradient(180deg, #0A224E 0%, #05122C 100%)",
      "textColor": "#F5D061",
      "secondaryTextColor": "#E2E8F0",
      "accentColor": "#D4AF37",
      "fontFamily": "Be Vietnam Pro, sans-serif",
      "borderStyle": "2px solid #D4AF37",
      "borderRadius": "24px",
      "header": { "showLogo": true, "position": "top-center", "logoMaxHeight": 60 },
      "eventBlock": { "showName": true, "showDate": true, "showLocation": true, "fontSizeTitle": 36 },
      "guestBlock": {
        "showName": true,
        "showAttendeeType": true,
        "showAgency": true,
        "showTimeSlot": true,
        "showPhone": false,
        "showEmail": false
      },
      "qrBlock": { "position": "bottom-center", "size": 240, "backgroundColor": "#FFFFFF", "color": "#071A3E" }
    }'::jsonb,
    true,
    NULL,
    true,
    5
  ),
  (
    'xanh-reu',
    'Xanh rêu',
    '{
      "theme": "emerald",
      "isDark": true,
      "headerSubtitle": "TRÂN TRỌNG KÍNH MỜI",
      "dimensions": { "width": 1080, "height": 1350 },
      "backgroundColor": "#062C22",
      "backgroundGradient": "linear-gradient(180deg, #0B3B2E 0%, #052019 100%)",
      "textColor": "#F8FAFC",
      "secondaryTextColor": "#CBD5E1",
      "accentColor": "#D4AF37",
      "fontFamily": "Be Vietnam Pro, sans-serif",
      "borderStyle": "2px solid #D4AF37",
      "borderRadius": "24px",
      "header": { "showLogo": true, "position": "top-center", "logoMaxHeight": 60 },
      "eventBlock": { "showName": true, "showDate": true, "showLocation": true, "fontSizeTitle": 36 },
      "guestBlock": {
        "showName": true,
        "showAttendeeType": true,
        "showAgency": true,
        "showTimeSlot": true,
        "showPhone": false,
        "showEmail": false
      },
      "qrBlock": { "position": "bottom-center", "size": 240, "backgroundColor": "#FFFFFF", "color": "#062C22" }
    }'::jsonb,
    true,
    NULL,
    true,
    6
  ),
  (
    'trang-toi-gian',
    'Trắng tối giản',
    '{
      "theme": "white-minimal",
      "isDark": false,
      "headerSubtitle": "E-INVITATION • THIỆP MỜI",
      "dimensions": { "width": 1080, "height": 1350 },
      "backgroundColor": "#FFFFFF",
      "textColor": "#0F172A",
      "secondaryTextColor": "#475569",
      "accentColor": "#0A2969",
      "fontFamily": "Be Vietnam Pro, sans-serif",
      "borderStyle": "1px solid #CBD5E1",
      "borderRadius": "12px",
      "header": { "showLogo": true, "position": "top-center", "logoMaxHeight": 52 },
      "eventBlock": { "showName": true, "showDate": true, "showLocation": true, "fontSizeTitle": 34 },
      "guestBlock": {
        "showName": true,
        "showAttendeeType": true,
        "showAgency": true,
        "showTimeSlot": true,
        "showPhone": false,
        "showEmail": false
      },
      "qrBlock": { "position": "bottom-center", "size": 240, "backgroundColor": "#FFFFFF", "color": "#0F172A" }
    }'::jsonb,
    true,
    NULL,
    true,
    7
  ),
  (
    'gradient-hoang-hon',
    'Gradient hoàng hôn',
    '{
      "theme": "sunset-gradient",
      "isDark": true,
      "headerSubtitle": "SPECIAL INVITATION",
      "dimensions": { "width": 1080, "height": 1350 },
      "backgroundColor": "#2E1A47",
      "backgroundGradient": "linear-gradient(160deg, #1E1B4B 0%, #4C1D4F 55%, #7C2D12 100%)",
      "textColor": "#FFFBEB",
      "secondaryTextColor": "#FDE68A",
      "accentColor": "#F59E0B",
      "fontFamily": "Be Vietnam Pro, sans-serif",
      "borderStyle": "2px solid #F59E0B",
      "borderRadius": "24px",
      "header": { "showLogo": true, "position": "top-center", "logoMaxHeight": 60 },
      "eventBlock": { "showName": true, "showDate": true, "showLocation": true, "fontSizeTitle": 36 },
      "guestBlock": {
        "showName": true,
        "showAttendeeType": true,
        "showAgency": true,
        "showTimeSlot": true,
        "showPhone": false,
        "showEmail": false
      },
      "qrBlock": { "position": "bottom-center", "size": 240, "backgroundColor": "#FFFFFF", "color": "#2E1A47" }
    }'::jsonb,
    true,
    NULL,
    true,
    8
  ),
  (
    'hong-pastel',
    'Hồng pastel',
    '{
      "theme": "pastel-rose",
      "isDark": false,
      "headerSubtitle": "THIỆP MỜI THAM DỰ",
      "dimensions": { "width": 1080, "height": 1350 },
      "backgroundColor": "#FFF5F7",
      "backgroundGradient": "linear-gradient(180deg, #FFF5F7 0%, #FCE7F3 100%)",
      "textColor": "#4A1D34",
      "secondaryTextColor": "#702446",
      "accentColor": "#9D4E5A",
      "fontFamily": "Be Vietnam Pro, sans-serif",
      "borderStyle": "1.5px solid #D8A7B1",
      "borderRadius": "24px",
      "header": { "showLogo": true, "position": "top-center", "logoMaxHeight": 56 },
      "eventBlock": { "showName": true, "showDate": true, "showLocation": true, "fontSizeTitle": 34 },
      "guestBlock": {
        "showName": true,
        "showAttendeeType": true,
        "showAgency": true,
        "showTimeSlot": true,
        "showPhone": false,
        "showEmail": false
      },
      "qrBlock": { "position": "bottom-center", "size": 240, "backgroundColor": "#FFFFFF", "color": "#4A1D34" }
    }'::jsonb,
    true,
    NULL,
    true,
    9
  )
ON CONFLICT (key) DO NOTHING;
