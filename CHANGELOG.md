# Changelog

## [Unreleased] - after 1.0.0

This section was put together in December 2026 by comparing the app's code with the 1.0.0 notes and guides. Exact dates are not given, and some items listed as "Not covered in the 1.0.0 notes" may already have been in 1.0.0. The app's Settings screen still shows v1.0.0.

### Added
- **Phone screens:** on phones, each row of a list is shown as a card with all its details and buttons, the quantity and payment edit boxes are wide enough to read, the logo and name sit in the middle of the top bar, and the search bar opens from a search button. The computer view is the same as before.
- **Shop phone number in View Details:** Purchasing Payments > View Details shows the shop's phone number, on computers and phones.
- **Installable app:** the site can be installed on phones and computers and opens from its own icon in its own window. It shows a clear message when there is no internet. Records are never kept on the device for offline use.
- **Many businesses in one app:** each business signs in with its name and password and sees only its own records. Its name, phone and address appear on its screens and PDFs, beside the same bottle logo. Existing databases need `many_businesses.sql` once, and the Edge Functions `business-sign-in` and `business-admin`. See `INSTALLATION.md`.
- **Admin page:** add, edit and pause businesses, give new passwords, and view (not change) the records of any business. The earlier owner login became the admin login.
- **Pay with PhonePe:** save a UPI ID for a shop or worker, then pay from Purchasing Payments or the Salary Sheet. The app shows a QR code with the name and amount. On a phone it can also be saved as a picture to open in PhonePe, and the UPI ID or mobile number can be copied. The app cannot see whether the payment went through. Existing databases need `upi_ids.sql` once.
- **Add a QR code from a photo:** the app reads the UPI ID from a shop's or worker's own payment QR code. Existing databases need `upi_qr.sql` once.
- **PhonePe number:** an optional number for shops and workers, for when it differs from the contact number, with a copy button when paying. Existing databases need `phonepe_number.sql` once.
- **WhatsApp bills for shops:** on a phone, Share via WhatsApp opens the phone's share list with the bill's PDF and copies the shop's number to paste in WhatsApp's search. On a computer it saves the PDF and opens the chat for the shop's saved WhatsApp number, or another number typed there.
- **WhatsApp Bills app for Android:** a small app, downloaded from Settings, that opens the shop's WhatsApp chat with the bill's PDF ready to send. Its code is in `android/whatsapp-bills`. It is off until someone turns it on in Settings on their phone.
- **Backups:** the database copies all business records every night, and the owner can save a copy with Settings > Data Backup > Download Backup. See `BACKUP_AND_RESTORE.md` and `supabase/backups.sql`.
- **Login:** people must sign in. The database gives records only to people on its access list.
- **Top search bar:** finds shops, buyers, workers, purchase bills and sales bills by typing or voice, in English and Telugu, and opens the matching screen.
- **Business logo** in the app header, the browser tab and all PDFs.
- **Buyer advances:** record money received before a sale, use it on invoices or payments, and see the full history on the Advance Payments tab.
- **Old balances:** record what a buyer owed from before, take payments against it, and see it in the Total Due.
- **Buyer Summary:** one table showing each buyer's old balance, current bills, advance and total due.
- **Database file `advances_and_old_balances.sql`:** creates the two tables that advances and old balances need. It must be run once. It replaces `20261206_advance_and_old_balance.sql`, which did not give the app access to the tables.

### Not covered in the 1.0.0 notes
- **Stock** screen: quantities bought and sold, with PDF and Excel.
- **Expenses** screen: nine expense types, filters, PDF, Excel and print.
- **Reports** screen: purchases, sales and profit or loss for chosen dates and for all time.
- **Recycle Bin:** deleted records are kept for 30 days and can be restored.
- **Local Shop** type, alongside Wine, Akividu Wine and Iron.
- **Combined bills** for several bills from one shop, or from linked shops.
- **Sales invoices:** vehicle and driver details, additional expenses, and an advance on the invoice.
- **Two bill formats** for buyers: with prices, or quantities only. The app can remember the choice for each buyer.
- **Workers:** Gents and Ladies lists, monthly calendar and salary sheet.
- **Editing** of pending purchase bills, sales invoices and sales payment entries.
- **Quantity types** (Nos, Kg and others) for each shop and item.

