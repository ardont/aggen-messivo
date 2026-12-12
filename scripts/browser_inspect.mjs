#!/usr/bin/env node
/**
 * Visual Browser Inspector for Frontend Agents & Testers.
 * Uses pinned Playwright runtime from FF-Windows-Bridge.
 * Captures console errors, evaluates page health, tests desktop and mobile viewports,
 * and saves screenshots to verification/screenshots/.
 */

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Load Playwright from pinned runtime
const PLAYWRIGHT_ENTRY = 'C:/Users/Maxim/AppData/Local/FF-Windows-Bridge/bridge-v3/node_modules/playwright/index.mjs';
let playwright;
try {
  playwright = await import(pathToFileURL(PLAYWRIGHT_ENTRY).href);
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: 'PLAYWRIGHT_RUNTIME_NOT_FOUND', details: e.message }));
  process.exit(1);
}

const { chromium } = playwright.default || playwright;

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    target: '',
    name: 'inspection_' + Date.now(),
    headed: false,
    mobile: false,
    desktop: false,
    both: true,
    waitMs: 1500,
    channel: 'chrome',
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--url' || arg === '-u') opts.target = args[++i];
    else if (arg === '--file' || arg === '-f') {
      const p = path.resolve(args[++i]);
      opts.target = 'file:///' + p.replace(/\\/g, '/');
    }
    else if (arg === '--name' || arg === '-n') opts.name = args[++i];
    else if (arg === '--headed') opts.headed = true;
    else if (arg === '--headless') opts.headed = false;
    else if (arg === '--mobile') { opts.mobile = true; opts.both = false; }
    else if (arg === '--desktop') { opts.desktop = true; opts.both = false; }
    else if (arg === '--both') opts.both = true;
    else if (arg === '--wait') opts.waitMs = parseInt(args[++i], 10) || 1500;
    else if (arg === '--channel') opts.channel = args[++i];
    else if (!opts.target && !arg.startsWith('-')) opts.target = arg;
  }

  if (!opts.target) {
    opts.target = 'http://localhost:8501'; // Default to Streamlit dashboard if unspecified
  }
  return opts;
}

const opts = parseArgs();
const screenshotsDir = path.join(ROOT, 'verification', 'screenshots');
if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

const VIEWPORTS = [];
if (opts.both || opts.desktop) {
  VIEWPORTS.push({
    name: 'desktop',
    width: 1280,
    height: 800,
    isMobile: false,
    deviceScaleFactor: 1
  });
}
if (opts.both || opts.mobile) {
  VIEWPORTS.push({
    name: 'mobile',
    width: 375,
    height: 667,
    isMobile: true,
    deviceScaleFactor: 2
  });
}

async function run() {
  const browser = await chromium.launch({
    channel: opts.channel,
    headless: !opts.headed,
    args: ['--no-sandbox', '--disable-gpu']
  });

  const results = {
    ok: true,
    target: opts.target,
    name: opts.name,
    viewports: [],
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    screenshots: []
  };

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        deviceScaleFactor: vp.deviceScaleFactor
      });

      const page = await context.newPage();

      page.on('console', msg => {
        if (msg.type() === 'error') {
          results.consoleErrors.push(`[${vp.name}] ${msg.text()}`);
        } else if (msg.type() === 'warning') {
          results.consoleWarnings.push(`[${vp.name}] ${msg.text()}`);
        }
      });

      page.on('pageerror', err => {
        results.pageErrors.push(`[${vp.name}] ${err.message}`);
      });

      let navStatus = 200;
      try {
        const resp = await page.goto(opts.target, { waitUntil: 'load', timeout: 30000 });
        if (resp) navStatus = resp.status();
      } catch (err) {
        // file:// navigation may not return a response object
        if (!opts.target.startsWith('file:')) {
          results.ok = false;
          results.navError = err.message;
        }
      }

      await page.waitForTimeout(opts.waitMs);

      const shotFile = `${opts.name}_${vp.name}.png`;
      const shotPath = path.join(screenshotsDir, shotFile);
      await page.screenshot({ path: shotPath, fullPage: true });

      const title = await page.title().catch(() => '');
      results.screenshots.push({
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        path: shotPath,
        file: shotFile,
        title,
        status: navStatus
      });

      await context.close();
    }
  } finally {
    await browser.close();
  }

  if (results.consoleErrors.length > 0 || results.pageErrors.length > 0) {
    results.ok = false;
  }

  return results;
}

run()
  .then(res => {
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  })
  .catch(err => {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  });
