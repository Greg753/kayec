// Starts an M-Pesa STK Push (Lipa na M-Pesa Online) so the donor gets a PIN prompt on their phone.
import { admin, cleanName, cors, isEmail, json } from "../_shared/util.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const BASE = env("MPESA_ENV") === "production"
  ? "https://api.safaricom.co.ke"
  : "https://sandbox.safaricom.co.ke";

// Accepts 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, 2547XXXXXXXX. Returns 2547XXXXXXXX or null.
function normalizePhone(p: string): string | null {
  const m = p.replace(/[\s-]/g, "").match(/^(?:\+?254|0)([17]\d{8})$/);
  return m ? "254" + m[1] : null;
}
// Daraja wants YYYYMMDDHHmmss.
const timestamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  const name = cleanName(b.name);
  const phone = normalizePhone(String(b.phone ?? ""));
  const amount = Math.round(Number(b.amount));
  if (!name || !isEmail(b.email) || !phone || !(amount >= 1 && amount <= 150000)) {
    return json({ error: "invalid_input" }, 400);
  }

  // Stop anyone using this to spam a phone with prompts: max 3 attempts per number per 10 minutes.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await admin.from("donations")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone).gte("created_at", since);
  if ((count ?? 0) >= 3) return json({ error: "too_many_requests" }, 429);

  const { data: row, error } = await admin.from("donations")
    .insert({ name, email: b.email, phone, amount, currency: "KES", frequency: "One-time", provider: "mpesa" })
    .select("id").single();
  if (error) return json({ error: "server_error" }, 500);

  try {
    const basic = btoa(`${env("MPESA_CONSUMER_KEY")}:${env("MPESA_CONSUMER_SECRET")}`);
    const tokenRes = await fetch(`${BASE}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: `Basic ${basic}` },
    });
    const { access_token } = await tokenRes.json();
    if (!access_token) throw new Error("no access token");

    const ts = timestamp();
    const shortcode = env("MPESA_SHORTCODE");
    const res = await fetch(`${BASE}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: btoa(shortcode + env("MPESA_PASSKEY") + ts),
        Timestamp: ts,
        // Use CustomerBuyGoodsOnline (and set MPESA_PARTY_B to the till number) for a Till.
        TransactionType: env("MPESA_TRANSACTION_TYPE") || "CustomerPayBillOnline",
        Amount: amount,
        PartyA: phone,
        PartyB: env("MPESA_PARTY_B") || shortcode,
        PhoneNumber: phone,
        CallBackURL: `${env("SUPABASE_URL")}/functions/v1/mpesa-callback?token=${encodeURIComponent(env("MPESA_CALLBACK_SECRET"))}`,
        AccountReference: "KAYEC",
        TransactionDesc: "Donation",
      }),
    });
    const out = await res.json();
    if (out.ResponseCode !== "0") throw new Error(out.errorMessage ?? out.ResponseDescription ?? "STK push rejected");

    await admin.from("donations").update({ provider_ref: out.CheckoutRequestID }).eq("id", row.id);
    return json({ ok: true, donation_id: row.id, message: "Check your phone and enter your M-Pesa PIN to complete the donation." });
  } catch (e) {
    await admin.from("donations").update({
      status: "failed", failure_reason: String(e).slice(0, 200), updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    return json({ error: "mpesa_unavailable" }, 502);
  }
});
