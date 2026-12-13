import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionPageUser } from "@/lib/auth/context";
import { isBillingEnabled } from "@/lib/billing/config";
import { getBillingOrderDetail } from "@/lib/billing/orders";
import { planDisplayName } from "@/lib/billing/plan-catalog";
import { CheckoutView } from "@/components/billing/checkout-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chi tiết đơn thanh toán | Check-in sự kiện",
  description: "Theo dõi trạng thái thanh toán và mã QR cho đơn hàng dịch vụ.",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CheckoutOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  await cookies();
  if (!isBillingEnabled()) {
    notFound();
  }

  const { orderId } = await params;
  const session = await getSessionPageUser();
  if (!session || !session.tenantId || session.role === "SUPER_ADMIN") {
    redirect(`/login?next=${encodeURIComponent(`/checkout/${orderId}`)}`);
  }

  if (!orderId || !UUID_REGEX.test(orderId)) {
    notFound();
  }

  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      plan: schema.tenants.plan,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, session.tenantId))
    .limit(1);

  if (!tenant) {
    redirect("/login");
  }

  const order = await getBillingOrderDetail({
    orderId,
    tenantId: session.tenantId,
  }).catch(() => null);

  if (!order) {
    notFound();
  }

  return (
    <main
      className="min-h-screen bg-slate-50 px-4 py-8 md:py-12"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      <CheckoutView
        mode="order"
        tenantName={tenant.name}
        currentPlanName={planDisplayName(tenant.plan)}
        billingStatusLabel={order.status}
        initialOrder={order}
        canManageBilling={session.role === "ADMIN"}
      />
    </main>
  );
}
