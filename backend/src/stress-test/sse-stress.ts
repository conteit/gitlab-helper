/**
 * SSE Stress Test Script
 *
 * Simulates realistic SSE load patterns to verify the backend handles
 * connection churn, zombie cleanup, and broadcast fan-out without CPU exhaustion.
 *
 * Modes:
 *   churn    — continuously open/destroy connections (simulates tab refreshes, network drops)
 *   hold     — open N connections and hold them (baseline idle test)
 *   tsunami  — open N connections, abruptly kill them all, repeat in waves
 *
 * Usage:
 *   npx tsx backend/src/stress-test/sse-stress.ts
 */

import * as http from 'node:http';
import * as https from 'node:https';
import * as readline from 'node:readline';
import { URL } from 'node:url';

// ── Helpers ──────────────────────────────────────────────────────────

function ask(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const stdout = process.stdout;
    const stdin = process.stdin;

    stdout.write(prompt);

    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    let buf = '';
    const onData = (ch: Buffer) => {
      const c = ch.toString('utf8');
      if (c === '\n' || c === '\r') {
        stdin.setRawMode(wasRaw);
        stdin.removeListener('data', onData);
        stdin.pause();
        stdout.write('\n');
        resolve(buf);
      } else if (c === '\u0003') {
        stdin.setRawMode(wasRaw);
        process.exit(130);
      } else if (c === '\u007F' || c === '\b') {
        if (buf.length > 0) {
          buf = buf.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        buf += c;
        stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

// ── HTTP helpers ─────────────────────────────────────────────────────

interface RequestResult {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function httpRequest(
  url: URL,
  options: https.RequestOptions,
  body?: string,
): Promise<RequestResult> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(url, options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Stats ────────────────────────────────────────────────────────────

const stats = {
  opened: 0,
  active: 0,
  destroyed: 0,
  heartbeats: 0,
  messages: 0,
  errors: 0,
  waves: 0,
};

let statsTimer: ReturnType<typeof setInterval> | undefined;

function printStats(): void {
  process.stdout.write(
    `\r[live] Active: ${stats.active} | Opened: ${stats.opened} | Destroyed: ${stats.destroyed} | HB: ${stats.heartbeats} | Msgs: ${stats.messages} | Errs: ${stats.errors} | Waves: ${stats.waves}   `,
  );
}

// ── SSE connection manager ───────────────────────────────────────────

const connections = new Set<http.ClientRequest>();
let stopping = false;

function openSseConnection(baseUrl: URL, cookie: string): http.ClientRequest {
  const sseUrl = new URL('/api/actions/stream', baseUrl);
  const mod = sseUrl.protocol === 'https:' ? https : http;

  const req = mod.get(
    sseUrl,
    {
      headers: {
        Cookie: cookie,
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      rejectUnauthorized: false,
    },
    (res) => {
      if (res.statusCode !== 200) {
        stats.errors++;
        connections.delete(req);
        return;
      }

      stats.opened++;
      stats.active++;

      let buffer = '';
      res.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const line of lines) {
          if (line.startsWith('data:')) {
            const payload = line.slice(5).trim();
            if (payload === '' || payload === '""') {
              stats.heartbeats++;
            } else {
              stats.messages++;
            }
          }
        }
      });

      res.on('end', () => {
        stats.active--;
        connections.delete(req);
      });

      res.on('error', () => {
        stats.active--;
        stats.errors++;
        connections.delete(req);
      });
    },
  );

  req.on('error', () => {
    stats.errors++;
    connections.delete(req);
  });

  connections.add(req);
  return req;
}

function destroyConnection(req: http.ClientRequest): void {
  req.destroy();
  connections.delete(req);
  stats.destroyed++;
}

function closeAllConnections(): void {
  for (const req of connections) {
    req.destroy();
  }
  stats.destroyed += connections.size;
  connections.clear();
}

// ── Stress modes ─────────────────────────────────────────────────────

/**
 * CHURN mode: continuously open connections and abruptly destroy random ones.
 * Maintains ~targetCount active connections while cycling through new ones.
 * This simulates users refreshing tabs, network blips, mobile backgrounding.
 */
async function runChurn(
  baseUrl: URL,
  cookie: string,
  targetCount: number,
  churnIntervalMs: number,
): Promise<void> {
  console.log(`[churn] Ramping up to ${targetCount} connections...`);

  // Initial ramp-up
  for (let i = 0; i < targetCount && !stopping; i++) {
    openSseConnection(baseUrl, cookie);
    await sleep(50);
  }

  console.log(`[churn] Cycling connections every ${churnIntervalMs}ms...\n`);

  while (!stopping) {
    await sleep(churnIntervalMs);
    if (stopping) break;

    // Kill a random batch (10-30% of active connections)
    const killCount = Math.max(1, Math.floor(connections.size * (0.1 + Math.random() * 0.2)));
    const toKill = [...connections].slice(0, killCount);
    for (const req of toKill) {
      destroyConnection(req);
    }

    // Replace with new connections
    for (let i = 0; i < killCount && !stopping; i++) {
      openSseConnection(baseUrl, cookie);
      // No delay — rapid reconnect is the stress scenario
    }

    stats.waves++;
  }
}

/**
 * HOLD mode: open N connections and hold them. Good baseline to compare CPU
 * with churn/tsunami. Press Ctrl+C to close all and observe CPU recovery.
 */
async function runHold(
  baseUrl: URL,
  cookie: string,
  count: number,
  rampDelayMs: number,
): Promise<void> {
  console.log(`[hold] Opening ${count} connections (ramp-up: ${rampDelayMs}ms)...\n`);

  for (let i = 0; i < count && !stopping; i++) {
    openSseConnection(baseUrl, cookie);
    if (i < count - 1) {
      await sleep(rampDelayMs);
    }
  }

  console.log(`[hold] All connections open. Holding until Ctrl+C...\n`);
}

/**
 * TSUNAMI mode: repeatedly open N connections, hold briefly, then kill them ALL
 * at once. This is the worst-case scenario — mass simultaneous disconnects
 * creating many zombies at once.
 */
async function runTsunami(
  baseUrl: URL,
  cookie: string,
  waveSize: number,
  holdTimeMs: number,
  pauseBetweenMs: number,
): Promise<void> {
  console.log(`[tsunami] Wave size: ${waveSize}, hold: ${holdTimeMs}ms, pause: ${pauseBetweenMs}ms\n`);

  while (!stopping) {
    // Open a wave of connections rapidly
    for (let i = 0; i < waveSize && !stopping; i++) {
      openSseConnection(baseUrl, cookie);
    }

    stats.waves++;
    console.log(`\n[tsunami] Wave ${stats.waves}: ${waveSize} connections opened`);

    // Hold them open
    await sleep(holdTimeMs);
    if (stopping) break;

    // Kill them ALL at once — worst-case zombie scenario
    console.log(`[tsunami] Wave ${stats.waves}: destroying all ${connections.size} connections`);
    closeAllConnections();

    // Pause to observe CPU recovery
    if (!stopping) {
      console.log(`[tsunami] Pausing ${pauseBetweenMs}ms (observe CPU in docker stats)...`);
      await sleep(pauseBetweenMs);
    }
  }
}

// ── Main ─────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  let rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('=== SSE Stress Test ===\n');

    const rawUrl = await ask(rl, 'Base URL: ');
    const baseUrl = new URL(rawUrl.trim().replace(/\/+$/, ''));

    const username = await ask(rl, 'Username: ');
    rl.close();
    const password = await askHidden('Password: ');
    rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    console.log('\nModes:');
    console.log('  1) churn   — continuous open/destroy cycle (realistic browser churn)');
    console.log('  2) hold    — open N connections and hold (idle baseline)');
    console.log('  3) tsunami — open wave, kill all at once, repeat (worst-case zombies)');
    const modeStr = await ask(rl, '\nMode [1]: ');
    const modeNum = parseInt(modeStr, 10) || 1;
    const mode = modeNum === 3 ? 'tsunami' : modeNum === 2 ? 'hold' : 'churn';

    const connCountStr = await ask(rl, 'Number of SSE connections [50]: ');
    const connCount = parseInt(connCountStr, 10) || 50;

    console.log();

    // ── Authenticate ──
    process.stdout.write('Authenticating... ');

    const loginUrl = new URL('/api/auth/login', baseUrl);
    const loginBody = JSON.stringify({ username: username.trim(), password });

    const loginRes = await httpRequest(loginUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(loginBody),
      },
      rejectUnauthorized: false,
    }, loginBody);

    if (loginRes.statusCode !== 200) {
      console.log('FAILED');
      console.error(`Login failed (${loginRes.statusCode}): ${loginRes.body}`);
      process.exit(1);
    }

    const setCookies = loginRes.headers['set-cookie'];
    if (!setCookies) {
      console.log('FAILED');
      console.error('No set-cookie header in login response');
      process.exit(1);
    }

    const sidCookie = setCookies
      .map((c) => c.split(';')[0])
      .find((c) => c.startsWith('sid='));

    if (!sidCookie) {
      console.log('FAILED');
      console.error('No sid cookie found in login response');
      process.exit(1);
    }

    console.log('OK (session obtained)');
    console.log(`Running in ${mode} mode with ${connCount} connections\n`);

    statsTimer = setInterval(printStats, 500);

    // ── Ctrl+C handler ──
    const stopPromise = new Promise<void>((resolve) => {
      const handler = () => {
        stopping = true;
        process.removeListener('SIGINT', handler);
        resolve();
      };
      process.on('SIGINT', handler);
    });

    // ── Run selected mode ──
    let modePromise: Promise<void>;
    switch (mode) {
      case 'churn':
        modePromise = runChurn(baseUrl, sidCookie, connCount, 500);
        break;
      case 'hold':
        modePromise = runHold(baseUrl, sidCookie, connCount, 100);
        break;
      case 'tsunami':
        modePromise = runTsunami(baseUrl, sidCookie, connCount, 5_000, 10_000);
        break;
      default:
        throw new Error(`Unknown mode: ${mode}`);
    }

    console.log('Press Ctrl+C to stop...\n');
    await Promise.race([modePromise, stopPromise]);

    // ── Shutdown ──
    console.log('\n\nClosing all connections...');
    if (statsTimer) clearInterval(statsTimer);
    closeAllConnections();

    await sleep(500);

    console.log(
      `\nDone. Summary:\n` +
      `  Mode:       ${mode}\n` +
      `  Opened:     ${stats.opened}\n` +
      `  Destroyed:  ${stats.destroyed}\n` +
      `  Active:     ${stats.active}\n` +
      `  Heartbeats: ${stats.heartbeats}\n` +
      `  Messages:   ${stats.messages}\n` +
      `  Errors:     ${stats.errors}\n` +
      `  Waves:      ${stats.waves}\n`,
    );
  } finally {
    rl.close();
    if (statsTimer) clearInterval(statsTimer);
    closeAllConnections();
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
