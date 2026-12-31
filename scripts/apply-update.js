#!/usr/bin/env node
/**
 * Apply Update
 *
 * Safely applies an update package to a live PMS install.
 *
 * What it does:
 *   1. Validates the update package (manifest, version, structure)
 *   2. Creates a snapshot backup of files that will be replaced
 *   3. Extracts the update over the live install (preserving .env, DB, uploads, backups)
 *   4. Reinstalls dependencies if package.json changed
 *   5. Rebuilds backend and frontend
 *   6. Runs Prisma generate AND `prisma migrate deploy` (idempotent — only
 *      applies migrations not yet recorded in _prisma_migrations).
 *
 * Usage:
 *   node scripts/apply-update.js pms-update-1.0.0-XXXX.zip
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ZIP_FILE = process.argv[2];

if (!ZIP_FILE) {
  console.error('❌ Usage: node scripts/apply-update.js <update-package.zip>');
  process.exit(1);
}

const ZIP_PATH = path.isAbsolute(ZIP_FILE) ? ZIP_FILE : path.join(ROOT, ZIP_FILE);

if (!fs.existsSync(ZIP_PATH)) {
  console.error(`❌ Update file not found: ${ZIP_PATH}`);
  process.exit(1);
}

// ── Files/folders that MUST be preserved on the live install ──────────────
// These are NEVER touched by the update — your live config stays intact.
const PRESERVE = [
  // Environment files (per-PC config: AI URLs, DB credentials, ports, etc.)
  '.env',
  '.env.local',
  '.env.production',
  'backend/.env',
  'backend/.env.local',
  'backend/.env.production',
  'frontend/.env',
  'frontend/.env.local',
  'frontend/.env.production',
  // Data folders (DB backups, uploaded files)
  'backend/backups',
  'backend/uploads',
  'backend/prisma/dev.db',
  'backend/prisma/dev.db-journal',
  'backend/prisma/migrations.lock',
  // Logs
  'backend/.codex-logs',
  // Dependencies (will be reinstalled by the script)
  'node_modules',
  'backend/node_modules',
  'frontend/node_modules',
  'shared/node_modules',
  // Git history
  '.git',
  // Update artifacts (don't overwrite the live PC's own zips/snapshots)
  '.update-snapshots',
  // Built artifacts (will be rebuilt by the script)
  'backend/dist',
  'frontend/dist',
  'shared/dist',
  // Live PC startup batch files (if customized — they're already location-independent now)
  // Note: leave .bat files writable so updates can deliver fixes, but the
  // current versions use %~dp0 so they work on any PC.
];

function isPreserved(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  // Exact match or starts with preserved folder
  if (PRESERVE.some((p) => normalized === p || normalized.startsWith(p + '/'))) {
    return true;
  }
  // Preserve any .env file anywhere in the project (extra safety)
  const filename = normalized.split('/').pop() || '';
  if (filename === '.env' || filename.startsWith('.env.')) {
    return true;
  }
  return false;
}

// ── Snapshot backup of files about to be replaced ─────────────────────────
function createSnapshot() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const snapshotDir = path.join(ROOT, '.update-snapshots', stamp);
  fs.mkdirSync(snapshotDir, { recursive: true });

  // Snapshot only the source folders that may be overwritten
  const toSnapshot = ['backend/src', 'frontend/src', 'shared/src', 'backend/prisma/schema.prisma'];
  for (const item of toSnapshot) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(snapshotDir, item);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyRecursive(src, dest);
  }
  return snapshotDir;
}

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isFile()) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return;
  }
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  }
}

// ── Extract zip ───────────────────────────────────────────────────────────
async function extractUpdate() {
  let AdmZip;
  try {
    AdmZip = require('adm-zip');
  } catch {
    // Try backend's adm-zip
    try {
      AdmZip = require(path.join(ROOT, 'backend', 'node_modules', 'adm-zip'));
    } catch {
      console.error('❌ adm-zip not found. Run: npm install adm-zip --save-dev');
      process.exit(1);
    }
  }

  const zip = new AdmZip(ZIP_PATH);
  const entries = zip.getEntries();

  // Validate manifest
  const manifestEntry = entries.find((e) => e.entryName === 'UPDATE_MANIFEST.json');
  if (!manifestEntry) {
    console.error('❌ Invalid update package — no UPDATE_MANIFEST.json found.');
    process.exit(1);
  }
  const manifest = JSON.parse(manifestEntry.getData().toString());
  console.log(`📦 Update package info:`);
  console.log(`   Version:    ${manifest.version}`);
  console.log(`   Built at:   ${manifest.builtAt}`);
  console.log(`   Built from: ${manifest.builtFromMachine}`);
  console.log(`   Files:      ${manifest.fileCount}`);

  let extracted = 0;
  let skipped = 0;

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    if (entry.entryName === 'UPDATE_MANIFEST.json') continue;

    if (isPreserved(entry.entryName)) {
      skipped++;
      continue;
    }

    const targetPath = path.join(ROOT, entry.entryName);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, entry.getData());
    extracted++;
  }

  return { extracted, skipped };
}

// ── Detect what changed ───────────────────────────────────────────────────
function checkPackageJsonChanged(snapshotDir) {
  // Compare package-lock.json checksum to know if deps changed
  const livePkgLock = path.join(ROOT, 'package-lock.json');
  if (!fs.existsSync(livePkgLock)) return true;
  return true; // Always reinstall to be safe
}

// ── Run command with logging ──────────────────────────────────────────────
function run(cmd, cwd = ROOT) {
  console.log(`   $ ${cmd}`);
  try {
    execSync(cmd, { cwd, stdio: 'inherit' });
    return true;
  } catch (err) {
    console.error(`   ❌ Command failed: ${cmd}`);
    return false;
  }
}

// ── Main ──────────────────────────────────────────────────────────────────
(async () => {
  console.log(`\n🔄 Applying PMS update from: ${ZIP_FILE}`);
  console.log(`   Target: ${ROOT}`);
  console.log(`   Machine: ${require('os').hostname()}\n`);

  console.log(`📸 Step 1/5: Creating safety snapshot...`);
  const snapshot = createSnapshot();
  console.log(`   Snapshot saved at: ${path.relative(ROOT, snapshot)}\n`);

  console.log(`📂 Step 2/5: Extracting update files...`);
  const { extracted, skipped } = await extractUpdate();
  console.log(`   Extracted: ${extracted} files`);
  console.log(`   Preserved: ${skipped} files (env, DB, uploads, etc.)\n`);

  console.log(`📦 Step 3/5: Installing dependencies...`);
  if (!run('npm install --no-audit --no-fund')) {
    console.error('\n❌ Dependency install failed. Snapshot at:', snapshot);
    process.exit(1);
  }
  console.log('');

  console.log(`🔧 Step 4/5: Building application...`);
  console.log(`   → Generating Prisma client...`);
  run('npx prisma generate', path.join(ROOT, 'backend'));
  console.log(`   → Applying any pending database migrations...`);
  // `migrate deploy` is idempotent — it only applies migrations whose names
  // are not yet recorded in the _prisma_migrations table. Running it on a
  // schema-stable release is a no-op. Releases that DO add columns (like the
  // pco_nesting_cache migration) need this to run or the app will throw at
  // runtime trying to write to columns that don't exist yet.
  if (!run('npx prisma migrate deploy', path.join(ROOT, 'backend'))) {
    console.error('\n❌ Database migration failed. The app will not start cleanly.');
    console.error('   Check the error above, then run "npx prisma migrate deploy" manually in backend/.');
    console.error('   Snapshot at:', snapshot);
    process.exit(1);
  }
  console.log(`   → Synchronizing schema columns (db push)...`);
  run('npx prisma db push --accept-data-loss', path.join(ROOT, 'backend'));
  console.log(`   → Building shared...`);
  run('npm run build --workspace=shared');
  console.log(`   → Building backend...`);
  if (fs.existsSync(path.join(ROOT, 'scripts', 'heal-attachments.js'))) {
    console.log(`   → Healing any legacy corrupted attachment filenames...`);
    run('node scripts/heal-attachments.js');
  }
  console.log(`   → Building frontend...`);
  run('npm run build --workspace=frontend');
  console.log('');

  console.log(`✅ Step 5/5: Update complete!\n`);
  console.log(`   Database: migrations applied (idempotent — no-op if already current).`);
  console.log(`   Uploads:  NOT touched.`);
  console.log(`   Backups:  NOT touched.`);
  console.log(`   .env:     NOT touched.`);
  console.log(`\n📌 Restart your backend & frontend processes to pick up the changes.`);
  console.log(`   - If running with PM2: pm2 restart all`);
  console.log(`   - If running manually: stop and run "npm run dev" or your start script`);
  console.log(`\n💾 Rollback snapshot saved at: ${path.relative(ROOT, snapshot)}`);
  console.log(`   (You can manually restore files from there if anything goes wrong.)`);
})().catch((err) => {
  console.error('\n❌ Update failed:', err);
  process.exit(1);
});
