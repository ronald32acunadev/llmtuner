import { presetsDir } from '../../core/index.js';
import { t as translate } from '../../i18n/index.js';
import { getColors } from '../colors.js';

export async function helpCommand(args, { lang, theme = 'dark', noColor } = {}) {
  const t = (key, params) => translate(lang, key, params);
  const c = getColors(theme, typeof noColor === 'boolean' ? { noColor } : {});

  let helpText = t('cli.help', { presetsDir: presetsDir() });
  const lines = helpText.split('\n');
  const coloredLines = lines.map((line) => {
    if (/^(Commands:|Options:|Comandos:|Opciones:)$/.test(line)) {
      return c.purple(line);
    }
    if (/^Usage:|^Uso:/.test(line)) {
      return c.text(line);
    }
    const cmdMatch = line.match(/^(\s+)(\/[a-z]+)(\s*(?:\[[^\]]+\])?)(\s+)(.*)$/);
    if (cmdMatch) {
      const [, indent, cmd, arg, space, desc] = cmdMatch;
      const coloredCmd = cmd === '/exit' ? c.purple(cmd) : c.cyan(cmd);
      const coloredArg = arg ? c.dim(arg) : '';
      const coloredDesc = c.text(desc);
      return indent + coloredCmd + coloredArg + space + coloredDesc;
    }
    const optMatch = line.match(/^(\s+)(--[a-z-]+(?:\s+<[^>]+>)?)(\s+)(.*)$/);
    if (optMatch) {
      const [, indent, flag, space, desc] = optMatch;
      const coloredFlag = c.cyan(flag);
      const coloredDesc = c.text(desc);
      return indent + coloredFlag + space + coloredDesc;
    }
    return line;
  });

  console.log(coloredLines.join('\n'));
  console.log(c.text(t('cli.serverConnectionHelp')));
}
