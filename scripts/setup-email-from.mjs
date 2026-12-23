// Makes sure the local sender address (user secret Email:FromAddress) is set, so sign-in codes and invitations can be emailed.
// It is an address, not a credential. Pass it as EMAIL_FROM_ADDRESS to have it set here; otherwise this only reports what to do.
// Never fails setup: a missing sender just means codes are printed to the API console instead of emailed.
import { execFileSync } from 'node:child_process';

const project = 'api/Dims.Api';
const dotnet = (...args) => execFileSync('dotnet', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

try {
  const listed = dotnet('user-secrets', 'list', '--project', project);
  if (/^Email:FromAddress\s*=\s*\S/m.test(listed)) {
    console.log('Email:FromAddress is already set.');
  } else if (process.env.EMAIL_FROM_ADDRESS?.trim()) {
    dotnet('user-secrets', 'set', 'Email:FromAddress', process.env.EMAIL_FROM_ADDRESS.trim(), '--project', project);
    console.log('Set Email:FromAddress from EMAIL_FROM_ADDRESS.');
  } else {
    console.log(
      'Email:FromAddress is not set, so sign-in codes will be printed in the API console instead of emailed.\n' +
        'Set it to an address your SMTP account may send as (the same one Lodging Ops uses):\n' +
        `  dotnet user-secrets set "Email:FromAddress" "<address>" --project ${project}`,
    );
  }
} catch (error) {
  console.log(`Skipped the sender address check: ${String(error.message ?? error).split('\n')[0]}`);
}
