import { NextResponse } from "next/server";
import { getAdminDb, verifyIdToken } from "@/app/lib/firebase-admin";

// Read-only reconciliation endpoint for the checkout tab.
export async function GET(req: Request) {
  try {
    const uid = await verifyIdToken(req.headers.get("authorization"));
    if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get("orderId");
    if (!orderId) return NextResponse.json({ error: "missing orderId" }, { status: 400 });

    const snap = await getAdminDb().collection("orders").doc(orderId).get();
    if (!snap.exists) return NextResponse.json({ error: "not found" }, { status: 404 });

    const order = snap.data() as { uid?: string; orderId?: string; status?: string };
    if (order.uid !== uid) return NextResponse.json({ error: "forbidden" }, { status: 403 });

    return NextResponse.json({
      status: order.status || "pending_payment",
      orderId: order.orderId || orderId,
    });
  } catch (err) {
    console.error("[payments/status] error:", err);
    return NextResponse.json({ error: "server error" }, { status: 500 });
  }
}
