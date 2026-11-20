// Safaricom posts the STK Push result here. Daraja does not sign callbacks,
// so the URL carries a secret token that only Safaricom (via our push request) knows.
import { admin } from "../_shared/util.ts";

const ack = () =>
  new Response(JSON.stringify({ ResultCode: 0, ResultDesc: "Accepted" }), {
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  const secret = Deno.env.get("MPESA_CALLBACK_SECRET");
  if (!secret || new URL(req.url).searchParams.get("token") !== secret) {
    return new Response("forbidden", { status: 403 });
  }

  let cb: any;
  try { cb = (await req.json())?.Body?.stkCallback; } catch { return ack(); }
  if (!cb?.CheckoutRequestID) return ack();

  const { data: d } = await admin.from("donations")
    .select("id, amount, status")
    .eq("provider", "mpesa").eq("provider_ref", cb.CheckoutRequestID).maybeSingle();
  if (!d || d.status === "paid") return ack(); // unknown or already handled

  const now = new Date().toISOString();
  if (cb.ResultCode === 0) {
    const items: Record<string, unknown> = {};
    for (const i of cb.CallbackMetadata?.Item ?? []) items[i.Name] = i.Value;
    const matches = Number(items.Amount) === Number(d.amount);
    await admin.from("donations").update({
      status: matches ? "paid" : "failed",
      receipt: String(items.MpesaReceiptNumber ?? ""),
      failure_reason: matches ? null : "amount_mismatch",
      updated_at: now,
    }).eq("id", d.id);
  } else {
    // 1032 = the donor cancelled the prompt.
    await admin.from("donations").update({
      status: cb.ResultCode === 1032 ? "cancelled" : "failed",
      failure_reason: String(cb.ResultDesc ?? "").slice(0, 200),
      updated_at: now,
    }).eq("id", d.id);
  }
  return ack();
});
