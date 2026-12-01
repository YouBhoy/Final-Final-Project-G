// Read-only static check for literal relative require() paths in app/shared source.
// Prints paths only; it never evaluates application code.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const sourceRoots = [
  path.join(root, 'apps', 'mobile', 'src'),
  path.join(root, 'packages', 'shared-services', 'src'),
  path.join(root, 'packages', 'shared-ui', 'src'),
  path.join(root, 'packages', 'shared-types', 'src'),
];
const extensions = ['', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ttf', '.otf', '.json', '.ts', '.tsx', '.js', '.jsx'];
const missing = [];
let count = 0;

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name) && !entry.name.endsWith('.map')) inspect(full);
  }
}

function inspect(file) {
  const source = fs.readFileSync(file, 'utf8');
  const regex = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = regex.exec(source))) {
    const specifier = match[1];
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue;
    count++;
    const base = path.resolve(path.dirname(file), specifier);
    const exists = extensions.some(ext => fs.existsSync(base + ext)) ||
      ['', ...extensions.slice(1)].some(ext => fs.existsSync(path.join(base + ext, 'index.ts')) || fs.existsSync(path.join(base + ext, 'index.js')));
    if (!exists) {
      const line = source.slice(0, match.index).split(/\r?\n/).length;
      missing.push(`${path.relative(root, file).replaceAll('\\', '/')}:${line} -> ${specifier}`);
    }
  }
}

for (const sourceRoot of sourceRoots) walk(sourceRoot);
process.stdout.write(`Literal relative requires checked: ${count}\n`);
if (missing.length) {
  process.stdout.write(`Unresolved: ${missing.length}\n${missing.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Unresolved: 0\n');
}
