# Furniture Factories ERP System — Development Roadmap & Contributor Guide

Our goal is to evolve **Furniture Factories ERP System** into the open-source **all-in-one ERP / MES Super-App for the furniture industry** — linking **Design → Commercial & Online Sales → Technical Office → CAD/CAM & CNC → Shop Floor → Quality Control → Finance & Delivery**.

Every track below lists what exists today, what still needs to be built, where to look in the codebase, and the skills that help most.

---

## Track 1: One-Command Docker & Deployment Setup *(Good First Issue)*
- **Current state:** Local setup requires installing Node.js and PostgreSQL manually.
- **Needs development:**
  - `docker-compose.yml` bundling PostgreSQL 16, Redis 7, NestJS backend, and Nginx-served frontend.
  - Multi-stage `Dockerfile`s for `backend/` and `frontend/`.
  - Automatic `prisma migrate deploy` + optional seed flag on startup.
- **Skills:** Docker, Docker Compose, Nginx, GitHub Actions.

---

## Track 2: CAD/CAM & Screen-to-Machine CNC Post-Processors *(High Impact)*
- **Current state:** `backend/src/cutting`, `backend/src/bom`, and `backend/src/bom-rules` handle panel dimensions, sheet-fit checks, and thickness substitution.
- **Needs development:**
  - Modular post-processor interface turning cut-list parts + machining ops (drilling, grooving, edge banding) into machine-ready files.
  - Exporters for: **DXF**, generic **G-code**, **Biesse CIX**, **Homag MPR**, **SCM XXL / XCS**, and beam-saw optimization formats (`.ptx` / `.saw`).
  - Part barcode/QR label generator synced with `tracking` and `WorkCenter`.
- **Codebase pointers:** `backend/src/cutting/`, `backend/src/bom/`, `backend/src/bom-rules/`.
- **Skills:** TypeScript, CAD/CAM geometry, CNC post-processing, woodworking manufacturing.

---

## Track 3: Web-Based 3D Parametric Furniture Configurator
- **Current state:** Parametric BOM templates and formula evaluator live in `backend/src/bom` and `frontend/src/pages/ProductConfig`.
- **Needs development:**
  - Interactive Three.js / React Three Fiber viewport inside `frontend/`.
  - Live width / height / depth / material / hardware sliders recalculating pricing and BOM in real time.
  - Export preview snapshots to orders and quotations.
- **Codebase pointers:** `frontend/src/pages/ProductConfig/`, `backend/src/product-config/`, `backend/src/bom/formula-evaluator.ts`.
- **Skills:** React, Three.js / R3F, TypeScript, parametric design.

---

## Track 4: Online Storefront & Customer Portal
- **Current state:** Internal sales, orders, and invoicing modules exist (`sales`, `orders`, `financials`).
- **Needs development:**
  - Public catalog and custom quote-request storefront consuming backend APIs.
  - Authenticated customer portal showing live shop-floor production stage milestones from `tracking`.
  - Optional payment gateway hooks (Stripe / Moyasar / HyperPay).
- **Codebase pointers:** `backend/src/sales/`, `backend/src/orders/`, `backend/src/tracking/`.
- **Skills:** React / Next.js, REST APIs, UX design.

---

## Track 5: ZATCA Phase 2 Live Fatoora Integration
- **Current state:** `backend/src/zatca/` already includes `zatca-xml.service.ts` and `zatca-qr.service.ts`.
- **Needs development:**
  - Complete UBL 2.1 XML validation, ECDSA cryptographic signing, and invoice hash chaining.
  - Onboarding flow for Compliance CSID & Production CSID.
  - Sandbox clearance/reporting submission tests against ZATCA Fatoora APIs.
- **Codebase pointers:** `backend/src/zatca/`, `frontend/src/pages/Financials/ZatcaInvoicesPage.tsx`.
- **Skills:** NestJS, cryptography/X.509, XML/UBL 2.1, Saudi e-invoicing compliance.

---

## Track 6: Offline-First Shop-Floor QR Mobile / Tablet Experience
- **Current state:** Web QR scanner works in `frontend/src/pages/WorkCenter` and `Tracking` while online.
- **Needs development:**
  - IndexedDB queue for offline scan events and automatic sync on reconnect.
  - Larger touch-friendly shop-floor kiosk UI optimized for dusty/gloved tablet use.
  - WebSocket conflict handling and operator shift handoff logs.
- **Codebase pointers:** `frontend/src/pages/WorkCenter/`, `frontend/src/pages/Tracking/`, `backend/src/tracking/`.
- **Skills:** React, PWA/Service Workers, IndexedDB, Socket.IO.

---

## Track 7: Automated Test Coverage & Quality Assurance *(Good First Issue)*
- **Current state:** 12 backend Jest test files and 9 frontend Vitest test files cover key BOM and workflow logic.
- **Needs development:**
  - Unit tests for `accounting`, `orders`, `cutting`, `inventory`, `hr`, `zatca`, and `workflows`.
  - Integration / E2E tests covering Order → BOM → Production Route → QR Scan → Invoice flow.
  - Optional `npm test` step added to `.github/workflows/ci.yml` once suites stabilize on CI.
- **Skills:** Jest, Vitest, Supertest, Playwright, TypeScript.

---

## Track 8: Documentation, Screenshots & EN/AR Localization *(Good First Issue)*
- **Current state:** Functional EN/AR i18next locales exist; README lacks screenshots and walkthrough GIFs.
- **Needs development:**
  - Add clean screenshots/GIFs under `docs/screenshots/` using demo seed data only.
  - Review and complete Arabic RTL layout and translation strings across all pages.
  - Add step-by-step video/markdown guides for factory supervisors and operators.
- **Codebase pointers:** `frontend/src/locales/`, `README.md`, `docs/`.
- **Skills:** Technical writing, Arabic/English translation, UI/UX.

---

## How to Claim a Task

1. Browse **[GitHub Issues](https://github.com/moutaztaha/furniture-factories-erp-sys/issues)** — start with anything labeled `good first issue` or `help wanted`.
2. Comment on the issue to avoid duplicate work.
3. Open a draft PR early if you want architecture feedback from a factory production perspective!
