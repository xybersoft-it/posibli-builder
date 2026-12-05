// electron-builder custom signer (win.signtoolOptions.sign): signs each Windows file with Azure Trusted Signing
// through jsign (https://ebourg.github.io/jsign/), which runs on macOS. electron-builder's built-in
// azureSignOptions needs PowerShell + signtool.exe, i.e. a Windows machine.
//
// Enabled by electron-builder.cjs when POSIBLI_AZURE_SIGN_ENDPOINT / _ACCOUNT / _PROFILE are set. Needs:
//   jsign >= 6.0 on PATH (brew install jsign), or JSIGN_JAR=/path/to/jsign.jar (run with java)
//   an Azure identity with the "Trusted Signing Certificate Profile Signer" role on the account, either
//     AZURE_TENANT_ID + AZURE_CLIENT_ID + AZURE_CLIENT_SECRET   (app registration; for unattended builds), or
//     a signed-in Azure CLI (`az login`)                         (used when no client secret is set)
const { spawn, execFileSync } = require('node:child_process');

const TIMESTAMP_URL = 'http://timestamp.acs.microsoft.com';
const SCOPE = 'https://codesigning.azure.net/.default';

const endpointHost = () => new URL(/^https?:\/\//.test(process.env.POSIBLI_AZURE_SIGN_ENDPOINT) ? process.env.POSIBLI_AZURE_SIGN_ENDPOINT : `https://${process.env.POSIBLI_AZURE_SIGN_ENDPOINT}`).host;

async function fetchToken() {
  const { AZURE_TENANT_ID: tenant, AZURE_CLIENT_ID: clientId, AZURE_CLIENT_SECRET: secret } = process.env;
  if (secret) {
    if (!tenant || !clientId) throw new Error('AZURE_CLIENT_SECRET is set but AZURE_TENANT_ID or AZURE_CLIENT_ID is missing');
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: secret, scope: SCOPE }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new Error(`Azure token request failed (${res.status}): ${body.error_description || body.error || 'no access_token'}`);
    return body.access_token;
  }
  try {
    return execFileSync('az', ['account', 'get-access-token', '--resource', 'https://codesigning.azure.net', '--query', 'accessToken', '-o', 'tsv'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    throw new Error(`no Azure credentials: set AZURE_TENANT_ID/AZURE_CLIENT_ID/AZURE_CLIENT_SECRET, or install the Azure CLI and run \`az login\` (${(e.stderr || e.message || '').toString().trim()})`);
  }
}

// One token for the whole build (it is valid for about an hour); electron-builder signs several files.
let tokenPromise;
const token = () => (tokenPromise ??= fetchToken());

function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (e) => reject(e.code === 'ENOENT' ? new Error(`${cmd} not found: install jsign (brew install jsign) or set JSIGN_JAR`) : e));
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`jsign failed (exit ${code}):\n${out.trim()}`))));
  });
}

module.exports = async function sign(configuration) {
  const file = configuration.path;
  const account = process.env.POSIBLI_AZURE_SIGN_ACCOUNT;
  const profile = process.env.POSIBLI_AZURE_SIGN_PROFILE;
  const args = [
    '--storetype', 'TRUSTEDSIGNING',
    '--keystore', endpointHost(),
    // The token goes through the environment, not argv, so it never shows up in a process listing.
    '--storepass', 'env:POSIBLI_JSIGN_TOKEN',
    '--alias', `${account}/${profile}`,
    '--alg', 'SHA-256',
    '--tsaurl', TIMESTAMP_URL,
    '--tsmode', 'RFC3161',
    ...(configuration.name ? ['--name', configuration.name] : []),
    file,
  ];
  const env = { ...process.env, POSIBLI_JSIGN_TOKEN: await token() };
  const jar = process.env.JSIGN_JAR;
  await (jar ? run('java', ['-jar', jar, ...args], env) : run('jsign', args, env));
  console.log(`  • signed with Azure Trusted Signing  file=${file}`);
};
