# Furniture PMS — Production Management & Manufacturing Execution System

An end-to-end **Production Management System (PMS / MES / ERP)** designed specifically for **furniture manufacturing factories**. Built as part of a broader vision to unify design, commercial operations, technical office, cutting/BOM, CNC/CAD-CAM, shop-floor execution, inventory, HR, and finance into one connected platform.

---

## Core Modules

### Production & Shop Floor
- **Orders & Precalculated Orders** — Manage customer orders, line items, specifications, priorities, and estimated production requirements.
- **Multi-Route Workflows** — Define customizable production routes (e.g., Wood, Metal, Upholstery, Finishing, Assembly, Packing) with sequential step approvals and operator handoffs.
- **Shop-Floor QR Tracking** — Generate QR labels and scan items directly from shop-floor stations (`WorkCenter` & `Tracking`) using a webcam or handheld scanner.
- **Cutting Optimization** — Panel cutting optimization and cutting list preparation integrated with production orders.
- **BOM & BOM Rules** — Parametric product configuration, BOM templates, and automated material calculation rules.
- **Machines & Capacity Planning** — Track machine status, department workloads, and factory capacity.

### Commercial, Inventory & Logistics
- **Sales & Demand** — Sales management, demand tracking, and order amendments.
- **Inventory & Items** — Raw material stock tracking, item catalog, and material allocations.
- **Logistics** — Delivery scheduling, dispatch tracking, and shipment coordination.

### Finance, Accounting & Compliance
- **Accounting Suite** — Chart of Accounts, Journal Entries, Fiscal Periods, Month Close, Trial Balance, Profit & Loss, Balance Sheet, Budgets, Cost Centres, Fixed Assets, and VAT Return.
- **Financials & Expenses** — Accounts Receivable/Payable Aging, Bank Reconciliation, Cash Accounts, Payments, Sales Invoices, Cost Variance Reports, and Expense Tracking.
- **ZATCA E-Invoicing** — Module structure for Saudi e-invoicing workflows.

### Operations, AI & Collaboration
- **AI-Assisted Import (Excel / PDF / OCR)** — Import order sheets using local LLMs (**LM Studio** or **Ollama**) plus built-in Tesseract OCR (`eng` + `ara`).
- **HR & Users** — Role-based access control (RBAC), department management, and employee records.
- **Internal Chat, Alerts & Push Notifications** — Real-time Socket.IO updates, internal team chat rooms, and web push notifications.
- **Audit Log & Automated Backups** — Activity logging and configurable scheduled backups.
- **Bilingual UI (English / Arabic)** — Built with `i18next` and RTL support.
- **Web, PWA & Desktop (Electron)** — Run in the browser or package as a Windows desktop app.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Backend** | NestJS 10, Prisma ORM, Socket.IO, Swagger, Passport JWT, Tesseract.js, ExcelJS |
| **Database** | PostgreSQL (primary) — optional SQLite offline config note in `.env.example` |
| **Frontend** | React 18, Vite, TypeScript, Zustand, Recharts, i18next, React QR Code/Scanner |
| **Desktop** | Electron + `electron-builder` (Windows packaging) |
| **Shared** | Monorepo npm workspaces (`shared`, `backend`, `frontend`) |
| **Local AI Import** | LM Studio or Ollama (optional) |

---

## Prerequisites

- **Node.js** >= 20.x and **npm** >= 10.x
- **PostgreSQL** >= 14.x (running locally or via Docker)
- **Redis** (optional — used for background job queues)
- **LM Studio** or **Ollama** (optional — for AI-assisted Excel/PDF import)

---

## Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/moutaztaha/furniture-pms.git
cd furniture-pms
```

### 2. Install workspace dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and update your database credentials and JWT secrets:

```bash
cp .env.example .env
```

Key variables in `.env`:

```env
DATABASE_URL="postgresql://postgres:your_postgres_password@localhost:5432/pms?schema=public"
DATABASE_PROVIDER="postgresql"
JWT_SECRET="replace-with-a-strong-random-secret"
JWT_REFRESH_SECRET="replace-with-another-strong-random-secret"
PORT=3000
VITE_API_URL="http://localhost:3000/api/v1"
VITE_WS_URL="ws://localhost:3000"
```

### 4. Generate Prisma client, migrate & seed the database

```bash
npm run db:generate --workspace=backend
npm run db:migrate
npm run db:seed
```

> **Note on demo seed accounts:** The seed script creates local demo users (e.g., `admin@pms.local`, `manager@pms.local`, `wood.supervisor@pms.local`, `metal.supervisor@pms.local`) for quick testing. See `backend/prisma/seed.ts` for the demo defaults and **change all passwords immediately** before exposing the app to a network.

### 5. Run the application

**Development mode (backend + frontend together):**

```bash
npm run dev
```

- Backend API: `http://localhost:3000/api/v1`
- Frontend UI: `http://localhost:5173` (Vite default)

**Production build:**

```bash
npm run build
npm run start:prod --workspace=backend
```

**Electron Desktop App (Windows):**

```bash
npm run electron:dev --workspace=frontend
# Or build Windows installer:
npm run electron:dist --workspace=frontend
```

---

## How to Use

1. **Sign In** — Open the web UI and log in with your seeded account (`admin@pms.local` for full admin access).
2. **Configure Factory Structure** — Set up departments, machines, workflow templates, and product BOM rules under **Settings**, **Workflows**, **Machines**, and **ProductConfig**.
3. **Create or Import Orders** —
   - Add orders manually under **Orders** or estimate materials with **PreCalculatedOrders**.
   - Or use **Import / ImportAI** to parse Excel/PDF order sheets automatically using OCR and a local LLM (LM Studio or Ollama).
4. **Plan Cutting & Materials** — Generate panel cutting plans in **Cutting**, review stock availability in **Inventory**, and monitor workload in **Capacity**.
5. **Run the Shop Floor** — Operators open **WorkCenter** or **Tracking**, scan item QR codes to acknowledge, start, and complete each workflow step across Wood, Metal, and Finishing routes.
6. **Monitor & Manage Finances** — Track real-time progress on **Dashboard** and **Reports**, review **Alerts**, and handle invoicing, expenses, budgets, and reconciliation in **Accounting** and **Financials**.
7. **Coordinate & Back Up** — Use **Chat** for floor-to-office communication and configure scheduled database backups under **Backup**.

---

## Project Structure

```text
furniture-pms/
├── backend/       # NestJS API, Prisma schema & migrations, Tesseract OCR data
├── frontend/      # React + Vite + Electron desktop UI
├── shared/        # Shared TypeScript types and utilities
├── docs/          # QA and release notes
├── scripts/       # Build/update helper scripts
├── tools/         # Utility scripts
└── .env.example   # Environment variable template
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

MIT License — see [LICENSE](LICENSE) for details.
