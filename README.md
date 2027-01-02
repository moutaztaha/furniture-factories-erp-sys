# Furniture Factories ERP System (Flagship)

[![CI](https://github.com/moutaztaha/furniture-factories-erp-sys/actions/workflows/ci.yml/badge.svg)](https://github.com/moutaztaha/furniture-factories-erp-sys/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Main Flagship Project** — An open-source **Production Management System (PMS), Manufacturing Execution System (MES), and ERP** built specifically for **furniture manufacturing factories**.
>
> **Vision:** One connected super-app covering the entire furniture industry lifecycle — **Design → Commercial & Online Sales → Technical Office & Parametric BOM → CAD/CAM & Screen-to-Machine CNC → Shop Floor (QR Tracking) → Quality Control → Delivery, HR & Accounting**.

If you are a developer, CAD/CAM specialist, CNC programmer, or furniture factory engineer who wants to help build the open-source ERP for furniture manufacturing, start with **[ROADMAP.md](ROADMAP.md)** and the **[open `good first issue` / `help wanted` issues](https://github.com/moutaztaha/furniture-factories-erp-sys/issues)**.

---

## What Is Already Built & Working Today

The codebase currently includes **40+ NestJS backend modules**, a **React 18 + Vite + Electron** desktop/web frontend, bilingual **English / Arabic (RTL)** support, **mDNS LAN auto-discovery**, and interactive **Swagger API docs** at `/api/docs`.

| Domain | Status | Implemented Modules |
|--------|--------|---------------------|
| **Orders & Sales** | Built | `orders`, `precalculated-orders`, `sales`, `demand`, `amendments` |
| **Parametric BOM & Rules** | Built | `bom` (formula evaluator + inference), `bom-rules` (sheet-fit checker, thickness substitution), `product-config` |
| **Production & Workflows** | Built | `workflows` (multi-route: Wood, Metal, Finishing, etc.), `cutting`, `machines`, `capacity`, `departments` |
| **Shop-Floor Tracking** | Built | `tracking`, `WorkCenter` UI, QR code generation & camera/scanner check-ins, real-time Socket.IO updates |
| **Inventory & Logistics** | Built | `inventory`, `items`, `logistics` |
| **Accounting & Financials** | Built | `accounting` (GL, Chart of Accounts, Journal Entries, Periods, Month Close, Trial Balance, P&L, Balance Sheet, VAT), `budgets`, `fixed-assets`, `bank-recon`, `expenses`, `payments`, `financials` |
| **ZATCA E-Invoicing** | Phase 2 Built | `zatca` powered by [`fatoority`](https://github.com/mqqz/fatoority) — CSR/CSID onboarding, UBL 2.1 signing, hash chaining, 257-rule local validation, reporting & clearance |
| **AI Order Import & OCR** | Built | `import` / `imports` with Tesseract OCR (`eng` + `ara`) + local LLM parsing (**LM Studio** / **Ollama**) |
| **HR, Chat & Ops** | Built | `hr`, `users` (RBAC), `chat`, `alerts`, `push` (Web Push), `audit`, `backup`, `currency`, `reports`, `settings`, `health` |
| **Desktop Packaging** | Built | Electron app wrapper (`frontend/electron/main.cjs`) + PWA support |

---

## How to Get It Working (Step-by-Step)

### Option A: One-Command Docker Compose (Recommended)

Requires only **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** (or Docker Engine + Compose v2) — no manual PostgreSQL or Node.js setup required.

```bash
git clone https://github.com/moutaztaha/furniture-factories-erp-sys.git
cd furniture-factories-erp-sys
docker compose up --build
```

On first startup, Docker automatically starts **PostgreSQL 16**, **Redis 7**, the **NestJS backend** (applying all Prisma migrations and running the idempotent demo seed), and the **Nginx-served React frontend**:

| Service | URL |
|---------|-----|
| **Frontend UI** | `http://localhost:8080` |
| **Backend REST API** | `http://localhost:3000/api/v1` |
| **Swagger API Docs** | `http://localhost:3000/api/docs` |
| **Health Check** | `http://localhost:3000/api/v1/health` |

Default demo admin login (change immediately before production use): `admin@pms.local` / `admin123`.

> **Customizing credentials:** Override `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_PORT`, `BACKEND_PORT`, or `AUTO_SEED=false` in a local `.env` file or shell environment before running `docker compose up`. Stop with `docker compose down` (add `-v` to wipe database volumes).

---

### Option B: Manual Local Development

#### Prerequisites

- **Node.js** `>= 22.x` and **npm** `>= 10.x`
- **PostgreSQL** `>= 14.x` (running locally or on your LAN)
- *(Optional)* **Redis** (for background job queues)
- *(Optional)* **LM Studio** (`http://127.0.0.1:1234/v1`) or **Ollama** (`http://127.0.0.1:11434`) for AI-assisted Excel/PDF order imports

### 1. Clone & install dependencies

```bash
git clone https://github.com/moutaztaha/furniture-factories-erp-sys.git
cd furniture-factories-erp-sys
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` with your PostgreSQL credentials and strong JWT secrets:

```env
DATABASE_URL="postgresql://postgres:your_postgres_password@localhost:5432/pms?schema=public"
DATABASE_PROVIDER="postgresql"
JWT_SECRET="replace-with-a-strong-random-secret"
JWT_REFRESH_SECRET="replace-with-another-strong-random-secret"
PORT=3000
NODE_ENV="development"
VITE_API_URL="http://localhost:3000/api/v1"
VITE_WS_URL="ws://localhost:3000"
```

### 3. Create the database, generate Prisma client, migrate & seed

```bash
createdb pms
npm run db:generate --workspace=backend
npm run db:migrate
npm run db:seed
```

> **Note:** On Windows without `createdb` on PATH, create the empty `pms` database in pgAdmin or `psql -U postgres -c "CREATE DATABASE pms;"`.

### 4. Start the app

**Web Development Mode (Backend + Frontend together):**

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| **Frontend UI** | `http://localhost:5173` |
| **Backend REST API** | `http://localhost:3000/api/v1` |
| **Swagger API Docs** | `http://localhost:3000/api/docs` |

**Electron Desktop App (Windows):**

```bash
npm run electron:dev --workspace=frontend
# Build installer:
npm run electron:dist --workspace=frontend
```

**Production Build:**

```bash
npm run build
npm run start:prod --workspace=backend
```

### 5. Sign in with demo seed accounts

`npm run db:seed` creates local demo accounts for quick testing (see `backend/prisma/seed.ts`):

- `admin@pms.local` (Full Admin)
- `manager@pms.local` (Manager)
- `wood.supervisor@pms.local` (Wood Route Supervisor)
- `metal.supervisor@pms.local` (Metal Route Supervisor)

> **Security:** Always change seeded passwords immediately before deploying to a shared factory LAN or internet host.

### Quick Troubleshooting

| Issue | Fix |
|-------|-----|
| **Prisma client missing / type errors** | Run `npm run db:generate --workspace=backend` |
| **Database connection refused** | Verify PostgreSQL is running and `DATABASE_URL` in `.env` matches your host, port, user, and password |
| **Port 3000 or 5173 already in use** | Stop the existing process or change `PORT` in `.env` (and match `VITE_API_URL` / `VITE_WS_URL`) |
| **CORS errors in production** | Set `CORS_ORIGIN="https://your-domain.com"` when `NODE_ENV="production"` |

---

## What Still Needs Development & How You Can Contribute

This repository already runs the core factory backbone, but reaching the **complete Design-to-Machine Furniture Super-App** needs help from developers and industry specialists!

1. **Design & 3D Parametric Configurator** — Browser-based cabinet/furniture builder (Three.js / React Three Fiber) wired directly to `backend/src/bom` and `bom-rules`.
2. **Online Storefront & Customer Portal** — Public e-commerce catalog, custom quote builder, and live order-status portal.
3. **~~Direct CAD/CAM & Screen-to-Machine CNC Post-Processors~~** — **Done!** Modular exporters in `backend/src/cutting/post-processors/` for **DXF**, **G-code (`.nc`)**, **Biesse `.cix`**, **Homag `.mpr`**, **SCM `.xxl`/`.xcs`**, and beam-saw **`.ptx`/`.saw`**.
4. **~~One-Command Docker Compose Deployment~~** — **Done!** Run `docker compose up --build` (verified in CI).
5. **ZATCA Phase 2 Live Fatoora Integration** — Backend done; the onboarding screen and credit notes are open (see ROADMAP). Integrated [`fatoority`](https://github.com/mqqz/fatoority) in PR #7 for CSR/CSID onboarding, ECDSA signing, hash chaining, local validation, and reporting/clearance.
6. **Offline-First Mobile / Tablet Shop-Floor App** — Resilient QR scanning and step confirmation on factory Wi-Fi dead zones.
7. **Automated Test Coverage** — Currently **12 backend** and **9 frontend** test files across 40+ modules; expanding Jest/Vitest/Playwright coverage is high impact *(great first issue!)*.
8. **Screenshots, Demo Walkthrough & EN/AR Localization Polish** — Capture clean UI screenshots, sample demo datasets, and refine Arabic RTL translations *(great first issue!)*.

See **[ROADMAP.md](ROADMAP.md)** for full milestones, codebase entry points, and required skills, and **[CONTRIBUTING.md](CONTRIBUTING.md)** for PR guidelines.

---

## Ecosystem Companion Repositories

- **[furniture-bom-system](https://github.com/moutaztaha/furniture-bom-system)** — Standalone Node/Express + React/Ant Design BOM, MRP, offcut & purchase-order system.
- **[3d-ultra](https://github.com/moutaztaha/3d-ultra)** — Local NVIDIA CUDA Image-to-3D, CNC Relief Studio, part segmentation, and DXF/CAD workspace.

---

## Project Structure

```text
furniture-factories-erp-sys/
├── backend/       # NestJS 10 API, 40+ ERP/MES modules, Prisma schema & migrations, Tesseract OCR
├── frontend/      # React 18 + Vite + Electron desktop UI, EN/AR i18next, QR scanner
├── shared/        # Shared TypeScript types and utilities
├── docs/          # QA and release notes
├── scripts/       # Build/update helper scripts
├── tools/         # Utility scripts
├── ROADMAP.md     # Detailed development roadmap & contributor tracks
└── .env.example   # Environment variable template
```

## Acknowledgments

- Special thanks to **[@mqqz](https://github.com/mqqz)** (author of [`fatoority`](https://github.com/mqqz/fatoority)) for PR #8 — fixing ZATCA Phase 2 onboarding/clearance, concurrency safety, Output VAT accounting, local QR rendering, and adding backend tests to CI.

## License

MIT License — see [LICENSE](LICENSE) for details.
