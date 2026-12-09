# Supabase setup for US Mobiles billing

This adds a shared cloud database for bills, products, and shop settings. Sign in with the same email and password on each device to see the same shop data.

## 1. Create the Supabase project

Create a project at [supabase.com](https://supabase.com). In **Project Settings → API**, copy the **Project URL** and the **publishable key** (older projects may call this the `anon` key). Do not use a `service_role` or secret key in the browser app.

## 2. Create the database table

Open **SQL Editor** in Supabase and run the contents of [supabase-schema.sql](supabase-schema.sql). It creates the app data table, enables row-level security, restricts each account to its own row, and adds the table to Realtime.

## 3. Add the project settings

Open [supabase-config.js](supabase-config.js) and replace the two placeholders:

```js
window.USM_SUPABASE_CONFIG = {
  url: "https://YOUR_PROJECT_REF.supabase.co",
  publishableKey: "YOUR_SUPABASE_PUBLISHABLE_KEY"
};
```

The publishable key is designed for browser use when the supplied row-level security policies are active. Never paste a service role key into the app.

## 4. Host the app on GitHub Pages

In the repository, open **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**, and save. The included `.github/workflows/deploy-pages.yml` deploys the site after each push to `main`. The site URL will be `https://kassali17.github.io/billingapp/` once the workflow succeeds.

## 5. Configure the app URL in Supabase

In Supabase **Authentication → URL Configuration**, set the site URL and allowed redirect URL to `https://kassali17.github.io/billingapp/`. If email confirmations are enabled, confirm the account email after selecting **Create account**, then return to the app and sign in.

Use the GitHub Pages HTTPS link on each phone or computer and sign in with the same account. The app shows **Cloud connected** when Supabase is active. If the project settings are still placeholders, it remains in **Local only** mode. Existing local bills and products are copied into the signed-in account the first time it connects.
