# Siva Durga Traders ERP

An ERP for bottle and scrap recycling businesses, first built for **Siva Durga Traders**. Each business signs in with its own name and sees only its own records. It covers inventory management, purchasing flows, supplier settlements, loading workflows, sales operations, client billing, and worker payroll management.

Guides: [User manual](USER_MANUAL.md) · [Setup](INSTALLATION.md) · [Backup and restore](BACKUP_AND_RESTORE.md) · [Changelog](CHANGELOG.md)

## 🚀 Key Features

- **Many businesses**: Each business has its own sign-in, records, bill numbers and name on bills. An admin page adds and manages them.
- **Shop Details & Rates**: Maintain a centralized registry of supplier shops (Wines, Akividu Wines, Iron) with custom item-specific pricing rates.
- **Purchasing workflow**: Record incoming purchase bills, manage previous balance calculations, and trace transactions with a distinct purchase session key.
- **Supplier Payments**: Manage pending settlements, log partial payments, track outstanding balances, and mark completions.
- **Loading Module**: Seamless workflow to mark shops for tomorrow's loading, view pending loadings, complete loadings via custom React modals, and view completed logs.
- **Sales & Invoices**: Generate professional sales invoices with unique tracking numbers (`INV-...`) and consolidate items using efficient JSON structures.
- **Sales Payments**: Decoupled tabbed payment tracking (Pending & Completed) for buyers. Supports partial payments, auto-balance calculation, and post-completion receipts.
- **Export & Shares**: Seamless, premium jsPDF engine to Download PDF, Print, or Share statements directly on WhatsApp.
- **Worker Management**: Track daily attendance, log wage parameters, and view historic payroll.
- **Language Settings**: Switch seamlessly between English and తెలుగు, persisted across browser sessions via `localStorage`.

## 🛠 Tech Stack

- **Frontend**: React, TypeScript, Vite
- **Styling**: TailwindCSS, Lucide React (Icons)
- **Database / API**: Supabase (PostgreSQL), PostgREST REST API
- **Document Engine**: jsPDF, jsPDF-AutoTable
- **Build Tool**: Vite v8

## 📂 Project Structure

```
Siva Durga Traders/
├── src/
│   ├── components/       # Layout and global React components
│   ├── lib/              # Supabase Client, PDF and Sales PDF helper utilities
│   ├── pages/            # Core views (Dashboard, Shops, Workers, Loading, Sales, etc.)
│   ├── types/            # Database type mappings and TypeScript models
│   ├── App.tsx           # Global routing setup
│   └── main.tsx          # Application entry point
├── supabase/
│   ├── schema.sql        # Consolidated production database schema
│   ├── many_businesses.sql # Keeps each business's records apart (run last)
│   ├── functions/        # Sign-in and admin Edge Functions
│   ├── seed.sql          # Consolidated production seed data
│   └── migrations/       # Archive migrations
├── package.json          # Dependency configurations
├── tsconfig.json         # TypeScript rules configuration
└── vite.config.ts        # Vite configuration
```
