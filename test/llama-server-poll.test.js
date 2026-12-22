import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { healthPollDelay, runLlamaServerBenchmark } from '../src/core/llama-server.js';

const CANDIDATE = {
  ctx: 4096,
  fullOffload: true,
  gpuLayers: 32,
  batch: 512,
  ubatch: 512,
  threads: 4,
  parallel: 1,
  kvType: 'q8_0',
  flashAttention: true,
  tensorSplit: [1],
};

test('healthPollDelay progresses 50 -> 100 -> 250 -> 500 ms and caps at 500 ms (US-04 / AC-02)', () => {
  assert.equal(healthPollDelay(0), 50);
  assert.equal(healthPollDelay(1), 100);
  assert.equal(healthPollDelay(2), 250);
  assert.equal(healthPollDelay(3), 500);
  assert.equal(healthPollDelay(4), 500);
  assert.equal(healthPollDelay(10), 500);
});

test('runLlamaServerBenchmark polls /health with progressive backoff and finishes benchmark cleanly (US-04 / AC-02, AC-03)', { skip: process.platform === 'win32' }, async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'llmtuner-poll-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const scriptPath = path.join(dir, 'fake-llama.mjs');
  const scriptSource = `#!/usr/bin/env node
import http from 'node:http';

const portIdx = process.argv.indexOf('--port');
const port = Number(portIdx >= 0 ? process.argv[portIdx + 1] : 0);
let healthCount = 0;

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    healthCount++;
    if (healthCount < 3) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Loading model' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }

  req.resume();
  req.on('end', () => {
    if (req.url === '/tokenize') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tokens: [1, 2, 3, 4] }));
      return;
    }
    if (req.url === '/completion') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        timings: {
          prompt_n: 200,
          predicted_n: 50,
          predicted_per_second: 88.5,
          prompt_per_second: 420,
        },
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
});

server.listen(port, '127.0.0.1');
process.on('SIGTERM', () => server.close(() => process.exit(0)));
`;

  await fs.writeFile(scriptPath, scriptSource, 'utf8');
  await fs.chmod(scriptPath, 0o755);

  const delays = [];
  let healthDelays = null;
  const sleepFn = async (ms) => {
    delays.push(ms);
    await new Promise((r) => setTimeout(r, 1));
  };

  const res = await runLlamaServerBenchmark({
    server: scriptPath,
    libDirs: [],
    cwd: dir,
    modelFile: '/tmp/m.gguf',
    candidate: CANDIDATE,
    depthTokens: 200,
    genTokens: 50,
    onProgress: ({ phase }) => {
      if (phase === 'short' && !healthDelays) {
        healthDelays = [...delays];
      }
    },
    sleepFn,
  });

  const recorded = healthDelays ?? delays;
  assert.equal(res.ok, true);
  assert.equal(res.short.genTps, 88.5);
  assert.deepEqual(recorded.slice(0, 2), [50, 100]);
});

test('runLlamaServerBenchmark detects OOM when server exits early (US-04 / AC-02, AC-03)', { skip: process.platform === 'win32' }, async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'llmtuner-oom-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const scriptPath = path.join(dir, 'fake-llama-oom.mjs');
  const scriptSource = `#!/usr/bin/env node
process.stderr.write('cudaMalloc failed: out of memory\\n');
process.exit(1);
`;

  await fs.writeFile(scriptPath, scriptSource, 'utf8');
  await fs.chmod(scriptPath, 0o755);

  const sleepFn = async () => new Promise((r) => setTimeout(r, 1));
  const res = await runLlamaServerBenchmark({
    server: scriptPath,
    libDirs: [],
    cwd: dir,
    modelFile: '/tmp/m.gguf',
    candidate: CANDIDATE,
    depthTokens: 200,
    genTokens: 50,
    sleepFn,
  });

  assert.equal(res.ok, false);
  assert.equal(res.oom, true);
  assert.equal(res.errorCode, 'bench.oomOnLoad');
});
