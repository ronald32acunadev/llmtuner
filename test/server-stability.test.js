import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const prevConfigDir = process.env.LLM_TUNER_CONFIG_DIR;
const tempConfigDir = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-tuner-stability-'));
process.env.LLM_TUNER_CONFIG_DIR = tempConfigDir;

const { startServer, jobStore } = await import('../src/web/server.js');

after(async () => {
  if (prevConfigDir === undefined) delete process.env.LLM_TUNER_CONFIG_DIR;
  else process.env.LLM_TUNER_CONFIG_DIR = prevConfigDir;
  await fs.rm(tempConfigDir, { recursive: true, force: true });
});

async function waitFor(predicate, timeoutMs = 2000, stepMs = 15) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  assert.fail(`Timed out after ${timeoutMs}ms waiting for condition`);
}

test('finished jobs beyond MAX_FINISHED_JOBS are evicted while active jobs are preserved (US-05 / AC-01)', () => {
  assert.ok(jobStore, 'jobStore must be exported from src/web/server.js');
  assert.equal(jobStore.MAX_FINISHED_JOBS, 100);
  assert.equal(jobStore.MAX_JOB_TARGETS, 100);

  const prevJobs = [...jobStore.jobs.entries()];
  const prevTargets = [...jobStore.jobTargets.entries()];
  return Promise.resolve().then(() => {
    const activeIds = [];
    for (let i = 0; i < 3; i++) {
      const job = jobStore.createJob();
      activeIds.push(job.id);
    }

    const finishedIds = [];
    for (let i = 0; i < 125; i++) {
      const job = jobStore.createJob();
      jobStore.recordJobTarget(job.id, { url: 'http://127.0.0.1:7860' });
      job.finish({ ok: true });
      finishedIds.push(job.id);
    }

    for (const id of activeIds) {
      assert.equal(jobStore.jobs.has(id), true, `active job ${id} must be preserved`);
      assert.equal(jobStore.jobs.get(id).done, false);
    }

    const finishedInStore = [...jobStore.jobs.values()].filter((j) => j.done);
    assert.equal(finishedInStore.length, jobStore.MAX_FINISHED_JOBS);

    for (const oldId of finishedIds.slice(0, 25)) {
      assert.equal(jobStore.jobs.has(oldId), false, `oldest finished job ${oldId} must be evicted`);
      assert.equal(jobStore.jobTargets.has(oldId), false, `oldest job target ${oldId} must be evicted`);
    }

    const newestId = finishedIds[finishedIds.length - 1];
    assert.equal(jobStore.jobs.has(newestId), true, 'newest finished job must remain in jobs');
    assert.ok(jobStore.jobTargets.size <= jobStore.MAX_JOB_TARGETS);
  }).finally(() => {
    jobStore.jobs.clear();
    for (const [k, v] of prevJobs) jobStore.jobs.set(k, v);
    jobStore.jobTargets.clear();
    for (const [k, v] of prevTargets) jobStore.jobTargets.set(k, v);
  });
});

test('server handles concurrent HTTP requests and abrupt SSE disconnects cleanly (US-05 / AC-02)', async (t) => {
  assert.ok(jobStore, 'jobStore must be exported from src/web/server.js');

  const { server, url } = await startServer({ port: 0 });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const endpoints = ['/api/settings', '/api/presets', '/api/i18n/en', '/api/i18n/es'];
  const requests = Array.from({ length: 40 }, (_, i) => `${url}${endpoints[i % endpoints.length]}`);
  const responses = await Promise.all(requests.map(async (target) => {
    const res = await fetch(target);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(typeof json, 'object');
    assert.notEqual(json, null);
    return json;
  }));
  assert.equal(responses.length, 40);

  const job = jobStore.createJob();
  t.after(() => {
    jobStore.jobs.delete(job.id);
    jobStore.jobTargets.delete(job.id);
  });

  const controllers = Array.from({ length: 12 }, () => new AbortController());
  const ssePromises = controllers.map(async (ctl) => {
    const res = await fetch(`${url}/api/jobs/${job.id}/events`, { signal: ctl.signal });
    assert.equal(res.status, 200);
    return res.text();
  });

  await waitFor(() => job.listeners.size === 12);

  for (let i = 0; i < 6; i++) {
    ssePromises[i].catch(() => {});
    controllers[i].abort();
  }

  await waitFor(() => job.listeners.size === 6);

  job.emit({ type: 'status', code: 'status.loading' });
  job.finish({ ok: true });

  const texts = await Promise.all(ssePromises.slice(6));
  for (const body of texts) {
    const events = body
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)));
    assert.ok(events.some((e) => e.type === 'finished' && e.ok === true), 'SSE client must receive finished event');
  }

  assert.equal(job.listeners.size, 0);
});
