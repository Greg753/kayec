// Receives Stripe events, verifies the signature, and updates the donations table.
import { admin } from "../_shared/util.ts";

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function verified(raw: string, header: string, secret: string) {
  const parts = header.split(",");
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)));
  return sigs.some((s) => safeEqual(s, mac));
}

const setStatus = (id: string, status: string, extra: Record<string, unknown> = {}) =>
  admin.from("donations").update({ status, updated_at: new Date().toISOString(), ...extra }).eq("id", id);

Deno.serve(async (req) => {
  const raw = await req.text();
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
  if (!secret || !(await verified(raw, req.headers.get("stripe-signature") ?? "", secret))) {
    return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(raw);
  const obj = event.data.object;

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const id = obj.client_reference_id ?? obj.metadata?.donation_id;
        if (id && obj.payment_status === "paid") {
          await setStatus(id, "paid", { receipt: obj.payment_intent ?? obj.subscription ?? null });
        }
        break;
      }
      case "checkout.session.async_payment_failed": {
        const id = obj.client_reference_id ?? obj.metadata?.donation_id;
        if (id) await setStatus(id, "failed", { failure_reason: "async_payment_failed" });
        break;
      }
      case "checkout.session.expired": {
        const id = obj.client_reference_id ?? obj.metadata?.donation_id;
        if (id) await admin.from("donations").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id).eq("status", "pending");
        break;
      }
      case "invoice.paid": {
        // Monthly renewals: the first invoice is handled by checkout.session.completed above.
        if (obj.billing_reason !== "subscription_cycle") break;
        const id = obj.subscription_details?.metadata?.donation_id;
        if (!id) break;
        const { data: first } = await admin.from("donations").select("name,email,currency").eq("id", id).maybeSingle();
        if (!first) break;
        const { error } = await admin.from("donations").insert({
          ...first, amount: obj.amount_paid / 100, frequency: "Monthly", provider: "stripe",
          status: "paid", provider_ref: obj.id, receipt: obj.payment_intent ?? null,
        });
        if (error && error.code !== "23505") throw error; // 23505 = already recorded
        break;
      }
    }
  } catch (_e) {
    return new Response("retry", { status: 500 }); // Stripe will retry
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
