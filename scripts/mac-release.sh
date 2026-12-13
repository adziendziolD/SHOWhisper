#!/usr/bin/env bash
# The signing job never runs binaries, npm or package scripts from the build.
# Verification (including launching the app) runs on a separate, clean Mac.
set -euo pipefail

mode=$1
case "$mode" in
  sign)
    : "${MAC_CERTIFICATE_P12_BASE64:?Missing macos-signing certificate}"
    : "${MAC_CERTIFICATE_PASSWORD:?Missing certificate password}"
    : "${APPLE_ID:?Missing notarization Apple ID}"
    : "${APPLE_APP_SPECIFIC_PASSWORD:?Missing notarization password}"
    # Keep secrets out of the environment of subprocesses.
    export -n MAC_CERTIFICATE_P12_BASE64 MAC_CERTIFICATE_PASSWORD APPLE_ID APPLE_APP_SPECIFIC_PASSWORD
    ;;
  local)
    if [ -n "${CI:-}" ]; then echo "Local signing is disabled in CI" >&2; exit 1; fi
    ;;
  verify) ;;
  *) echo "Expected sign, local or verify" >&2; exit 1 ;;
esac

version="$(node -p "require('./package.json').version")"
file="SHOWhisper-$version-mac-arm64.dmg"
output="${2:-signed}"
dmg="$output/$file"
tmp="$(mktemp -d)"
mnt="$tmp/mnt"
temporary_keychain="$tmp/signing.keychain-db"
original_keychains=()
mounted=0
cleanup() {
  if [ "${#original_keychains[@]}" -gt 0 ]; then
    security list-keychains -d user -s "${original_keychains[@]}" || true
  fi
  if [ -f "$temporary_keychain" ]; then security delete-keychain "$temporary_keychain" || true; fi
  if [ "$mounted" = 1 ]; then hdiutil detach -quiet "$mnt" || return 1; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir "$mnt"

mount_image() {
  hdiutil attach -quiet -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$1"
  mounted=1
  local info="$mnt/SHOWhisper.app/Contents/Info.plist"
  [ ! -L "$mnt/SHOWhisper.app" ]
  [ "$(plutil -extract CFBundleIdentifier raw "$info")" = com.showhisper.app ]
  [ "$(plutil -extract CFBundleShortVersionString raw "$info")" = "$version" ]
}

if [ "$mode" = verify ]; then
  hdiutil verify -quiet "$dmg"
  node scripts/mac-signing.js verify "$dmg"
  xcrun stapler validate "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
  mount_image "$dmg"
  app="$mnt/SHOWhisper.app"
  node scripts/mac-signing.js verify "$app"
  xcrun stapler validate "$app"
  spctl --assess --type execute --verbose=2 "$app"
  env -u ELECTRON_RUN_AS_NODE "$app/Contents/MacOS/SHOWhisper" --smoke-test 2>&1 | tee "$tmp/smoke.log"
  grep -q 'SMOKE OK' "$tmp/smoke.log"
  exit 0
fi

# Preserve the drag-to-Applications layout, copying only the expected files.
mount_image "${3:-input}/$file"
mkdir -p "$tmp/image" "$output"
[ ! -e "$dmg" ] || { echo "Output already exists: $dmg" >&2; exit 1; }
app="$tmp/image/SHOWhisper.app"
ditto "$mnt/SHOWhisper.app" "$app"
for asset in .DS_Store .background.tiff .VolumeIcon.icns; do
  if [ -f "$mnt/$asset" ] && [ ! -L "$mnt/$asset" ]; then
    cp -p "$mnt/$asset" "$tmp/image/"
  fi
done
ln -s /Applications "$tmp/image/Applications"
hdiutil detach -quiet "$mnt"
mounted=0

if [ "$mode" = local ]; then
  kc="$HOME/Library/Keychains/login.keychain-db"
else
  kc="$temporary_keychain"
  # codesign resolves the identity through the search list, even when passed
  # --keychain. Keep the runner's existing keychains for certificate trust.
  while IFS= read -r item; do
    original_keychains+=("$item")
  done < <(security list-keychains -d user | sed -E 's/^[[:space:]]*"//; s/"$//')
  password="$(openssl rand -hex 32)"
  security create-keychain -p "$password" "$kc"
  # Keep the temporary identity available while Apple reviews the app and DMG.
  security set-keychain-settings -lut 12000 "$kc"
  security unlock-keychain -p "$password" "$kc"
  (umask 077; printf '%s' "$MAC_CERTIFICATE_P12_BASE64" | /usr/bin/base64 -D > "$tmp/signing.p12")
  security import "$tmp/signing.p12" -k "$kc" -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign >/dev/null
  rm "$tmp/signing.p12"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$kc" >/dev/null
  security list-keychains -d user -s "$kc" ${original_keychains[@]+"${original_keychains[@]}"}
  unset password MAC_CERTIFICATE_P12_BASE64 MAC_CERTIFICATE_PASSWORD
  xcrun notarytool store-credentials showhisper-notary --keychain "$kc" --team-id 469A69PUN7 \
    --apple-id "$APPLE_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" >/dev/null
  unset APPLE_ID APPLE_APP_SPECIFIC_PASSWORD
fi

notarize() {
  local result="$tmp/submission.json" limit=90m
  if [ "$mode" = local ]; then limit=24h; fi
  xcrun notarytool submit "$1" --keychain-profile showhisper-notary --keychain "$kc" \
    --wait --timeout "$limit" --output-format json > "$result"
  if [ "$(plutil -extract status raw "$result")" != Accepted ]; then
    echo "Apple rejected submission $(plutil -extract id raw "$result"). Check the notarytool log." >&2
    exit 1
  fi
  xcrun stapler staple "$2"
  xcrun stapler validate "$2"
}

node scripts/mac-signing.js sign "$app" "$kc"
archive="$tmp/${file%.dmg}.zip"
ditto -c -k --sequesterRsrc --keepParent "$app" "$archive"
notarize "$archive" "$app"
hdiutil create -quiet -fs HFS+ -format UDZO -volname "SHOWhisper $version-arm64" -srcfolder "$tmp/image" "$dmg"
node scripts/mac-signing.js sign "$dmg" "$kc"
notarize "$dmg" "$dmg"
