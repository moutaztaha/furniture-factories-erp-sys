# Furniture Factories ERP System — Development Roadmap & Contributor Guide

Our goal is to evolve **Furniture Factories ERP System** into the open-source **all-in-one ERP / MES Super-App for the furniture industry** — linking **Design → Commercial & Online Sales → Technical Office → CAD/CAM & CNC → Shop Floor → Quality Control → Finance & Delivery**.

Every track below lists what exists today, what still needs to be built, where to look in the codebase, and the skills that help most.

---

## Track 1: One-Command Docker & Deployment Setup *(Completed)*
- **Status:** **Done!** Run `docker compose up --build` to start PostgreSQL 16, Redis 7, NestJS backend (auto-migrations + optional `AUTO_SEED=true`), and Nginx-served React frontend — verified on every push by the `docker-smoke` CI job.
- **Future enhancements:** Optional HTTPS reverse-proxy profile (Caddy/Traefik) and published GHCR container images.

---

## Track 2: CAD/CAM & Screen-to-Machine CNC Post-Processors *(Completed)*
- **Status:** **Done!** Added modular post-processor registry in `backend/src/cutting/post-processors/` supporting **8 formats**:
  - **AutoCAD DXF** (`.dxf`) — layered sheet outline, panel cuts, drilling, grooving, and labels
  - **Generic CNC G-code** (`.nc`) — metric 3-axis router toolpaths
  - **Biesse bSolid / BiesseWorks** (`.cix`)
  - **Homag WoodWOP 4.0** (`.mpr`)
  - **SCM Xilog** (`.xxl`) & **Maestro** (`.xcs`)
  - **Beam Saw** PTX v1.09 (`.ptx`) & generic structured saw list (`.saw`)
- **Endpoints:** `GET /api/v1/cutting/export/formats`, `GET /api/v1/cutting/export/:format/:batchId`, `POST /api/v1/cutting/export/:format`
- **Tests:** `backend/src/cutting/post-processors/post-processors.spec.ts` (8 unit tests)
- **Future enhancements:** Machine-specific tool library mapping, drilling/grooving op auto-generation from hardware rules, and real-controller CAM dry-run profiles.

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

## Track 5: ZATCA Phase 2 Live Fatoora Integration *(Backend done, screens and credit notes open)*
- **Status:** Integrated [`fatoority`](https://github.com/mqqz/fatoority) (`v0.9.0`) in PR #7 with:
  - CSR & ECDSA key generation (`POST /api/v1/zatca/onboard/csr`)
  - Compliance & Production CSID onboarding (`POST /api/v1/zatca/onboard/compliance`, `POST /api/v1/zatca/onboard/production`)
  - UBL 2.1 XML signing, canonical hash chaining (`ICV` / `PIH`), and local 257-rule validation (`POST /api/v1/zatca/validate/:id`)
  - Live Fatoora reporting & clearance submission with `ClearanceDisabledError` fallback
  - Secret masking on `GET /api/v1/zatca/config` and unit/WASM tests in `backend/src/zatca/zatca.service.spec.ts`
- **How to use it:** Save the seller details, then call `onboard/csr`, `onboard/compliance` (with the OTP of the Fatoora portal) and `onboard/production`, which also sends ZATCA's compliance samples. E-invoices can be issued after that. Use `SIMULATION` for tests: the developer sandbox (`NON_PRODUCTION`) can rehearse the onboarding, but its certificate does not fit your key, so it cannot issue.
- **Future enhancements:** Frontend onboarding wizard and buyer details for standard invoices, credit and debit notes, encryption of the stored private key, a queue that reports simplified invoices within 24 hours, and live Fatoora integration tests.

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
