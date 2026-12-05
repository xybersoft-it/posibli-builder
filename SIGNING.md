# Code signing the Windows installer (SSL.com eSigner)

An unsigned `Posibli-Setup-<version>.exe` installs, but Windows SmartScreen shows "Windows protected your
PC" and "Unknown publisher". Signing puts Xybersoft's verified name on the installer and on both programs.

The build signs from this Mac with [jsign](https://ebourg.github.io/jsign/) through
`electron/sign-esigner.cjs`, using an SSL.com code-signing certificate kept in SSL.com's cloud
(**eSigner**). No Windows machine, no USB token, and no approval prompt while building.

(Azure Trusted Signing was considered first. It does not issue certificates to Philippine companies.)

## 1. Buy the certificate (once, renew yearly)

1. On [ssl.com](https://www.ssl.com), buy a **Code Signing** certificate:
   - **OV (Organization Validation)** is enough for "Publisher: Xybersoft". EV costs more and no longer
     skips SmartScreen's reputation warm-up, so it is not needed for that.
   - At checkout, choose **eSigner cloud signing** as the key storage, **not** a YubiKey/USB token.
2. Complete **organization validation**. SSL.com checks Xybersoft's registration (SEC or DTI documents),
   address and phone number, and may call the listed number. This usually takes a few business days. The
   name on the certificate is the legal name in those records.
3. Subscribe to an **eSigner signing plan**. Plans allow a number of signings per month. Every signed
   file counts as one. A full `npm run desktop:dist` signs about 5 files (both programs, `elevate.exe`,
   the uninstaller, the installer). Choose the tier from how many releases you build per month.

## 2. Enroll in eSigner and collect the four values (once)

In the SSL.com account dashboard → **Orders** → the code-signing order:

1. **Credential ID.** Under the order's **Signing Credentials**, copy the credential ID. It looks like a
   UUID, e.g. `8b072e22-7685-4771-b5c6-48e46614915f`. This is `POSIBLI_ESIGNER_CREDENTIAL_ID`.
2. **One-time-code (TOTP) secret.** Set up the eSigner PIN and QR code for the certificate (the
   "eSigner PIN / QR code" step on the order). SSL.com then shows a QR code **and the secret code it
   contains**. Copy that secret code (a base64 string). This is `POSIBLI_ESIGNER_TOTP_SECRET`. It is
   what lets the build sign without someone typing a code from an authenticator app.
   - Save it immediately in a password manager. If it is lost, regenerate the QR code. That invalidates
     the old secret, so update the build Mac too.
   - Also add the QR code to an authenticator app if you want to sign by hand with SSL.com's own tools.
3. **Login.** The SSL.com account username and password are `POSIBLI_ESIGNER_USERNAME` and
   `POSIBLI_ESIGNER_PASSWORD`. Consider a dedicated SSL.com user for builds, so a staff password change
   does not break signing.

**Test first (optional).** SSL.com runs a sandbox with test certificates (sign up separately for a sandbox
account). Set `POSIBLI_ESIGNER_SANDBOX=1` with the sandbox account's four values to check the whole flow
without using paid signings. Sandbox-signed files are **not** trusted by Windows, so never ship them.

## 3. Set up the build Mac (once)

```sh
brew install jsign          # the signer (needs Java 11+; this Mac has Java 21)
```

Keep the values in a file outside any git repo, e.g. `~/.posibli-signing.env`:

```sh
export POSIBLI_ESIGNER_USERNAME='builds@xybersoft...'
export POSIBLI_ESIGNER_PASSWORD='...'
export POSIBLI_ESIGNER_TOTP_SECRET='...'          # base64 secret from step 2.2
export POSIBLI_ESIGNER_CREDENTIAL_ID='8b072e22-...'
# export POSIBLI_ESIGNER_SANDBOX=1                # only with sandbox account values
```

Run `chmod 600 ~/.posibli-signing.env`. Never commit it. Anyone holding these four values can sign as Xybersoft.

## 4. Build a signed installer

```sh
cd builder
source ~/.posibli-signing.env
npm run desktop:dist
```

The log shows `[desktop:sign] signing with SSL.com eSigner`, then one `signed with SSL.com eSigner` line
per file. If any file fails to sign, the build fails. It never falls back to an unsigned installer.
Signatures are timestamped (`http://ts.ssl.com`), so they stay valid after the certificate expires.

## 5. Check the signature

On Windows: right-click the installer → Properties → **Digital Signatures**. It should list Xybersoft with
a timestamp. On the Mac: `brew install osslsigncode`, then
`osslsigncode verify -in electron/release/Posibli-Setup-<version>.exe`.

SmartScreen can still warn ("More info → Run anyway") on the first downloads of a newly signed installer,
until it has built up reputation. The publisher shows as Xybersoft instead of "Unknown publisher".

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `SSL.com eSigner is half configured` | Set all four `POSIBLI_ESIGNER_*` values (`_SANDBOX` is optional), or none. |
| `jsign not found` | `brew install jsign`, or set `JSIGN_JAR=/path/to/jsign.jar`. |
| jsign: authentication / `401` / invalid credentials | Wrong username or password, or a sandbox account used without `POSIBLI_ESIGNER_SANDBOX=1` (or the reverse). |
| jsign: OTP / TOTP rejected | Wrong or regenerated TOTP secret (step 2.2), or this Mac's clock is off. Turn on automatic time. |
| jsign: credential not found / no alias | `POSIBLI_ESIGNER_CREDENTIAL_ID` is wrong. Copy it again from the order. |
| jsign: quota or plan error | The month's eSigner signings are used up. Upgrade the plan or wait for the reset. |
| Still `signing is skipped` | The variables did not reach the build. `source` the env file in the same terminal. |

## Alternative: a .pfx certificate

A code-signing certificate file still works: set `POSIBLI_SIGN_CERT_FILE` and `POSIBLI_SIGN_CERT_PASSWORD`
(and no `POSIBLI_ESIGNER_*` values). Since 2023, certificate authorities no longer issue new certificates
as `.pfx` files, so this is only for an older certificate you already have.
