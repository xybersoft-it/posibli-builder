// electron-builder custom signer (win.signtoolOptions.sign): signs each Windows file with an SSL.com eSigner
// cloud certificate through jsign (https://ebourg.github.io/jsign/), which runs on macOS. No hardware token
// and no prompt: the one-time code comes from the eSigner TOTP secret. Setup: ../SIGNING.md.
//
// Enabled by electron-builder.cjs when POSIBLI_ESIGNER_USERNAME is set. Needs:
//   POSIBLI_ESIGNER_USERNAME, POSIBLI_ESIGNER_PASSWORD  the SSL.com account login
//   POSIBLI_ESIGNER_TOTP_SECRET                         the eSigner one-time-code secret (base64)
//   POSIBLI_ESIGNER_CREDENTIAL_ID                       the certificate's eSigner credential ID
//   POSIBLI_ESIGNER_SANDBOX=1                           optional: SSL.com's test environment (cs-try.ssl.com)
//   jsign on PATH (brew install jsign), or JSIGN_JAR=/path/to/jsign.jar (run with java)
// Every call counts as one signing against the eSigner plan; a full desktop:dist signs about 5 files.
const { spawn } = require('node:child_process');

const TIMESTAMP_URL = 'http://ts.ssl.com';
const SANDBOX_KEYSTORE = 'https://cs-try.ssl.com';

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
  const e = process.env;
  const args = [
    '--storetype', 'ESIGNER',
    ...(e.POSIBLI_ESIGNER_SANDBOX === '1' ? ['--keystore', SANDBOX_KEYSTORE] : []),
    // Secrets go through the environment (jsign's env: prefix), never argv, so no process listing shows them.
    '--storepass', 'env:POSIBLI_JSIGN_STOREPASS',
    '--keypass', 'env:POSIBLI_ESIGNER_TOTP_SECRET',
    '--alias', e.POSIBLI_ESIGNER_CREDENTIAL_ID,
    '--alg', 'SHA-256',
    '--tsaurl', TIMESTAMP_URL,
    '--tsmode', 'RFC3161',
    ...(configuration.name ? ['--name', configuration.name] : []),
    file,
  ];
  const env = { ...e, POSIBLI_JSIGN_STOREPASS: `${e.POSIBLI_ESIGNER_USERNAME}|${e.POSIBLI_ESIGNER_PASSWORD}` };
  await (e.JSIGN_JAR ? run('java', ['-jar', e.JSIGN_JAR, ...args], env) : run('jsign', args, env));
  console.log(`  • signed with SSL.com eSigner  file=${file}`);
};
