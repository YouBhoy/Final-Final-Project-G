// Read-only check: reports only variable names and presence, never values.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const envPath = path.join(root, 'apps', 'mobile', '.env');
const exportRoot = path.join(root, 'apps', 'mobile', '.expo-export-audit');
const required = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
  'EXPO_PUBLIC_APP_ENV',
  'EXPO_PUBLIC_EAS_PROJECT_ID',
  'EXPO_PUBLIC_GEMINI_API_KEY',
  'EXPO_PUBLIC_GEMINI_ASSISTANT_API_KEY',
  'EXPO_PUBLIC_ASSESSMENT_FINALIZER_ENABLED',
  'EXPO_PUBLIC_ASSESSMENT_FINALIZER_URL',
];

if (!fs.existsSync(envPath) || !fs.existsSync(exportRoot)) {
  process.stderr.write('Required input file is absent.\n');
  process.exit(2);
}

const env = new Map();
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const match = /^\s*(?:export\s+)?(EXPO_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (!match) continue;
  let value = match[2];
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  env.set(match[1], value);
}

const buffers = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(?:hbc|js|json)$/.test(entry.name)) buffers.push(fs.readFileSync(full));
  }
}
walk(exportRoot);
const bundle = Buffer.concat(buffers);
for (const name of required) {
  const value = env.get(name);
  const status = typeof value !== 'string' || value.length === 0
    ? 'NO_LOCAL_VALUE'
    : bundle.includes(Buffer.from(value)) || bundle.includes(Buffer.from(value, 'utf16le'))
      ? 'PRESENT' : 'ABSENT_FROM_BUNDLE';
  process.stdout.write(`${name}: ${status}\n`);
}
