// Creates a Stripe Checkout Session (hosted card page) for one-time or monthly gifts.
import { admin, cleanName, cors, isEmail, json, siteUrl } from "../_shared/util.ts";

const CURRENCIES = ["usd", "eur", "gbp"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!siteUrl) return json({ error: "server_misconfigured" }, 500);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  const name = cleanName(b.name);
  const currency = String(b.currency ?? "").toLowerCase();
  const monthly = b.frequency === "Monthly";
  const amount = Math.round(Number(b.amount) * 100) / 100; // major units, 2 decimals
  if (!name || !isEmail(b.email) || !CURRENCIES.includes(currency) || !(amount >= 1 && amount <= 10000)) {
    return json({ error: "invalid_input" }, 400);
  }

  const { data: row, error } = await admin.from("donations")
    .insert({ name, email: b.email, amount, currency: currency.toUpperCase(), frequency: monthly ? "Monthly" : "One-time", provider: "stripe" })
    .select("id").single();
  if (error) return json({ error: "server_error" }, 500);

  const p = new URLSearchParams({
    mode: monthly ? "subscription" : "payment",
    customer_email: b.email as string,
    client_reference_id: row.id,
    success_url: `${siteUrl}/?donation=success#donate`,
    cancel_url: `${siteUrl}/?donation=cancelled#donate`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": currency,
    "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
    "line_items[0][price_data][product_data][name]": monthly ? "Monthly donation to KAYEC" : "Donation to KAYEC",
    "metadata[donation_id]": row.id,
  });
  if (monthly) {
    p.set("line_items[0][price_data][recurring][interval]", "month");
    p.set("subscription_data[metadata][donation_id]", row.id);
  } else {
    p.set("payment_intent_data[metadata][donation_id]", row.id);
  }

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: p,
  });
  const session = await res.json();
  if (!res.ok || !session.url) {
    await admin.from("donations").update({
      status: "failed", failure_reason: String(session?.error?.message ?? "stripe error").slice(0, 200),
      updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    return json({ error: "stripe_unavailable" }, 502);
  }
  await admin.from("donations").update({ provider_ref: session.id }).eq("id", row.id);
  return json({ url: session.url });
});
