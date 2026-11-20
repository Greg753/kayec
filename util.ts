import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Service-role client: bypasses row-level security. Server-side only.
export const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// SITE_URL is your public site, e.g. https://kayec.org (no trailing path).
export const siteUrl = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const origin = siteUrl ? new URL(siteUrl).origin : "*";

export const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

export const isEmail = (s: unknown): s is string =>
  typeof s === "string" && s.length <= 254 && /^\S+@\S+\.\S+$/.test(s);

export const cleanName = (s: unknown) =>
  typeof s === "string" ? s.trim().slice(0, 120) : "";
