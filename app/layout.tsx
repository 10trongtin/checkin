import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Picity Check-in Platform",
  description: "Phase 1 Website Check-in System",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
