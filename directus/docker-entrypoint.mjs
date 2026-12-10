#!/usr/bin/env node
/**
 * Single-container Directus 11 entrypoint:
 * 1. Ensures persistent directories (/directus/database, /directus/uploads) exist and are writable by uid 1000 (node).
 * 2. Runs `directus bootstrap` directly (without npx /root/.npm cache issues).
 * 3. Starts Directus 11 server as `node` (uid 1000) with graceful SIGTERM/SIGINT forwarding.
 * 4. Once Directus responds healthy, automatically runs idempotent SB schema + seed (production or dev).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = process.env.PORT || '8055';
const DB_DIR = path.dirname(process.env.DB_FILENAME || '/directus/database/data.db');
const UPLOADS_DIR = process.env.STORAGE_LOCAL_ROOT || '/directus/uploads';
const NODE_UID = 1000;
const NODE_GID = 1000;
const IS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;

function chownRecursive(target, uid, gid) {
  if (!fs.existsSync(target)) return;
  try {
    fs.chownSync(target, uid, gid);
  } catch {
    return;
  }
  const st = fs.statSync(target);
  if (st.isDirectory()) {
    for (const entry of fs.readdirSync(target)) {
      chownRecursive(path.join(target, entry), uid, gid);
    }
  }
}

function childEnv(extraEnv = {}) {
  return {
    ...process.env,
    ...(IS_ROOT ? { HOME: '/home/node', USER: 'node', LOGNAME: 'node', npm_config_cache: '/tmp/.npm' } : {}),
    ...extraEnv,
  };
}

function directusCommand(subcommand) {
  const candidates = [
    ['/directus/node_modules/.bin/directus', [subcommand]],
    ['/directus/node_modules/directus/cli.js', null],
    ['/usr/local/bin/directus', [subcommand]],
  ];
  if (fs.existsSync(candidates[0][0])) return candidates[0];
  if (fs.existsSync(candidates[1][0])) return [process.execPath, [candidates[1][0], subcommand]];
  if (fs.existsSync(candidates[2][0])) return candidates[2];
  return ['npx', ['--yes', 'directus', subcommand]];
}

function runCmd(cmd, args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      env: childEnv(extraEnv),
      ...(IS_ROOT ? { uid: NODE_UID, gid: NODE_GID } : {}),
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function waitForHealth(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  const url = `http://127.0.0.1:${PORT}/server/health`;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep polling until Directus finishes booting
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for Directus health endpoint at ${url}`);
}

async function main() {
  const dbClient = (process.env.DB_CLIENT || 'sqlite3').toLowerCase();
  if (dbClient === 'sqlite3') {
    fs.mkdirSync(DB_DIR, { recursive: true });
    if (IS_ROOT) chownRecursive(DB_DIR, NODE_UID, NODE_GID);
  }
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (IS_ROOT) {
    chownRecursive(UPLOADS_DIR, NODE_UID, NODE_GID);
  }

  console.log(`[sb-lts] Bootstrapping Directus 11 (${dbClient})...`);
  const [bootCmd, bootArgs] = directusCommand('bootstrap');
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await runCmd(bootCmd, bootArgs);
      break;
    } catch (err) {
      if (attempt === 5) throw err;
      console.warn(`[sb-lts] Bootstrap attempt ${attempt} failed (${err.message}); retrying in 2s...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  console.log(`[sb-lts] Starting Directus 11 on port ${PORT}...`);
  const [startCmd, startArgs] = directusCommand('start');
  const directus = spawn(startCmd, startArgs, {
    stdio: 'inherit',
    env: childEnv(),
    ...(IS_ROOT ? { uid: NODE_UID, gid: NODE_GID } : {}),
  });

  const forward = (sig) => {
    if (!directus.killed) directus.kill(sig);
  };
  process.on('SIGTERM', () => forward('SIGTERM'));
  process.on('SIGINT', () => forward('SIGINT'));

  directus.on('exit', (code, signal) => {
    if (signal) process.exit(0);
    process.exit(code ?? 0);
  });

  if (process.env.AUTO_SETUP !== 'false') {
    waitForHealth()
      .then(async () => {
        const setupEnv = {
          DIRECTUS_URL: `http://127.0.0.1:${PORT}`,
          DIRECTUS_ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
          DIRECTUS_ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
        };
        if (!setupEnv.DIRECTUS_ADMIN_EMAIL || !setupEnv.DIRECTUS_ADMIN_PASSWORD) {
          console.warn('[sb-lts] ADMIN_EMAIL / ADMIN_PASSWORD not set; skipping automatic schema/seed.');
          return;
        }
        console.log('[sb-lts] Applying SB Legislative schema & policies...');
        await runCmd(process.execPath, ['/directus/sb-setup/schema.mjs'], setupEnv);

        const seedMode = (process.env.SEED_MODE || 'production').toLowerCase();
        const seedScript = seedMode === 'dev' ? '/directus/sb-setup/seed-dev.mjs' : '/directus/sb-setup/seed-production.mjs';
        console.log(`[sb-lts] Running ${seedMode} seed...`);
        await runCmd(process.execPath, [seedScript], setupEnv);

        console.log('[sb-lts] Ensuring database performance indexes...');
        await runCmd(process.execPath, ['/directus/sb-setup/apply-indexes.mjs']).catch((err) => {
          console.warn('[sb-lts] Index step skipped:', err.message);
        });
        console.log('[sb-lts] Setup complete. App is ready.');
      })
      .catch((err) => {
        console.error('[sb-lts] Auto-setup error:', err.message);
      });
  }
}

main().catch((err) => {
  console.error('[sb-lts] Fatal startup error:', err);
  process.exit(1);
});
