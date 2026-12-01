// Searches reachable Git history but prints only commit, file, line, and marker type.
// Matching source lines and credential values are never written to stdout.
const { execFileSync } = require('node:child_process');

const commits = execFileSync('git', ['rev-list', '--all'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
const patterns = [
  { label: 'Firebase API key marker', regex: /AIza[A-Za-z0-9_-]{20,}/ },
  { label: 'private key PEM marker', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: 'service-account JSON private-key field', regex: /"private_key"\s*:/ },
  { label: 'service-account JSON client-email field', regex: /"client_email"\s*:/ },
];
const found = new Set();

for (const commit of commits) {
  for (const pattern of patterns) {
    let output = '';
    try {
      output = execFileSync('git', ['grep', '-I', '-n', '-P', '-e', pattern.regex.source, commit, '--'], {
        encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      });
    } catch (error) {
      if (error.status !== 1) throw error;
      output = error.stdout || '';
    }
    for (const row of output.split(/\r?\n/)) {
      if (!row) continue;
      const first = row.indexOf(':');
      const second = row.indexOf(':', first + 1);
      const third = row.indexOf(':', second + 1);
      if (first < 0 || second < 0 || third < 0) continue;
      const file = row.slice(first + 1, second);
      const line = row.slice(second + 1, third);
      found.add(`${commit.slice(0, 12)} ${file}:${line} ${pattern.label}`);
    }
  }
}

process.stdout.write(`Reachable commits scanned: ${commits.length}\n`);
process.stdout.write(`Sanitized marker hits: ${found.size}\n`);
for (const row of [...found].sort()) process.stdout.write(`${row}\n`);
