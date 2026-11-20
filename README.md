# KAYEC website

A static site (HTML, CSS, JavaScript, no build step) backed by Supabase.

```
frontend/index.html           the whole site (hash routes: #about, #programs, #events, #blog, #contact, #donate, #admin)
frontend/config.js            your Supabase URL and anon key
database/schema.sql           tables, security rules and sample content
database/payments.sql         donations table (run after schema.sql)
backend/functions/            Edge Functions for payments (M-Pesa, Stripe)
backend/config.toml           Supabase function settings
```

## 1. Set up the backend (Supabase, about 10 minutes)
1. Create a free project at supabase.com.
2. SQL Editor > New query: paste `database/schema.sql` and run it.
3. Authentication > Users > Add user: create your admin account (email and password).
4. Authentication > Sign In / Providers > Email: turn off "Allow new users to sign up" so only accounts you create can sign in.
5. Make that user an admin. In the SQL Editor run (use your email):
   `insert into admins select id from auth.users where email = 'you@example.com';`
6. Project Settings > API: copy the Project URL and the anon public key into `frontend/config.js`.
   The anon key is meant to be public. The row-level security rules in `database/schema.sql` are what protect your data. Never put the service_role key in this site.

## 2. Deploy (any static host)
- **Netlify:** drag the `frontend` folder onto app.netlify.com/drop.
- **Cloudflare Pages:** Create a project > Direct upload > upload the `frontend` folder.
- **Vercel:** `vercel` inside the `frontend` folder, framework "Other", no build command.
- **GitHub Pages:** push the repo (publish the `frontend` folder) and enable Pages on the main branch.
Add your own domain in the host's settings.

## 3. Use it
- Visitors: contact form, donation pledges and newsletter signup are saved in Supabase.
- You: open `yoursite/#admin`, sign in, publish events and blog posts, read submissions.

## 4. Payments (M-Pesa Daraja and Stripe)

```
database/payments.sql                              donations table (run after schema.sql)
backend/config.toml                                lets Safaricom and Stripe reach the two callback functions
backend/functions/mpesa-stk-push          sends the PIN prompt to the donor's phone
backend/functions/mpesa-callback          receives Safaricom's result
backend/functions/stripe-checkout         creates the hosted card checkout (one-time or monthly)
backend/functions/stripe-webhook          confirms payments and records monthly renewals
```

**Deploy**
1. Run `database/payments.sql` in the SQL Editor.
2. Install the Supabase CLI, then from the project root: `supabase login`.
   The Supabase CLI expects a folder named `supabase`, so create it once from the `backend` files: `mkdir supabase && cp -r backend/functions backend/config.toml supabase/` (on Windows, copy them by hand). Then `supabase link --project-ref YOUR_REF`. Delete the `supabase` folder if you like after deploying; `backend` stays your source of truth.
3. Set secrets (values in the next sections):
```
supabase secrets set SITE_URL=https://yourdomain.org \
  MPESA_ENV=sandbox MPESA_CONSUMER_KEY=... MPESA_CONSUMER_SECRET=... \
  MPESA_SHORTCODE=... MPESA_PASSKEY=... MPESA_CALLBACK_SECRET=$(openssl rand -hex 24) \
  STRIPE_SECRET_KEY=sk_test_... STRIPE_WEBHOOK_SECRET=whsec_...
```
4. `supabase functions deploy mpesa-stk-push mpesa-callback stripe-checkout stripe-webhook`
`SITE_URL` must be your live site address with no trailing path. It is used for CORS and for the Stripe return links.

**M-Pesa (Daraja)**
1. Create an app at developer.safaricom.co.ke and enable Lipa na M-Pesa Sandbox. Copy the consumer key and secret. The simulator page gives the test shortcode and passkey.
2. Test in sandbox with `MPESA_ENV=sandbox`. Use the Daraja simulator to complete the prompt.
3. To go live, complete Safaricom's Go Live process for your Paybill or Till, then set `MPESA_ENV=production` and your live key, secret, shortcode and passkey.
4. If you use a Till, set `MPESA_TRANSACTION_TYPE=CustomerBuyGoodsOnline` and `MPESA_PARTY_B` to the Till number.
M-Pesa gifts are one-time only. Monthly M-Pesa giving would need a different Daraja product (Standing Order) and is not built.

**Stripe**
1. In the Stripe dashboard, copy your secret key (test mode first).
2. Developers > Webhooks > Add endpoint: `https://YOUR_REF.supabase.co/functions/v1/stripe-webhook`. Select events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` and `invoice.paid`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Test with card 4242 4242 4242 4242, any future date, any CVC.
4. **Check availability first.** Stripe does not offer a standard direct account to Kenya-based businesses. Kenya is on Stripe's "Extended network" list (run through Paystack), so you may need a Stripe account in a supported country, or a different provider for card gifts. Confirm at stripe.com/global before you rely on this.

**Check results:** sign in at `#admin` to see every donation with its status (pending, paid, failed or cancelled) and M-Pesa receipt number.

## Not included yet
- **Email alerts and receipts.** Add a Database Webhook on `messages` and `donations` that calls an Edge Function to email you or the donor.
- **A status check for lost M-Pesa callbacks.** If Safaricom's callback never arrives, the donation stays "pending". Add a scheduled function that queries Daraja's STK Push Query API for old pending rows.
