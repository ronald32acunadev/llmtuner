import { select } from '@inquirer/prompts';
import { readSettings, writeSettings, THEMES, PROFILES, CURRENT_VERSION } from '../core/index.js';
import { t as translate, LOCALES, errorText } from '../i18n/index.js';
import { loadCommand } from './commands/load.js';
import { psCommand } from './commands/ps.js';
import { unloadCommand } from './commands/unload.js';
import { enginesCommand } from './commands/engines.js';
import { mcpCommand } from './commands/mcp.js';
import { chatCommand } from './commands/chat.js';
import { presetsCommand } from './commands/presets.js';
import { serveCommand } from './commands/serve.js';
import { settingsCommand } from './commands/settings.js';
import { helpCommand } from './commands/help.js';
import { withNav } from './nav.js';
import { getColors } from './colors.js';

export function formatMenuChoices(activeT, theme = 'dark', opts = {}) {
  const c = getColors(theme, opts);
  const defs = [
    { cmd: '/load', descKey: 'cli.cmdLoadDesc', value: 'load' },
    { cmd: '/ps', descKey: 'cli.cmdPsDesc', value: 'ps' },
    { cmd: '/unload', descKey: 'cli.cmdUnloadDesc', value: 'unload' },
    { cmd: '/engines', descKey: 'cli.cmdEnginesDesc', value: 'engines' },
    { cmd: '/chat', descKey: 'cli.cmdChatDesc', value: 'chat' },
    { cmd: '/mcp', descKey: 'cli.cmdMcpDesc', value: 'mcp' },
    { cmd: '/presets', descKey: 'cli.cmdPresetsDesc', value: 'presets' },
    { cmd: '/serve', descKey: 'cli.cmdServeDesc', value: 'serve' },
    { cmd: '/settings', descKey: 'cli.cmdSettingsDesc', value: 'settings' },
    { cmd: '/help', descKey: 'cli.cmdHelpDesc', value: 'help' },
    { cmd: '/exit', descKey: 'cli.cmdExitDesc', value: 'exit' },
  ];

  return defs.map((d) => {
    const pad = ' '.repeat(10 - d.cmd.length);
    const coloredCmd = d.value === 'exit' ? c.purple(d.cmd) : c.cyan(d.cmd);
    const desc = activeT(d.descKey);
    return {
      name: `${coloredCmd}${pad}${c.text(desc)}`,
      value: d.value,
    };
  });
}

export function parseCliArgs(argv) {
  const flags = new Set(['help', 'version', 'yes', 'dry-run', 'json', 'force', 'presets', 'settings']);
  const tuningKeys = new Set(['engine', 'model', 'ctx', 'profile', 'candidates', 'force', 'dry-run', 'yes', 'json']);
  const args = {};
  let command = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];

    // Slash commands or positional aliases
    if (a === '/load' || a === 'load') {
      command = 'load';
      continue;
    }
    if (a === '/ps' || a === 'ps') {
      command = 'ps';
      continue;
    }
    if (a === '/unload' || a === 'unload') {
      command = 'unload';
      if (argv[i + 1] && !argv[i + 1].startsWith('-') && !argv[i + 1].startsWith('/')) {
        args.model = argv[++i];
      }
      continue;
    }
    if (a === '/engines' || a === 'engines') {
      command = 'engines';
      if (argv[i + 1] === 'storage') {
        args.subcommand = 'storage';
        i++;
      }
      continue;
    }
    if (a === '/mcp' || a === 'mcp') {
      command = 'mcp';
      continue;
    }
    if (a === '/chat' || a === 'chat') {
      command = 'chat';
      continue;
    }
    if (a === '/presets' || a === 'presets') {
      command = 'presets';
      continue;
    }
    if (a === '/serve' || a === 'serve') {
      command = 'serve';
      continue;
    }
    if (a === '/settings' || a === 'settings' || a === '/setting' || a === 'setting') {
      command = 'settings';
      args.settings = true;
      continue;
    }
    if (a === '/help' || a === 'help') {
      command = 'help';
      args.help = true;
      continue;
    }
    if (a === '/exit' || a === 'exit') {
      command = 'exit';
      continue;
    }

    // Short flags
    if (a === '-h') { args.help = true; command = 'help'; continue; }
    if (a === '-v') { args.version = true; command = 'version'; continue; }

    // Double-dash flags & options
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (k === 'setting' || k === 'settings') {
        args.settings = true;
        command = 'settings';
        continue;
      }
      if (k === 'presets') {
        args.presets = true;
        command = 'presets';
        continue;
      }
      if (k === 'serve') {
        command = 'serve';
        continue;
      }
      if (k === 'help') {
        args.help = true;
        command = 'help';
        continue;
      }
      if (k === 'version') {
        args.version = true;
        command = 'version';
        continue;
      }

      if (flags.has(k)) {
        args[k] = true;
      } else {
        args[k] = argv[++i];
      }
      continue;
    }
  }

  // Normalize dry-run / dryRun
  if (args['dry-run']) args.dryRun = true;
  else if (args.dryRun) args['dry-run'] = true;

  // Route fallback: if command not explicitly set
  if (!command) {
    const hasTuning = Object.keys(args).some((k) => tuningKeys.has(k));
    if (hasTuning) {
      command = 'load';
    } else {
      command = 'menu';
    }
  }

  return { command, ...args };
}

