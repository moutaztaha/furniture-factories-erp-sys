#!/usr/bin/env node
/**
 * Build Update Package
 *
 * Packages all source/build files needed to upgrade a live install.
 * EXCLUDES: node_modules, .env, backups/, uploads/, database files, logs.
 *
 * Output: pms-update-<version>-<timestamp>.zip in the project root.
 *
 * Usage:
 *   node scripts/build-update-package.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0';
const TIMESTAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUTPUT_NAME = `pms-update-${VERSION}-${TIMESTAMP}.zip`;
const OUTPUT_PATH = path.join(ROOT, OUTPUT_NAME);

// What to include (relative to project root)
const INCLUDE = [
  'package.json',
  'package-lock.json',
  '.env.example',
  'shared/package.json',
  'shared/src',
  'shared/tsconfig.json',
  'backend/package.json',
  'backend/nest-cli.json',
  'backend/src',
  'backend/prisma/schema.prisma',
  'backend/prisma/catch-up.sql',
  'backend/prisma/migrations',
  'backend/prisma/seed.ts',
  'backend/prisma/seed-formulas.ts',
  'backend/tsconfig.json',
  'backend/tsconfig.build.json',
  'frontend/package.json',
  'frontend/index.html',
  'frontend/vite.config.ts',
  'frontend/tsconfig.json',
  'frontend/tsconfig.node.json',
  'frontend/src',
  'frontend/public',
  'scripts/apply-update.js',
  'scripts/heal-attachments.js',
];

// Patterns to exclude even within INCLUDE paths
// These are NEVER packaged — keeps DEV PC config out of the update zip
const EXCLUDE_PATTERNS = [
  /node_modules/,
  /\.env$/,                      // any .env file (root or nested)
  /\.env\./,                     // .env.local, .env.production, etc.
  /[\\\/]backups[\\\/]/,         // backend/backups/
  /[\\\/]uploads[\\\/]/,         // backend/uploads/
  /\.codex-logs/,                // dev logs
  /\.update-snapshots/,          // rollback snapshots
  /\.dump$/,                     // db dumps
  /\.dump\.meta\.json$/,
  /pms-update-.*\.zip$/,         // don't bundle previous update zips
  /\.zip$/,                      // any zip
  /\.log$/,                      // log files
  /[\\\/]dist[\\\/]/,            // built artifacts (rebuilt on live PC)
  /\.cache/,
  /\.tmp/,
  /update\.log$/,                // live PC's update log
];

function shouldExclude(relPath) {
  return EXCLUDE_PATTERNS.some((p) => p.test(relPath));
}

function listFiles(absPath, baseDir, out = []) {
  if (!fs.existsSync(absPath)) return out;
  const stat = fs.statSync(absPath);
  const rel = path.relative(baseDir, absPath);
  if (shouldExclude(rel)) return out;

  if (stat.isFile()) {
    out.push(absPath);
    return out;
  }
  if (stat.isDirectory()) {
    const entries = fs.readdirSync(absPath);
    for (const entry of entries) {
      listFiles(path.join(absPath, entry), baseDir, out);
    }
  }
  return out;
}

function collectFiles() {
  const files = [];
  for (const inc of INCLUDE) {
    const absPath = path.join(ROOT, inc);
    if (!fs.existsSync(absPath)) {
      console.warn(`  ! Skipping missing: ${inc}`);
      continue;
    }
    listFiles(absPath, ROOT, files);
  }
  return files;
}

function loadAdmZip() {
  // Try multiple locations since this might run from dev or live PC
  const tryPaths = [
    'adm-zip',
    path.join(ROOT, 'node_modules', 'adm-zip'),
    path.join(ROOT, 'backend', 'node_modules', 'adm-zip'),
  ];
  for (const p of tryPaths) {
    try {
      return require(p);
    } catch {
      // continue
    }
  }
  return null;
}

function createZip(files) {
  const AdmZip = loadAdmZip();
  if (!AdmZip) {
    console.error('ERROR: adm-zip package not found.');
    console.error('   Run: npm install adm-zip --save-dev');
    process.exit(1);
  }

  const zip = new AdmZip();

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const dirInZip = path.dirname(rel);
    const fileName = path.basename(rel);
    zip.addLocalFile(file, dirInZip === '.' ? '' : dirInZip, fileName);
  }

  // Add manifest
  const manifest = {
    version: VERSION,
    builtAt: new Date().toISOString(),
    builtFromMachine: require('os').hostname(),
    fileCount: files.length,
  };
  zip.addFile('UPDATE_MANIFEST.json', Buffer.from(JSON.stringify(manifest, null, 2)));

  zip.writeZip(OUTPUT_PATH);
  return fs.statSync(OUTPUT_PATH).size;
}

(async () => {
  console.log(`Building PMS update package v${VERSION}...`);
  console.log(`   Source: ${ROOT}`);

  console.log(`   Collecting files...`);
  const files = collectFiles();
  console.log(`   Found ${files.length} files to include.`);

  console.log(`   Compressing...`);
  const bytes = createZip(files);
  const sizeMB = (bytes / 1024 / 1024).toFixed(2);

  console.log(`\nUpdate package created:`);
  console.log(`   File: ${OUTPUT_NAME}`);
  console.log(`   Size: ${sizeMB} MB`);
  console.log(`   Path: ${OUTPUT_PATH}`);
  console.log(`\nTo apply on the live PC:`);
  console.log(`   1. Copy ${OUTPUT_NAME} to the live PC`);
  console.log(`   2. Place it inside the live PMS folder root`);
  console.log(`   3. Run: node scripts/apply-update.js ${OUTPUT_NAME}`);
})().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
