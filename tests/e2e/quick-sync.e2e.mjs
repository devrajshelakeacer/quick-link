import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
let playwright;
const candidatePaths = [
  process.env.PLAYWRIGHT_PATH,
  'playwright',
  '/usr/local/share/bun-global/node_modules/playwright',
].filter(Boolean);
for (const candidate of candidatePaths) {
  try {
    playwright = require(candidate);
    break;
  } catch {
    // try next candidate
  }
}
if (!playwright) {
  console.error(
    'Playwright (Node) is not installed in this environment.\n' +
      'Install it locally with: bun add -d playwright && bunx playwright install chromium\n' +
      'Or set PLAYWRIGHT_PATH to an existing Playwright installation.'
  );
  process.exit(1);
}

const CHROMIUM_EXECUTABLE =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
  '/home/appuser/.playwright/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function waitForHealth(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.innerWidth + 1,
    `Horizontal overflow detected at ${label}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
  );
}

async function main() {
  const serverDist = path.resolve(process.cwd(), 'dist/server.js');
  if (!fs.existsSync(serverDist)) {
    throw new Error('dist/server.js missing. Run `npm run build` before running browser E2E tests.');
  }

  const serverProc = spawn('node', [serverDist], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  serverProc.stdout.on('data', (d) => {
    serverLogs += d.toString();
  });
  serverProc.stderr.on('data', (d) => {
    serverLogs += d.toString();
  });

  const tmpWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quicksync-e2e-'));
  let browser;

  try {
    await waitForHealth(BASE_URL);
    console.log('[E2E] Production server ready at', BASE_URL);

    browser = await playwright.chromium.launch({
      executablePath: fs.existsSync(CHROMIUM_EXECUTABLE) ? CHROMIUM_EXECUTABLE : undefined,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const hostErrors = [];
    const guestErrors = [];
    hostPage.on('pageerror', (e) => hostErrors.push(e.message));
    guestPage.on('pageerror', (e) => guestErrors.push(e.message));

    // 1. Host opens Home & navigates to Pair
    await hostPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(hostPage, 'host-home');
    await hostPage.getByRole('link', { name: 'Pair device' }).first().click();
    await hostPage.waitForURL('**/pair');

    // Read generated 6-character pairing code from Host UI
    const codeSpan = hostPage.locator('section').filter({ hasText: 'Session ticket' }).locator('span.font-mono.text-4xl');
    await codeSpan.waitFor({ state: 'visible', timeout: 10000 });
    await hostPage.waitForFunction(
      () => {
        const el = document.querySelector('span.font-mono.text-4xl');
        return el && el.textContent && !el.textContent.includes('-');
      },
      { timeout: 10000 }
    );
    const pairingCode = (await codeSpan.textContent())?.trim();
    assert.ok(pairingCode && pairingCode.length === 6 && !pairingCode.includes('-'), `Invalid host pairing code: ${pairingCode}`);
    console.log('[E2E] Host pairing code:', pairingCode);

    // 2. Guest opens Pair on Mobile viewport & tests invalid code first
    await guestPage.goto(`${BASE_URL}/pair`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(guestPage, 'guest-pair-mobile');

    const firstSlot = guestPage.locator('#pair-code-0');
    await firstSlot.waitFor({ state: 'visible' });
    await firstSlot.fill('ZZZZZZ');
    await guestPage.getByRole('button', { name: /Connect to peer/i }).click();
    await guestPage.getByText(/No active pairing session matches that code/i).first().waitFor({ timeout: 8000 });
    console.log('[E2E] Invalid code failure state verified');

    // 3. Guest enters real Host pairing code
    await firstSlot.fill(pairingCode);
    await guestPage.getByRole('button', { name: /Connect to peer/i }).click();

    // 4. Host sees incoming pairing approval card and clicks Approve
    const approveBtn = hostPage.getByRole('button', { name: /^Approve$/i });
    await approveBtn.waitFor({ state: 'visible', timeout: 8000 });
    await approveBtn.click();

    // Wait for connected banner on both peers
    await hostPage.getByText(/Connected to /i).first().waitFor({ timeout: 10000 });
    await guestPage.getByText(/Connected to /i).first().waitFor({ timeout: 10000 });
    console.log('[E2E] Two-browser pairing & approval verified');

    // 5. Real Text Transfer
    await hostPage.getByRole('button', { name: /^Send files$/i }).click();
    await hostPage.waitForURL('**/send');
    await hostPage.getByRole('tab', { name: /^Text$/i }).click();
    const sampleText = 'Quick Sync real browser E2E text check — line 1\nLine 2 verified 100%.';
    await hostPage.locator('#send-text-area').fill(sampleText);
    await hostPage.getByRole('button', { name: /Send text/i }).click();

    await guestPage.locator('nav[aria-label="Mobile navigation"]').getByRole('link', { name: /Receive/i }).click();
    await guestPage.waitForURL('**/receive');
    await assertNoHorizontalOverflow(guestPage, 'guest-receive-mobile');
    await guestPage.locator('pre', { hasText: 'Quick Sync real browser E2E text check' }).waitFor({ timeout: 10000 });
    console.log('[E2E] Real text transfer verified');

    // 6. Real Link Transfer + External Link Confirmation Dialog
    await hostPage.getByRole('tab', { name: /^Link$/i }).click();
    await hostPage.locator('#send-link-url').fill('https://example.org/quick-sync-spec?test=1');
    await hostPage.locator('#send-link-title').fill('Quick Sync Spec');
    await hostPage.getByRole('button', { name: /Send link/i }).click();

    await guestPage.getByText('https://example.org/quick-sync-spec?test=1').waitFor({ timeout: 10000 });
    await guestPage.getByRole('button', { name: /Open link/i }).click();
    await guestPage.getByRole('heading', { name: /Open external link\?/i }).waitFor({ timeout: 5000 });
    await guestPage.getByRole('button', { name: /^Cancel$/i }).click();
    console.log('[E2E] Real link transfer & safe external link dialog verified');

    // 7. Real File Transfer + SHA-256 Verification + Actual Byte-for-Byte Download
    const payloadBytes = crypto.randomBytes(140 * 1024); // 140 KB across multiple 64KB chunks
    const payloadHash = sha256Buffer(payloadBytes);
    const payloadPath = path.join(tmpWorkDir, 'quicksync-e2e-payload.bin');
    fs.writeFileSync(payloadPath, payloadBytes);

    await hostPage.getByRole('tab', { name: /^Files$/i }).click();
    await hostPage.locator('input[type="file"]').setInputFiles(payloadPath);
    await hostPage.getByRole('button', { name: /Transmit 1 file/i }).click();

    // Guest accepts incoming file
    const payloadCard = guestPage.locator('article', { hasText: 'quicksync-e2e-payload.bin' });
    await payloadCard.waitFor({ timeout: 10000 });
    await payloadCard.getByRole('button', { name: /^Accept$/i }).click();

    // Wait for SHA-256 OK + Download link on Guest & Verified on Host
    await payloadCard.getByText(/SHA-256 OK/i).waitFor({ timeout: 15000 });
    const downloadPromise = guestPage.waitForEvent('download');
    await payloadCard.getByRole('link', { name: /^Download$/i }).click();
    const download = await downloadPromise;
    const savedPath = path.join(tmpWorkDir, 'downloaded-1.bin');
    await download.saveAs(savedPath);
    const downloadedHash = sha256Buffer(fs.readFileSync(savedPath));
    assert.equal(downloadedHash, payloadHash, 'Downloaded file SHA-256 must match uploaded file exactly');
    await hostPage.getByText(/VERIFIED/i).first().waitFor({ timeout: 10000 });
    console.log('[E2E] Real chunked file transfer & SHA-256 byte-for-byte integrity verified');

    // 8. Explicit Cloud Relay Encrypted Fallback Test
    const relayPayload = crypto.randomBytes(90 * 1024);
    const relayHash = sha256Buffer(relayPayload);
    const relayPath = path.join(tmpWorkDir, 'relay-fallback.bin');
    fs.writeFileSync(relayPath, relayPayload);

    await hostPage.locator('input[type="file"]').setInputFiles(relayPath);
    await hostPage.locator('select').selectOption('cloud-relay');
    await hostPage.getByRole('button', { name: /Transmit 1 file/i }).click();

    const relayCard = guestPage.locator('article', { hasText: 'relay-fallback.bin' });
    await relayCard.waitFor({ timeout: 10000 });
    await relayCard.getByRole('button', { name: /^Accept$/i }).click();
    await relayCard.getByText(/SHA-256 OK/i).waitFor({ timeout: 15000 });
    const relayDlPromise = guestPage.waitForEvent('download');
    await relayCard.getByRole('link', { name: /^Download$/i }).click();
    const relayDl = await relayDlPromise;
    const relaySavedPath = path.join(tmpWorkDir, 'downloaded-relay.bin');
    await relayDl.saveAs(relaySavedPath);
    assert.equal(sha256Buffer(fs.readFileSync(relaySavedPath)), relayHash, 'Encrypted Cloud Relay file bytes must match');
    console.log('[E2E] Encrypted AES-256-GCM cloud relay fallback verified');

    // 9. Transfer Rejection Test
    const rejectPath = path.join(tmpWorkDir, 'reject-me.txt');
    fs.writeFileSync(rejectPath, 'Should be declined');
    await hostPage.locator('input[type="file"]').setInputFiles(rejectPath);
    await hostPage.getByRole('button', { name: /Transmit 1 file/i }).click();

    const rejectCard = guestPage.locator('article', { hasText: 'reject-me.txt' });
    await rejectCard.waitFor({ timeout: 10000 });
    await rejectCard.getByRole('button', { name: /^Decline$/i }).click();
    await hostPage.getByText(/REJECTED/i).first().waitFor({ timeout: 10000 });
    console.log('[E2E] Transfer rejection verified');

    // 10. Transfer Cancellation Test
    const cancelPath = path.join(tmpWorkDir, 'cancel-me.txt');
    fs.writeFileSync(cancelPath, 'Should be cancelled');
    await hostPage.locator('input[type="file"]').setInputFiles(cancelPath);
    await hostPage.getByRole('button', { name: /Transmit 1 file/i }).click();

    const cancelCard = guestPage.locator('article', { hasText: 'cancel-me.txt' });
    await cancelCard.waitFor({ timeout: 10000 });
    await hostPage.getByRole('button', { name: /Cancel/i }).first().click();
    await hostPage.getByText(/CANCELLED/i).first().waitFor({ timeout: 10000 });
    await cancelCard.getByText(/Cancelled by peer/i).waitFor({ timeout: 10000 });
    console.log('[E2E] Transfer cancellation verified');

    // 11. Local History & Mobile Responsive Overflow Verification
    await guestPage.locator('nav[aria-label="Mobile navigation"]').getByRole('link', { name: /History/i }).click();
    await guestPage.waitForURL('**/history');
    await assertNoHorizontalOverflow(guestPage, 'guest-history-mobile');
    await guestPage.getByText('quicksync-e2e-payload.bin').first().waitFor({ timeout: 5000 });

    await guestPage.goto(`${BASE_URL}/settings`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(guestPage, 'guest-settings-mobile');

    assert.equal(hostErrors.length, 0, `Unexpected host page errors: ${hostErrors.join('; ')}`);
    assert.equal(guestErrors.length, 0, `Unexpected guest page errors: ${guestErrors.join('; ')}`);
    console.log('[E2E] ALL REAL BROWSER E2E ASSERTIONS PASSED');
  } finally {
    await browser?.close().catch(() => {});
    serverProc.kill('SIGTERM');
    fs.rmSync(tmpWorkDir, { recursive: true, force: true });
    if (serverLogs && process.env.DEBUG_E2E) {
      console.log(serverLogs);
    }
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
