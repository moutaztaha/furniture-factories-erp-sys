# PMS Update System

A simple two-step way to push code changes from your development PC to the live PC, without touching the database, .env files, uploads, or backups.

## How it works

1. **On your DEV PC**: build an update package (a single `.zip` file).
2. **On the LIVE PC**: run the apply-update script with that zip — it extracts the new code, reinstalls dependencies, rebuilds, and leaves all your data intact.

The system is location-independent. It works regardless of where the PMS folder lives on each PC, what the PC is named, or what the path looks like.

---

## Step 1 — Build the update package (DEV PC)

From the project root:

```bash
npm run package:update
```

You'll get a file like `pms-update-1.0.0-2026-05-24_11-30-15.zip` at the project root.

**What's inside the zip:**
- All source code (`backend/src`, `frontend/src`, `shared/src`)
- Prisma schema and migrations
- All `package.json` files
- All config files (tsconfig, vite.config, nest-cli.json, etc.)
- The `apply-update.js` script

**What's NOT inside (intentionally excluded):**
- `node_modules` (will be reinstalled fresh on the live PC)
- `.env` files (live PC keeps its own)
- `backend/backups/` (database backups stay)
- `backend/uploads/` (uploaded files stay)
- `dist/` folders (will be rebuilt on the live PC)
- Any `.dump`, `.log`, `.zip` files

---

## Step 2 — Apply the update (LIVE PC)

1. Copy the `.zip` file to the live PC's PMS folder root.
2. Run:

```bash
npm run apply:update -- pms-update-1.0.0-2026-05-24_11-30-15.zip
```

Or directly:

```bash
node scripts/apply-update.js pms-update-1.0.0-2026-05-24_11-30-15.zip
```

The script will:
1. **📸 Snapshot** — backup the current source files to `.update-snapshots/<timestamp>/` (in case you need to roll back)
2. **📂 Extract** — write the new files over the existing source, preserving `.env`, DB, uploads, backups
3. **📦 Install** — run `npm install` in case dependencies changed
4. **🔧 Build** — rebuild shared, backend, frontend, and regenerate Prisma client
5. **✅ Done** — tell you to restart your processes

---

## What's preserved on the live PC

These files/folders are **never touched** by the update:

- `.env` (root and per-workspace)
- `backend/.env`
- `frontend/.env`
- `backend/backups/` (database dump files)
- `backend/uploads/` (user-uploaded files)
- `backend/prisma/dev.db` (if using SQLite)
- `node_modules` folders (reinstalled, not deleted)
- `.git` folder

---

## Database migrations

By design, **the apply script does NOT run `prisma migrate deploy`**. This is intentional — you said you don't want migrations.

If you DO need to run a migration on the live PC after applying an update (because you changed the Prisma schema), do it manually:

```bash
cd backend
npx prisma migrate deploy
```

If you NEVER want migrations, just keep your schema changes minimal or do them via SQL directly.

---

## Rolling back

If something goes wrong after applying an update:

1. Look in `.update-snapshots/<timestamp>/` for the previous version of the source files
2. Copy them back manually over `backend/src`, `frontend/src`, `shared/src`
3. Re-run `npm install` and `npm run build`

The snapshot is a safety net — it captures the source folders before they were overwritten.

---

## Restart after update

The script doesn't restart your processes (it doesn't know how you run them). After the script finishes:

- **PM2**: `pm2 restart all`
- **Manual dev**: stop with Ctrl+C and run `npm run dev` again
- **Production**: restart your service / server

---

## Typical workflow

```
DEV PC:
  1. Make code changes
  2. Test locally
  3. npm run package:update
  4. Copy the .zip to a USB / network share / cloud

LIVE PC:
  1. Place .zip in PMS folder root
  2. node scripts/apply-update.js <filename.zip>
  3. Restart backend and frontend
  4. Done
```

No git, no SSH, no migration risk. Just two commands.
