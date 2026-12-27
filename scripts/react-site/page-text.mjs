// Writes a page's HTML into build/react-pages.mjs the way a person would: one element on each line, indented.
// The line breaks and the indent are only for reading; html`...` in that file takes them out again.
import { VOID } from './attributes.mjs';

export const READ_PAGE = String.raw`// The line breaks and the indent are for reading only: the page is sent without them (\n is a real one).
const html = ({ raw }) => raw[0].replace(/\n */g, '').replace(/\\(n|.)/g, (_, char) => (char === 'n' ? '\n' : char));
`;

const escape = text => text.replace(/[\\`]|\$\{/g, '\\$&').replace(/\n/g, '\\n');
const TOKEN = /<!--[\s\S]*?-->|<[^>"]*(?:"[^"]*"[^>"]*)*>|[^<]+/g;

export function pageText(page) {
  const lines = [''];
  let depth = 0;
  let open = false; // the last tag was an opening one: its closing tag stays on the same line
  for (const token of page.match(TOKEN)) {
    const closing = token.startsWith('</');
    if (closing) depth--;
    if (token.startsWith('<') && !(closing && open)) lines.push('    ' + '  '.repeat(Math.max(0, depth)));
    lines[lines.length - 1] += escape(token);
    if (!token.startsWith('<')) continue;
    open = /^<\w/.test(token) && !VOID.has(/^<([\w-]+)/.exec(token)[1]);
    if (open) depth++;
  }
  return 'html`' + lines.join('\n') + '\n  `';
}
