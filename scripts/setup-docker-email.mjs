// Copies the local Email:* user secrets into .env.docker, because the API container cannot read user secrets.
// The file holds the SMTP password, so it is ignored by Git and by the Docker build. A file without the header
// below was written by hand and is left alone. Never fails the start: without mail, codes go to the API log.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const file = '.env.docker';
const header = '# Generated from user secrets by scripts/setup-docker-email.mjs. Delete this line to keep your own edits.';

try {
  if (existsSync(file) && !readFileSync(file, 'utf8').startsWith(header)) {
    console.log(`Keeping your ${file}.`);
  } else {
    const listed = execFileSync('dotnet', ['user-secrets', 'list', '--project', 'api/Dims.Api'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Single quotes make Compose take the value literally, so a $ in a password stays a $.
    const lines = [...listed.matchAll(/^Email:(\w+) = (.*?)\r?$/gm)].map(
      ([, key, value]) => `Email__${key}='${value.replaceAll("'", "\\'")}'`,
    );
    if (lines.length > 0 || existsSync(file)) writeFileSync(file, [header, ...lines, ''].join('\n'), { mode: 0o600 });
    console.log(
      lines.length > 0
        ? `Wrote ${lines.length} email settings to ${file}.`
        : 'No Email:* user secrets, so the Docker API prints sign-in codes in its log instead of emailing them.',
    );
  }
} catch (error) {
  console.log(`Skipped the Docker email settings: ${String(error.message ?? error).split('\n')[0]}`);
}
