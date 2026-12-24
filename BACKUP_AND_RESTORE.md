# Backup and Restore

The free Supabase plan makes no backups of its own. The app has two of its own instead. Use both.

| | Automatic backup | Downloaded backup |
|---|---|---|
| When | Every night at 2:17 AM India time | When you press the button. Do it once a week. |
| Where it is | Inside your Supabase project | On your phone or computer |
| Kept for | 30 days, and the first of each month for a year | As long as you keep the file |
| Protects from | Wrong edits, wrong deletes, app faults | All of that, and losing the Supabase project |

Both hold every business record: shops, purchases, sales, buyers, advances, old balances, workers, attendance, expenses, bank and cash entries, items and the Recycle Bin. They do not hold your login. That is created again in Supabase.

## Download a backup

1. Sign in as the owner and open **Settings**.
2. Under **Data Backup**, press **Download Backup**.
3. Keep the file somewhere safe that is not the same device, such as a pen drive or your own Google Drive.

The file holds all your business records, including mobile numbers and bank details. **Do not share it, and never put it in the GitHub repository.**

The same place shows when the last automatic backup ran. It turns amber if none ran in the last 2 days, or if you have not downloaded one in the last 7 days.

## Restore

First, look in **Settings > Recycle Bin**. A record deleted in the last 30 days can be put back from there.

The steps below are for the person who looks after the system. They run in the Supabase **SQL Editor**. Take a fresh backup before any restore:

```sql
SELECT private.take_backup();
```

**See the automatic backups:**

```sql
SELECT id, taken_at AT TIME ZONE 'Asia/Kolkata' AS india_time, row_count FROM private.backups ORDER BY id DESC;
```

**Put back rows that are missing**, from backup 12, in one table. Rows that are there now are not touched. Rows that were deleted on purpose come back too.

```sql
SELECT * FROM private.restore_missing_rows((SELECT data FROM private.backups WHERE id = 12), 'sales');
```

Restore `shops` before `purchases`, and `purchases` before `purchase_items`. Leave out the table name to do every table in the right order.

**Look at the old values of a row that was edited**, then correct it in the app:

```sql
SELECT r FROM private.backups b, jsonb_array_elements(b.data -> 'sales') r
WHERE b.id = 12 AND r ->> 'invoice_number' = 'PUT-THE-NUMBER-HERE';
```

**Restore a downloaded file into a new Supabase project:**

1. Run `schema.sql`, create the login, then run `allow_people.sql`, `lock.sql` and `backups.sql`, all from the `supabase` folder.
2. In the **Table Editor**, make a table `backup_file` with one `jsonb` column called `data`, and paste the whole file into one row. If the file is too big to paste, load it with `psql`.
3. Run `SELECT * FROM private.restore_missing_rows((SELECT data -> 'tables' FROM public.backup_file));`
4. Delete the `backup_file` table.

`schema.sql` puts nothing in the tables. Do not run `seed.sql` first, because its sample shops would stay beside yours.

## Set up

Run `supabase/backups.sql` once, after `lock.sql`. It is already set up on the live database. It is safe to run again. New tables are included by themselves.
