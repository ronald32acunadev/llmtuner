import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const prevConfigDir = process.env.LLM_TUNER_CONFIG_DIR;
const tempConfigDir = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-tuner-openapi-'));
process.env.LLM_TUNER_CONFIG_DIR = tempConfigDir;

await fs.writeFile(
  path.join(tempConfigDir, 'update-check.json'),
  JSON.stringify({ lastChecked: Date.now(), latestVersion: '0.6.1' })
);

const { startServer } = await import('../src/web/server.js');

after(async () => {
  if (prevConfigDir === undefined) delete process.env.LLM_TUNER_CONFIG_DIR;
  else process.env.LLM_TUNER_CONFIG_DIR = prevConfigDir;
  await fs.rm(tempConfigDir, { recursive: true, force: true });
});

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPENAPI_PATH = path.join(REPO_ROOT, 'docs', 'Api', 'openapi.yaml');
const SERVER_PATH = path.join(REPO_ROOT, 'src', 'web', 'server.js');

function parseInlineArray(raw) {
  return raw
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOpenApi(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  const operations = [];
  const schemaRequired = new Map();
  const pathRequired = new Map();

  let section = null;
  let currentPath = null;
  let currentMethod = null;
  let inSchemas = false;
  let currentSchema = null;

  for (const line of lines) {
    if (/^[a-zA-Z0-9_-]+:/.test(line)) {
      section = line.split(':')[0];
      currentPath = null;
      currentMethod = null;
      inSchemas = false;
      currentSchema = null;
      continue;
    }

    if (section === 'paths') {
      const pathMatch = line.match(/^  (\/[^:]+):$/);
      if (pathMatch) {
        currentPath = pathMatch[1];
        currentMethod = null;
        continue;
      }

      const methodMatch = line.match(/^    (get|post|put|patch|delete):$/);
      if (methodMatch && currentPath) {
        currentMethod = methodMatch[1].toUpperCase();
        operations.push({ method: currentMethod, path: currentPath });
        continue;
      }

      const reqMatch = line.match(/^\s+required:\s*(\[[^\]]+\])\s*$/);
      if (reqMatch && currentPath && currentMethod === 'GET' && !pathRequired.has(currentPath)) {
        pathRequired.set(currentPath, parseInlineArray(reqMatch[1]));
      }
    }

    if (section === 'components') {
      if (/^  schemas:$/.test(line)) {
        inSchemas = true;
        currentSchema = null;
        continue;
      }
      if (/^  [a-zA-Z0-9_-]+:$/.test(line)) {
        inSchemas = false;
        currentSchema = null;
        continue;
      }
      if (inSchemas) {
        const schemaMatch = line.match(/^    ([A-Za-z0-9_]+):$/);
        if (schemaMatch) {
          currentSchema = schemaMatch[1];
          continue;
        }
        const reqMatch = line.match(/^      required:\s*(\[[^\]]+\])\s*$/);
        if (reqMatch && currentSchema) {
          schemaRequired.set(currentSchema, parseInlineArray(reqMatch[1]));
        }
      }
    }
  }

  return { operations, schemaRequired, pathRequired };
}

function isHandledByServer(serverSource, staticRoutes, { method, path: apiPath }) {
  if (staticRoutes.has(`${method} ${apiPath}`)) return true;

  if (method === 'GET' && apiPath === '/api/i18n/{lang}') {
    return serverSource.includes('\\/api\\/i18n\\/') && /req\.method\s*===\s*'GET'/.test(serverSource);
  }
  if (method === 'GET' && apiPath === '/api/jobs/{jobId}/events') {
    return /\(events\|confirm\)/.test(serverSource) && /jobPath\?\.\[2\]\s*===\s*'events'/.test(serverSource);
  }
  if (method === 'POST' && apiPath === '/api/jobs/{jobId}/confirm') {
    return /\(events\|confirm\)/.test(serverSource) && /jobPath\?\.\[2\]\s*===\s*'confirm'\s*&&\s*req\.method\s*===\s*'POST'/.test(serverSource);
  }

  const engineMatch = apiPath.match(/^\/api\/engines\/\{engineId\}\/([a-z]+)$/);
  if (engineMatch) {
    const action = engineMatch[1];
    const hasEngineRegex = /\(status\|ps\|unload\|load\|models\|storage\)/.test(serverSource);
    const hasMethodAndAction = new RegExp(`req\\.method\\s*===\\s*'${method}'\\s*&&\\s*action\\s*===\\s*'${action}'`).test(serverSource);
    return hasEngineRegex && hasMethodAndAction;
  }

  return false;
}

test('every OpenAPI documented path and method is registered or handled by src/web/server.js (US-05 / AC-04)', async () => {
  const [yamlText, serverSource] = await Promise.all([
    fs.readFile(OPENAPI_PATH, 'utf8'),
    fs.readFile(SERVER_PATH, 'utf8'),
  ]);

  const { operations } = parseOpenApi(yamlText);
  assert.ok(operations.length >= 25, `expected at least 25 OpenAPI operations, got ${operations.length}`);

  const staticRoutes = new Set(
    [...serverSource.matchAll(/'(GET|POST|DELETE|PUT|PATCH) (\/api\/[^']+)'\s*:/g)]
      .map((m) => `${m[1]} ${m[2]}`)
  );

  for (const op of operations) {
    assert.equal(
      isHandledByServer(serverSource, staticRoutes, op),
      true,
      `OpenAPI operation ${op.method} ${op.path} is not registered or handled in src/web/server.js`
    );
  }
});

test('live server JSON responses satisfy OpenAPI required schema fields (US-05 / AC-04)', async (t) => {
  const yamlText = await fs.readFile(OPENAPI_PATH, 'utf8');
  const { schemaRequired, pathRequired } = parseOpenApi(yamlText);

  const { server, url } = await startServer({ port: 0 });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const checks = [
    { path: '/api/state', required: schemaRequired.get('StateResponse') },
    { path: '/api/settings', required: schemaRequired.get('SettingsResponse') },
    { path: '/api/i18n/en', required: pathRequired.get('/api/i18n/{lang}') },
    { path: '/api/presets', required: pathRequired.get('/api/presets') },
    { path: '/api/update', required: schemaRequired.get('UpdateResponse') },
  ];

  for (const { path: endpoint, required } of checks) {
    assert.ok(Array.isArray(required) && required.length > 0, `missing parsed required fields for ${endpoint}`);
    const res = await fetch(`${url}${endpoint}`);
    assert.equal(res.status, 200, `${endpoint} should return HTTP 200`);
    const body = await res.json();
    assert.equal(typeof body, 'object');
    assert.notEqual(body, null);

    for (const field of required) {
      assert.equal(Object.hasOwn(body, field), true, `${endpoint} response missing required field "${field}"`);
      assert.notEqual(body[field], undefined, `${endpoint} response field "${field}" must not be undefined`);
    }
  }

  const unknownLocaleRes = await fetch(`${url}/api/i18n/unknown-locale`);
  assert.equal(unknownLocaleRes.status, 404);

  const missingJobRes = await fetch(`${url}/api/jobs/nonexistent/events`);
  assert.equal(missingJobRes.status, 404);
});
