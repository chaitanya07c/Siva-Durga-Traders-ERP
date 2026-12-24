# Installation and Setup Guide

How to set up the Siva Durga Traders app on a computer, connect it to its database, and put it online.

If your app is already running and you only need the buyer advance and old balance features, go straight to [Updating an existing database](#updating-an-existing-database).

## Before you start

You need:

- **Node.js 22.12 or newer.** Older versions such as 18 will not work with the packages this app uses. Check with `node -v`.
- **npm**, which is installed together with Node.js.
- **A Supabase account.** Supabase holds the database.
- **The project folder** on your computer.

> **Security: read this first.** Do not share the app's link outside the business. A login is being added separately, and this guide will be updated when it is turned on.

## 1. Set up the database

1. Sign in to [Supabase](https://supabase.com) and create a new project. Keep the database password somewhere safe.
2. Open **SQL Editor** and start a new query.
3. Run these files one at a time, in this order. For each one, open the file, copy everything, paste it into the editor and click **Run**.

| Order | File | What it does | Needed? |
|---|---|---|---|
| 1 | [`supabase/schema.sql`](supabase/schema.sql) | Creates the main tables | Yes |
| 2 | [`supabase/advances_and_old_balances.sql`](supabase/advances_and_old_balances.sql) | Creates the tables for buyer advances and old balances | Yes |
| 3 | [`supabase/allow_app_access.sql`](supabase/allow_app_access.sql) | Lets the app use the tables. Supabase no longer does this by itself | Yes |
| 4 | [`supabase/seed.sql`](supabase/seed.sql) | Adds the starting lists: 67 shops, 21 items, 8 buyers and 4 workers | Optional |

`advances_and_old_balances.sql` replaces the older file `migrations/20261206_advance_and_old_balance.sql`, which does not give the app access to the two new tables. Use only the new one.

About the starting lists:

- **Run `seed.sql` only once.** Running it again adds every shop, item and worker a second time.
- **Do not also run `npm run seed`.** It adds the shops and items again, with different item names and categories.
- The 4 workers have made-up phone numbers and wages. Correct or delete them on the Workers screen.

## 2. Get the project URL and key

1. In your Supabase project, click **Connect**. Copy the **Project URL** and the **publishable key** (it starts with `sb_publishable_`).
2. You can also see all keys under **Settings > API Keys**.

An older project may have only an **anon** key. The app accepts it in the same place for now, but Supabase plans to retire those keys in early 2027, so use the publishable key if you can.

Never use a **secret** or **service_role** key in this app. Anyone who opens the app could see it.

## 3. Connect the app to the database

1. In the main project folder, next to `package.json`, create a file named `.env`.
2. Put these two lines in it, with your own values:

```env
VITE_SUPABASE_URL=YOUR_SUPABASE_PROJECT_URL
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

The names must match exactly. The older guide said `VITE_SUPABASE_ANON_KEY`, but the app does not read that name.

Do not upload `.env` to GitHub or send it to anyone.

## 4. Install and start the app

In a terminal, inside the project folder:

```bash
npm install
npm run dev
```

Open the address shown in the terminal, normally `http://localhost:5173`. If you change `.env` later, stop the app with Ctrl+C and run `npm run dev` again.

## 5. Check that it works

1. Open **Shop Details**. If you ran `seed.sql`, you should see shops under Wine Shops, Akividu Wine Shops and Iron Shops. Local Shops starts empty.
2. Open **Settings > General Settings** and check that the **URL** under Database Connection is your own project's URL.
3. Open **Sales Payments**. There should be no message saying that the advance and old balance tables "are not yet created".

Do not rely on the word "Connected" in Settings. The app always shows it, even when the connection is not working.

## 6. Put the app online

```bash
npm run build
```

This creates the finished app in the `dist` folder. To check it on your computer first, run `npm run preview`.

- **Vercel:** the project already includes the `vercel.json` file it needs. Add both settings from step 3 under the project's Environment Variables, then deploy. If you change them later, deploy again.
- **Other hosts, such as Netlify or GitHub Pages:** set the host to send every page address to `index.html`. Without this, refreshing any screen except the Dashboard shows a "not found" page.

The URL and key are put into the app when it is built, so they must be set **before** you run the build.

## Updating an existing database

If the app already has your records in it, **do not run `seed.sql`**.

1. Make a backup first.
2. Run [`supabase/advances_and_old_balances.sql`](supabase/advances_and_old_balances.sql) in the SQL Editor. It only adds two new tables. It does not change existing records, and it is safe to run again. You do not need `allow_app_access.sql` here.
3. Refresh the app and open **Sales Payments**.

## If something goes wrong

| What you see | What to do |
|---|---|
| All lists are empty, or messages say data failed to load | Check the two names and values in `.env`, then restart the app. |
| Messages say "permission denied" | On a new database, run `allow_app_access.sql` from step 1. |
| The URL is blank in Settings | `.env` is missing, is in the wrong folder, or has the wrong name. Windows may have saved it as `.env.txt`. |
| A message on Sales Payments says the advance and old balance tables are not yet created | Run the second file in step 1. |
| `npm install` or `npm run dev` complains about the Node version | Install Node.js 22.12 or newer. |
| Every shop appears twice | The starting lists were added more than once. Ask for help before deleting: deleting a shop also deletes its bills. |
