export function getColors(theme = 'dark', options = {}) {
  const isLight = theme === 'light';
  const disabled = typeof options.noColor === 'boolean' ? options.noColor : Boolean(process.env.NO_COLOR);

  if (disabled) {
    const identity = (s) => String(s);
    return {
      b: identity,
      dim: identity,
      g: identity,
      y: identity,
      r: identity,
      cyan: identity,
      purple: identity,
      text: identity,
      white: identity,
    };
  }

  return {
    b: (s) => `\x1b[1m${s}\x1b[0m`,
    dim: (s) => isLight ? `\x1b[38;2;100;116;139m${s}\x1b[0m` : `\x1b[38;2;139;155;176m${s}\x1b[0m`,
    g: (s) => isLight ? `\x1b[38;2;40;138;0m${s}\x1b[0m` : `\x1b[38;2;101;255;0m${s}\x1b[0m`,
    y: (s) => isLight ? `\x1b[33m${s}\x1b[0m` : `\x1b[93m${s}\x1b[0m`,
    r: (s) => isLight ? `\x1b[38;2;214;21;0m${s}\x1b[0m` : `\x1b[38;2;255;26;0m${s}\x1b[0m`,
    cyan: (s) => isLight ? `\x1b[38;2;0;124;153m${s}\x1b[0m` : `\x1b[38;2;0;224;250m${s}\x1b[0m`,
    purple: (s) => isLight ? `\x1b[38;2;120;0;199m${s}\x1b[0m` : `\x1b[38;2;156;5;255m${s}\x1b[0m`,
    text: (s) => isLight ? `\x1b[38;2;71;85;105m${s}\x1b[0m` : `\x1b[38;2;222;226;235m${s}\x1b[0m`,
    white: (s) => isLight ? `\x1b[38;2;71;85;105m${s}\x1b[0m` : `\x1b[38;2;222;226;235m${s}\x1b[0m`,
  };
}
