# Code signing the Windows installer (Azure Trusted Signing)

An unsigned `Posibli-Setup-<version>.exe` installs, but Windows SmartScreen shows "Windows protected your
PC" and "Unknown publisher". Signing puts Xybersoft's verified name on the installer and on both programs.

The build signs from this Mac with [jsign](https://ebourg.github.io/jsign/) through
`electron/sign-azure.cjs`. No Windows machine is needed. Microsoft has renamed the service **Artifact
Signing**, so the portal may use that name (and "Artifact Signing ..." role names) instead of "Trusted
Signing".

## 1. Check eligibility (before paying for anything)

Public certificates are issued only to organizations and individuals in the countries Microsoft lists
on its Trusted Signing / Artifact Signing "Quickstart" and FAQ pages. When this was written, that list
did not include the Philippines. Confirm on the current page. If Xybersoft is not eligible, use a cloud
code-signing certificate from a CA (SSL.com eSigner, DigiCert KeyLocker, Sectigo) instead. The build
then needs its own signing hook in place of `sign-azure.cjs`.

## 2. One-time Azure setup

Done once by an Azure subscription owner, in the [Azure portal](https://portal.azure.com).

1. **Subscription.** Use an existing pay-as-you-go subscription or create one. Under
   Subscription → Resource providers, register **Microsoft.CodeSigning**.
2. **Signing account.** Create a resource → search "Trusted Signing" (or "Artifact Signing") → Create.
   Pick a resource group, a name (this is `POSIBLI_AZURE_SIGN_ACCOUNT`), a region and the Basic plan.
   After it is created, copy the **Account URI** from its Overview page, for example
   `https://eus.codesigning.azure.net/` (this is `POSIBLI_AZURE_SIGN_ENDPOINT`).
3. **Permission to request validation.** On the account → Access control (IAM), give yourself the
   **Trusted Signing Identity Verifier** role.
4. **Identity validation.** On the account → Identity validation → New → **Public**. Enter Xybersoft's
   legal name, address and registration details exactly as they appear in official records. Microsoft
   may ask for documents. This usually takes a few business days. Wait for status **Completed**.
5. **Certificate profile.** On the account → Certificate profiles → Create → **Public Trust**. Choose
   the completed identity validation. The profile name is `POSIBLI_AZURE_SIGN_PROFILE`.
6. **Permission to sign.** On the account (or the profile) → Access control (IAM), give the
   **Trusted Signing Certificate Profile Signer** role to whoever builds the installer:
   - **Your own Azure user**, when you build on your Mac and sign in with the Azure CLI, or
   - **An app registration**, for builds that run without a person (a CI server, a shared build Mac):
     Microsoft Entra ID → App registrations → New registration (any name, e.g. `posibli-signing`).
     Copy its **Directory (tenant) ID** and **Application (client) ID**. Under Certificates & secrets
     → New client secret, copy the secret **Value** (shown only once). Assign the role to this app.

   Role assignments can take a few minutes to start working.

## 3. One-time setup on the build Mac

```sh
brew install jsign          # the signer (needs Java; any Java 11+ works)
brew install azure-cli      # only if you sign in as yourself instead of using an app registration
```

Keep the settings in a file outside any git repo, for example `~/.posibli-signing.env`:

```sh
export POSIBLI_AZURE_SIGN_ENDPOINT=https://eus.codesigning.azure.net   # Account URI from step 2.2
export POSIBLI_AZURE_SIGN_ACCOUNT=xybersoft-signing                   # account name
export POSIBLI_AZURE_SIGN_PROFILE=posibli-public                      # certificate profile name

# Either an app registration (step 2.6) ...
export AZURE_TENANT_ID=...
export AZURE_CLIENT_ID=...
export AZURE_CLIENT_SECRET=...
# ... or leave those three out and run `az login` before building.
```

`chmod 600 ~/.posibli-signing.env`. Never commit the client secret.

## 4. Build a signed installer

```sh
cd builder
source ~/.posibli-signing.env        # and `az login` if not using an app registration
npm run desktop:dist
```

The log shows `[desktop:sign] signing with Azure Trusted Signing (...)`, then one
`signed with Azure Trusted Signing` line per file: both programs, `elevate.exe`, the uninstaller and
`Posibli-Setup-<version>.exe`. If any file fails to sign, the build fails. It never falls back to an
unsigned installer.

## 5. Check the signature

On Windows: right-click the installer → Properties → **Digital Signatures**. It should list Xybersoft with
a timestamp. On the Mac: `brew install osslsigncode`, then
`osslsigncode verify -in electron/release/Posibli-Setup-<version>.exe`.

SmartScreen can still warn on the first downloads of a newly signed file until it has built up
reputation. The publisher shows as Xybersoft, not "Unknown publisher".

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Azure Trusted Signing is half configured` | Set all three `POSIBLI_AZURE_SIGN_*` variables, or none. |
| `jsign not found` | `brew install jsign`, or set `JSIGN_JAR=/path/to/jsign.jar`. |
| `no Azure credentials` | Set `AZURE_TENANT_ID`/`AZURE_CLIENT_ID`/`AZURE_CLIENT_SECRET`, or install the Azure CLI and `az login`. |
| `Azure token request failed (401)` | Wrong tenant/client ID, or the client secret expired. Create a new secret. |
| jsign fails with `403` / `Forbidden` | The identity lacks the Certificate Profile Signer role (step 2.6), or it has not taken effect yet. Wait a few minutes. |
| jsign fails with `404` | Endpoint region, account name or profile name is wrong. Compare with the portal. |
| Still `signing is skipped` | None of the signing variables reached the build. `source` the env file in the same terminal. |

## Alternative: a .pfx certificate

A code-signing certificate file still works: set `POSIBLI_SIGN_CERT_FILE` and `POSIBLI_SIGN_CERT_PASSWORD`
(and none of the `POSIBLI_AZURE_SIGN_*` variables). Azure settings take precedence when both are set.
