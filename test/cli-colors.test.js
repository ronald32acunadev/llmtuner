import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getColors } from '../src/cli/colors.js';
import { helpCommand } from '../src/cli/commands/help.js';
import { formatMenuChoices } from '../src/cli/router.js';
import { t as translate } from '../src/i18n/index.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli', 'index.js');
const ANSI_RE = /\x1b\[[0-9;]*m/;

test('US-04 / AC-01: dark theme uses icon cyan, purple, off-white, and light slate gray without black', () => {
  const c = getColors('dark', { noColor: false });
  assert.equal(c.cyan('cmd'), '\x1b[38;2;0;224;250mcmd\x1b[0m');
  assert.equal(c.purple('tag'), '\x1b[38;2;156;5;255mtag\x1b[0m');
  assert.equal(c.text('title'), '\x1b[38;2;222;226;235mtitle\x1b[0m');
  assert.equal(c.white('title'), '\x1b[38;2;222;226;235mtitle\x1b[0m');
  assert.equal(c.dim('note'), '\x1b[38;2;139;155;176mnote\x1b[0m');
  // Preserve existing helpers and never emit pure black
  for (const helper of ['b', 'dim', 'g', 'y', 'r', 'cyan', 'purple', 'text', 'white']) {
    const out = c[helper]('sample');
    assert.ok(out.includes('sample'), `missing payload for ${helper}`);
    assert.doesNotMatch(out, /\x1b\[(?:30|38;2;0;0;0)m/);
  }
});

test('US-04 / AC-01: light theme uses high-contrast cyan, purple, and slate grays without pure black', () => {
  const c = getColors('light', { noColor: false });
  assert.equal(c.cyan('cmd'), '\x1b[38;2;0;124;153mcmd\x1b[0m');
  assert.equal(c.purple('tag'), '\x1b[38;2;120;0;199mtag\x1b[0m');
  assert.equal(c.text('title'), '\x1b[38;2;71;85;105mtitle\x1b[0m');
  assert.equal(c.white('title'), '\x1b[38;2;71;85;105mtitle\x1b[0m');
  assert.equal(c.dim('note'), '\x1b[38;2;100;116;139mnote\x1b[0m');
  for (const helper of ['b', 'dim', 'g', 'y', 'r', 'cyan', 'purple', 'text', 'white']) {
    assert.doesNotMatch(c[helper]('sample'), /\x1b\[(?:30|38;2;0;0;0)m/);
  }
});

test('US-04 / AC-03: noColor option and NO_COLOR env disable all ANSI escapes', () => {
  const c = getColors('dark', { noColor: true });
  for (const helper of ['b', 'dim', 'g', 'y', 'r', 'cyan', 'purple', 'text', 'white']) {
    assert.equal(c[helper]('plain'), 'plain');
  }

  const prev = process.env.NO_COLOR;
  process.env.NO_COLOR = '1';
  try {
    const envColors = getColors('dark');
    assert.equal(envColors.cyan('/load'), '/load');
    assert.equal(envColors.purple('Commands:'), 'Commands:');
    assert.equal(envColors.text('title'), 'title');
  } finally {
    if (prev === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = prev;
  }
});

test('US-04 / AC-02: formatMenuChoices styles slash commands with icon palette and keeps plain values under noColor', () => {
  const t = (k, p) => translate('en', k, p);
  const styled = formatMenuChoices(t, 'dark', { noColor: false });
  assert.equal(styled.length, 11);
  assert.deepEqual(
    styled.map((ch) => ch.value),
    ['load', 'ps', 'unload', 'engines', 'chat', 'mcp', 'presets', 'serve', 'settings', 'help', 'exit']
  );
  assert.ok(styled[0].name.includes('\x1b[38;2;0;224;250m/load\x1b[0m'), `expected cyan /load in ${styled[0].name}`);
  assert.ok(styled[0].name.includes('\x1b[38;2;222;226;235m'), `expected off-white description in ${styled[0].name}`);
  assert.ok(styled[10].name.includes('\x1b[38;2;156;5;255m/exit\x1b[0m'), `expected purple /exit in ${styled[10].name}`);

  const plain = formatMenuChoices(t, 'dark', { noColor: true });
  for (const ch of plain) {
    assert.doesNotMatch(ch.name, ANSI_RE);
  }
  assert.match(plain[0].name, /^\/load\s+/);
});

test('US-04 / AC-02 & AC-03: helpCommand applies icon palette when color is enabled and strips ANSI under NO_COLOR', async () => {
  const capture = async (opts) => {
    const lines = [];
    const orig = console.log;
    console.log = (...args) => lines.push(args.join(' '));
    try {
      await helpCommand({}, opts);
    } finally {
      console.log = orig;
    }
    return lines.join('\n');
  };

  const prev = process.env.NO_COLOR;
  delete process.env.NO_COLOR;
  try {
    const colored = await capture({ lang: 'en', theme: 'dark', noColor: false });
    assert.ok(colored.includes('\x1b[38;2;0;224;250m/load\x1b[0m'), 'expected cyan /load in colored help');
    assert.ok(colored.includes('\x1b[38;2;156;5;255mCommands:\x1b[0m'), 'expected purple Commands: header in colored help');
    assert.ok(colored.includes('\x1b[38;2;156;5;255mOptions:\x1b[0m'), 'expected purple Options: header in colored help');
    assert.ok(colored.includes('Usage: llm-tuner'));

    const plain = await capture({ lang: 'en', theme: 'dark', noColor: true });
    assert.doesNotMatch(plain, ANSI_RE);
    assert.ok(plain.includes('/load'));
    assert.ok(plain.includes('Usage: llm-tuner'));
  } finally {
    if (prev === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = prev;
  }

  const rHelp = spawnSync(process.execPath, [CLI, '--help'], {
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(rHelp.status, 0);
  assert.doesNotMatch(rHelp.stdout, ANSI_RE);

  const rVer = spawnSync(process.execPath, [CLI, '--version'], {
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(rVer.status, 0);
  assert.doesNotMatch(rVer.stdout, ANSI_RE);
});
