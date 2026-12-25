# Installation and Setup Guide

How to set up the app on a computer, connect it to its database, and put it online.

If your app is already running, go straight to [Updating an existing database](#updating-an-existing-database).

## Before you start

You need:

- **Node.js 22.12 or newer.** Older versions such as 18 will not work with the packages this app uses. Check with `node -v`.
- **npm**, which is installed together with Node.js.
- **A Supabase account.** Supabase holds the database.
- **The project folder** on your computer.

> **Security: read this first.** Each business signs in with its name and password, and the database gives it only its own records. Never share a password, and keep `allow_people.sql` with real email addresses out of GitHub.

## 1. Set up the database

1. Sign in to [Supabase](https://supabase.com) and create a new project. Keep the database password somewhere safe.
2. Open **SQL Editor** and start a new query.
3. Run these files one at a time, in this order. For each one, open the file, copy everything, paste it into the editor and click **Run**.

| Order | File | What it does | Needed? |
|---|---|---|---|
| 1 | [`supabase/schema.sql`](supabase/schema.sql) | Creates all the tables, locked from the start | Yes |
| 2 | [`supabase/allow_people.sql`](supabase/allow_people.sql) | Says who the admin is. Do the steps below first | Yes |
| 3 | [`supabase/seed.sql`](supabase/seed.sql) | Adds the starting lists of Siva Durga Traders: 67 shops, 21 items, 8 buyers and 4 workers | Optional |
| 4 | [`supabase/backups.sql`](supabase/backups.sql) | Makes a backup every night | Yes |
| 5 | [`supabase/many_businesses.sql`](supabase/many_businesses.sql) | Keeps the records of each business apart. At the end, every line should say **ok** | Yes |

Before you run `allow_people.sql`:

1. In Supabase, open **Authentication > Users** and choose **Add user > Create new user**. Enter the admin's email and a password, and tick **Auto Confirm User**.
2. In your copy of the script, replace the example owner email with the admin's. Delete the line with `other-person@example.com`. Step 5 stops if anybody is left on that second list.

Step 5 turns that owner into the **admin**, who adds businesses and views their records. It also creates the first business, Siva Durga Traders, and gives it all the records already in the database. If yours is a different business, change its details with **Edit** on the admin page.

> **After step 5, never run `schema.sql`, `lock.sql` or `backups.sql` again.** They refuse to run, because they would let one business see another's records. After adding a new table, run `many_businesses.sql` again.

About the starting lists:

- **Run `seed.sql` only once, and only before step 5.** Running it twice adds every shop, item and worker a second time.
- **Do not use `npm run seed`.** It does not work now that the data is locked.
- The 4 workers have made-up phone numbers and wages. Correct or delete them on the Workers screen.

### Add the two server functions

Signing in with a business name, and the admin page, need two Edge Functions. With the [Supabase CLI](https://supabase.com/docs/guides/local-development), run these in the project folder. Put in your own project's reference:

```bash
npx supabase login
npx supabase functions deploy business-sign-in --no-verify-jwt --project-ref YOUR_PROJECT_REF
npx supabase functions deploy business-admin --project-ref YOUR_PROJECT_REF
```

Only `business-sign-in` has `--no-verify-jwt`, because nobody is signed in yet when it is used. The functions need no extra keys. Deploy them again if their files change.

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

1. On the sign-in page, press **Admin** and sign in with the email and password you created. You should see the list of businesses.
2. Press **New password** on the first business and give it a first password. Sign out, then sign in with the business name and that password.
3. Open **Shop Details**. If you ran `seed.sql`, you should see shops under Wine Shops, Akividu Wine Shops and Iron Shops. Local Shops starts empty.
4. Open **Settings > General Settings** and check that the **URL** under Database Connection is your own project's URL.
5. Open **Sales Payments**. There should be no message saying that the advance and old balance tables "are not yet created".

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
2. If Sales Payments says that the advance and old balance tables are not yet created, run [`supabase/advances_and_old_balances.sql`](supabase/advances_and_old_balances.sql).
3. If the database already has a `businesses` table, it is up to date. Stop here.
4. If the database has no login yet, create the admin's login, run `allow_people.sql`, and then run [`supabase/lock.sql`](supabase/lock.sql).
5. If it has no daily backup yet, run [`supabase/backups.sql`](supabase/backups.sql).
6. Deploy the [two server functions](#add-the-two-server-functions).
7. Run [`supabase/many_businesses.sql`](supabase/many_businesses.sql), and publish the new app straight after it. All present records become Siva Durga Traders' records. The old app shows empty lists until the new one is published.
8. Sign in as admin and give Siva Durga Traders its first password.

## If something goes wrong

| What you see | What to do |
|---|---|
| All lists are empty, or messages say data failed to load | Check the two names and values in `.env`, then restart the app. |
| "This account does not have access" | The login is not on the access list. A business must be added on the admin page, not in Supabase. |
| A business forgot its password | On the admin page, press **New password**. |
| The admin forgot their password | Set a new one in Supabase under **Authentication > Users**. |
| Signing in with a business name always says to check the internet | The function `business-sign-in` is missing, or was deployed without `--no-verify-jwt`. |
| The URL is blank in Settings | `.env` is missing, is in the wrong folder, or has the wrong name. Windows may have saved it as `.env.txt`. |
| A message on Sales Payments says the advance and old balance tables are not yet created | Run `advances_and_old_balances.sql`. |
| `npm install` or `npm run dev` complains about the Node version | Install Node.js 22.12 or newer. |
| Every shop appears twice | The starting lists were added more than once. Ask for help before deleting: deleting a shop also deletes its bills. |