### Changed
- Purchase bill numbers and buyer names are now counted separately for each business. Siva Durga Traders' bill numbers carry on as before.
- **Download Backup** saves only the signed-in business's own records.
- Sales invoices can be downloaded, printed or shared as soon as they are saved. In 1.0.0 this was possible only after payment.
- An invoice with an advance starts as Partial Payment, or as Completed if the advance covers the full bill. In 1.0.0 every invoice started as Pending.
- Saving a purchase bill updates that shop's rates. Saving a sales invoice updates the item's default cost.
- The database files are now named `schema.sql` and `seed.sql`. They were `schema_final.sql` and `seed_final.sql`.
- The app reads its database key from `VITE_SUPABASE_PUBLISHABLE_KEY`. The old guide named `VITE_SUPABASE_ANON_KEY`.

### Documentation
- Corrected the setup guide: file names, key name, Node.js version, the advance and old balance step, and how to go online.
- Rewrote the user manual to cover all 12 screens.

### Fixed
- **Editing a payment:** closing Session Details in Sales Payments without saving now drops the unfinished payment edit. Before, it stayed open and could appear in another buyer's details.
- **Deleting a shop keeps its bills.** The shop is hidden and goes to the Recycle Bin. Its purchase bills and loading records stay, and restoring the shop brings it back with them. Shops are now marked `Deleted` in the `status` column instead of being removed, because the database deletes a shop's bills together with its row. No database change is needed.
- **An advance typed in Receive Payment is counted once.** It is divided over the buyer's pending invoices, oldest first. Editing that invoice in Sales, or printing it, no longer counts the advance a second time.
- **A payment equal to the advance** already on the buyer's invoices is now counted.
- **An old balance can be collected in Receive Payment.** Money goes to the pending invoices first, then to the old balance, and only the rest is saved as an advance.
- Tapping Save Payment twice no longer records extra money twice. If saving fails part way, the changes are taken back.
- **Editing a part-paid invoice** no longer marks it Completed by mistake. Payments are compared with all the invoices they cover, not with one invoice.
- **Deleting a sales invoice** gives the saved advance used on it back to the buyer. Restoring the invoice uses the advance again.
- **Changing a buyer's name** moves the buyer's invoices, advances and old balance to the new name.
- **Deleting a sales item** keeps its lines on old purchase bills. Restoring a purchase bill also works after one of its items was deleted.
- **Additional Paid** in Edit Invoice is saved.
- Editing or deleting a payment in Payment History now takes the advance on the invoices into account.
- **Dates between midnight and 5:30 AM** are today's date, not the previous day's.
- Print Report on the Stock screen, and Print on the Workers calendar and salary sheet, open the page for printing.
- The eye button in Completed Loading shows the loading and, when the bill number matches, its purchase bill.
- Save Bill on a Loading card selects the shop for every shop type.
- All 11 Local Shop items stay after Another Shop Bill.
- Buyer Summary shows current bills from every tab.
- The dark theme is kept after a refresh.
- Labels on the Loading screen and a few other places showed code words such as `pendingLoading`. They now have proper English and Telugu text.
- Stock, Reports, Dashboard, Workers, Expenses, Completed Loading and both payment screens load every record. Before, totals would have become too low once a list passed 1,000 records.

## [1.0.0] - 2026-07-15

### Added
- **Sales Payments Workflow**: Added a completely new, decoupled payment tracking system for client sales. Handles partial settlements, updates balances, groups invoices by buyer, and triggers combined PDF outputs post-completion.
- **Dedicated PDF Utilities**: Created `salesPdfUtils.ts` to manage multi-invoice document styling and WhatsApp messaging independently from supplier PDF routines.
- **Language Persistence Settings**: Introduced a professional language selection menu inside the Settings interface, using a persistent `localStorage` mechanism.
- **Loading Completion Modal**: Integrated a full-screen React state-based modal for completing loading workflows, replacing browser prompts with form validation.
- **Optimized SQL Setup**: Consolidated the database definition script (`schema_final.sql`) and mock data seed (`seed_final.sql`) to clean up historical migrations.

### Changed
- **Header Clean Up**: Removed the language toggle from the main header and relocated it under Settings.
- **Sales Flow Enforcement**: Enforced that all created Sales invoices automatically set `payment_status` to `Pending` and defer export options to the Sales Payments pipeline.

### Fixed
- **Sales Database Schema Mismatch**: Fixed a PostgREST schema cache bug (`PGRST204`) by adding missing `items`, `payment_status`, `remarks`, and `invoice_number` columns.
- **Loading Module Refresh Bug**: Fixed a bug where marking a loading transaction as complete did not instantly refresh the active page list.
- **TypeScript & Build Configuration**: Cleaned up various dead imports and restored standard Lucide package elements to achieve zero compilation failures.