export async function routeCli(argv, env = {}) {
  const parsed = parseCliArgs(argv);
  let { command, ...args } = parsed;

  let { lang, theme } = await readSettings();
  const t = (key, params) => translate(lang, key, params);

  if ('lang' in args) {
    if (!LOCALES.includes(args.lang)) {
      console.error(translate('en', 'errors.unknownLocale', { lang: args.lang ?? '', list: LOCALES.join(', ') }));
      return 1;
    }
    lang = args.lang;
    try { await writeSettings({ lang }); } catch (e) { console.error(`Warning: ${e.message}`); }
  }

  if ('theme' in args) {
    if (!THEMES.includes(args.theme)) {
      console.error(translate(lang, 'errors.unknownTheme', { theme: args.theme ?? '', list: THEMES.join(', ') }));
      return 1;
    }
    theme = args.theme;
    try { await writeSettings({ theme }); } catch (e) { console.error(`Warning: ${e.message}`); }
  }

  if ('profile' in args) {
    if (!PROFILES.includes(args.profile)) {
      console.error(translate(lang, 'errors.unknownProfile', { profile: args.profile ?? '', list: PROFILES.join(', ') }));
      return 1;
    }
  }

  if ('server' in args) {
    const s = await readSettings();
    const target = s.servers.find((srv) => srv.id === args.server || srv.name === args.server);
    if (!target) {
      console.error(`Unknown server "${args.server}". Valid servers: ${s.servers.map((x) => x.id).join(', ')}`);
      return 1;
    }
    try {
      await writeSettings({ activeServerId: target.id });
    } catch (e) {
      console.error(`Warning: ${e.message}`);
    }
  }

  if (command === 'version' || args.version) {
    console.log(CURRENT_VERSION);
    return 0;
  }

  if (command === 'help' || args.help) {
    await helpCommand(args, { lang, theme });
    return 0;
  }

  if (command === 'serve') {
    await serveCommand(args);
    return 0;
  }

  if (command === 'ps') {
    await psCommand(args, { lang, theme });
    return 0;
  }

  if (command === 'unload') {
    await unloadCommand(args, { lang, theme });
    return 0;
  }

  if (command === 'engines') {
    await enginesCommand(args, { lang, theme });
    return 0;
  }

  // Interactive menu mode when run bare (persistent loop until /exit)
  if (command === 'menu') {
    const isInteractive = process.stdin.isTTY || env.forceInteractive;
    if (!isInteractive) {
      await loadCommand(args, { lang, theme });
      return 0;
    }

    let currentLang = lang;
    let currentTheme = theme;

    while (true) {
      const activeT = (k, p) => translate(currentLang, k, p);
      let selectedCommand;

      try {
        selectedCommand = await withNav(() => select({
          message: getColors(currentTheme).text(activeT('cli.menuTitle')),
          choices: formatMenuChoices(activeT, currentTheme),
        }), { allowBack: false });
      } catch (e) {
        if (e?.name === 'ExitPromptError') {
          return 0;
        }
        throw e;
      }

      if (selectedCommand === 'exit') {
        return 0;
      }

      try {
        switch (selectedCommand) {
          case 'load':
            await loadCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'ps':
            await psCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'unload':
            await unloadCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'engines':
            await enginesCommand(args, { lang: currentLang, theme: currentTheme, interactive: true });
            break;
          case 'chat':
            await chatCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'mcp':
            await mcpCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'presets':
            await presetsCommand(args, { lang: currentLang, theme: currentTheme });
            break;
          case 'serve':
            await serveCommand(args);
            break;
          case 'settings':
            await settingsCommand(args, { lang: currentLang, theme: currentTheme });
            {
              const s = await readSettings();
              currentLang = s.lang;
              currentTheme = s.theme;
            }
            break;
          case 'help':
            await helpCommand(args, { lang: currentLang, theme: currentTheme });
            break;
        }
      } catch (e) {
        if (e?.name === 'ExitPromptError') {
          // Sub-command was cancelled, return to main menu
        } else {
          console.error(`\n${activeT('common.error', { message: errorText(currentLang, e) })}`);
        }
      }

      console.log('');
    }
  }

  try {
    switch (command) {
      case 'load':
        await loadCommand(args, { lang, theme });
        return 0;
      case 'chat':
        await chatCommand(args, { lang, theme });
        return 0;
      case 'mcp':
        await mcpCommand(args, { lang, theme });
        return 0;
      case 'presets':
        await presetsCommand(args, { lang, theme });
        return 0;
      case 'settings':
        await settingsCommand(args, { lang, theme });
        return 0;
      case 'help':
        await helpCommand(args, { lang, theme });
        return 0;
      default:
        console.error(`Unknown command: ${command}`);
        return 1;
    }
  } catch (e) {
    if (e?.name === 'ExitPromptError') return 130;
    console.error(`\n${t('common.error', { message: errorText(lang, e) })}`);
    return 1;
  }
}
