# macOS release signing

SHOWhisper ships an Apple Silicon disk image. The expected publisher is SCALARA (team `469A69PUN7`), and the app identifier is `com.showhisper.app`. A regular build uses an ad-hoc signature so contributors can build without an Apple account.

## Run a signed rehearsal

In GitHub Actions, choose **Build → Run workflow → main**, enable **Sign and notarize the Mac build** and start the run. Download **macos-arm64** after **verify-mac** succeeds. The other Mac artifacts are intermediate files. A manual run never creates a release.

A push of a matching `v<package.json version>` tag requires the same checks before publishing any platform. A failed or missing signature, timestamp or notarization stops publication. The release job only downloads the three final platform artifacts. The Mac blockmap, update checksum and Homebrew checksum come from the stapled image.

## Credentials and rotation

In [Apple Developer](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/), the Account Holder can issue a **Developer ID Application** certificate using a [certificate signing request](https://developer.apple.com/help/account/certificates/create-a-certificate-signing-request/) from the signing Mac. Install the downloaded certificate on that Mac. Keychain Access should show the matching private key under **My Certificates**. For CI, export only this identity as a password-protected PKCS#12 file.

Use **Settings → Environments → macos-signing**. Restrict deployments to branch `main` and tags matching `v*`. Protect write access to these refs and review workflow and signing script changes before running them. Anyone who can modify the code executed in the signing job can access its secrets.

| Environment secret | Value |
|---|---|
| `MAC_CERTIFICATE_P12_BASE64` | Base64 of the password-protected PKCS#12 identity |
| `MAC_CERTIFICATE_PASSWORD` | Unique random password for the export |
| `APPLE_ID` | Apple Account email for the team member submitting to Apple |
| `APPLE_APP_SPECIFIC_PASSWORD` | Dedicated [app-specific password](https://support.apple.com/102654) for the notary service |

Use the GitHub secret form or pipe values into `gh secret set NAME --env macos-signing` on standard input. Keep credentials outside the checkout. After rotation, run a signed rehearsal before tagging. The signing job imports the identity into a temporary keychain, signs the nested native code before its containing bundles, and attaches Apple tickets to the app and then the DMG. A fresh runner checks both signatures and tickets, runs Gatekeeper and launches the app directly from the disk image.

## Local verification and notarization

On the signing Mac, use the login keychain for the Developer ID identity. Set up the notary profile once with the following interactive command. Enter the Apple Account email and the app-specific password at the prompts.

```bash
xcrun notarytool store-credentials showhisper-notary \
  --keychain "$HOME/Library/Keychains/login.keychain-db" --team-id 469A69PUN7
```

With dependencies installed and an empty output directory, run the following from the project root. This submits the app and the disk image to Apple. The verify command alone also works with a downloaded release.

```bash
npm run build -- --mac --arm64 --publish never
bash scripts/mac-release.sh local dist/signed dist
bash scripts/mac-release.sh verify dist/signed
node scripts/mac-update-metadata.js dist/signed
```

For a rejected submission, retrieve the details with `xcrun notarytool log SUBMISSION_ID --keychain-profile showhisper-notary --keychain "$HOME/Library/Keychains/login.keychain-db"`. If Apple takes longer than the wait limit, check `xcrun notarytool history` with the same profile before resubmitting.
