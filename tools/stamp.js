// Writes a fingerprint of the app's files into sw.js, so installed apps notice a new release.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root));

export const current = () => read('sw.js').toString().match(/const CACHE = '(.*?)'/)[1];

export function expected() {
  const sw = read('sw.js').toString();
  const files = [...sw.match(/const FILES = \[(.*?)\]/s)[1].matchAll(/'(.*?)'/g)].map((m) => m[1]);
  const hash = createHash('sha256').update(sw.replace(/const CACHE = '.*?'/, ''));
  for (const f of files) hash.update(f).update(read(f === './' ? 'index.html' : f));
  return `ascend-${hash.digest('hex').slice(0, 12)}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stamp = expected();
  writeFileSync(new URL('sw.js', root), read('sw.js').toString().replace(/const CACHE = '.*?'/, `const CACHE = '${stamp}'`));
  console.log(stamp);
}
