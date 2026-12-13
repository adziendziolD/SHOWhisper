#!/usr/bin/env bash
# SHOWhisper installer for macOS (Apple Silicon).
#
#   curl -fsSL https://raw.githubusercontent.com/adziendziolD/SHOWhisper/main/scripts/install-mac.sh | bash
#
# Verify the download before quitting or replacing an existing installation.
#
# Environment overrides:
#   SHOWHISPER_INSTALL_DIR  target folder (default: /Applications)
#   GITHUB_TOKEN            optional, avoids GitHub API rate limits

set -euo pipefail

REPO="adziendziolD/SHOWhisper"
APP_NAME="SHOWhisper"
BUNDLE_ID="com.showhisper.app"
INSTALL_DIR="${SHOWHISPER_INSTALL_DIR:-/Applications}"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# ── Preconditions ─────────────────────────────────────────────────────────────
[ "$(uname -s)" = "Darwin" ] || die "This installer is for macOS. On Linux use scripts/install-linux.sh."
# `uname -m` reports x86_64 under Rosetta, so ask the hardware directly.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" != "1" ]; then
  die "SHOWhisper requires an Apple Silicon Mac (M1 or newer). Intel Macs are not supported (no onnxruntime build)."
fi
for cmd in curl hdiutil ditto codesign spctl shasum; do
  command -v "$cmd" >/dev/null 2>&1 || die "Required command '$cmd' not found."
done

TMP_DIR="$(mktemp -d)"
MOUNT_DIR="$TMP_DIR/mnt"
MOUNTED=0
cleanup() {
  if [ "$MOUNTED" = "1" ]; then hdiutil detach -quiet "$MOUNT_DIR" >/dev/null 2>&1 || true; fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

# Run a command with sudo only if the install dir isn't writable.
priv() {
  if [ -w "$INSTALL_DIR" ]; then "$@"; else sudo "$@"; fi
}

# ── Find the latest release ───────────────────────────────────────────────────
info "Looking up the latest SHOWhisper release…"
CURL_AUTH=()
if [ -n "${GITHUB_TOKEN:-}" ]; then CURL_AUTH=(-H "Authorization: Bearer ${GITHUB_TOKEN}"); fi
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" ${CURL_AUTH[@]+"${CURL_AUTH[@]}"} "$API_URL")" \
  || die "Could not reach the GitHub API. Check your connection (or set GITHUB_TOKEN if you hit the rate limit)."

TAG="$(printf '%s\n' "$RELEASE_JSON" | sed -nE 's/.*"tag_name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' | head -n1)"
DMG_URL="$(printf '%s\n' "$RELEASE_JSON" \
  | grep -Eo '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]+"' \
  | sed -E 's/.*"(https[^"]+)"$/\1/' \
  | grep -E 'mac-arm64\.dmg$|arm64\.dmg$' | head -n1 || true)"
[ -n "$DMG_URL" ] || die "No Apple Silicon .dmg found in the latest release ${TAG:-}. See https://github.com/${REPO}/releases"

# ── Download + mount ──────────────────────────────────────────────────────────
info "Downloading ${APP_NAME} ${TAG}…"
curl -fL --progress-bar -o "$TMP_DIR/${APP_NAME}.dmg" "$DMG_URL" || die "Download failed: $DMG_URL"

DMG="$TMP_DIR/${APP_NAME}.dmg"
REQUIREMENT='anchor apple generic and certificate leaf[subject.OU] = "469A69PUN7" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'
if [ "$TAG" = "v0.7.0" ]; then
  # The last ad-hoc release has an immutable, known image digest.
  [ "$(shasum -a 256 "$DMG" | cut -d' ' -f1)" = 0f86444c58c6b51ae80b2b4f8fd2573c41f6745587f955a96fe3220dabe3ab06 ] \
    || die "Legacy disk image checksum mismatch."
  info "Version 0.7.0 predates notarization. Its published checksum matches."
else
  codesign --verify --strict -R="$REQUIREMENT and identifier \"$BUNDLE_ID.dmg\"" "$DMG" \
    || die "Invalid SCALARA disk image signature."
  spctl --assess --type open --context context:primary-signature "$DMG" \
    || die "Gatekeeper rejected the disk image."
fi

info "Mounting disk image…"
mkdir -p "$MOUNT_DIR"
hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$MOUNT_DIR" "$TMP_DIR/${APP_NAME}.dmg" >/dev/null \
  || die "Could not mount the disk image."
MOUNTED=1
SRC_APP="$MOUNT_DIR/${APP_NAME}.app"
[ -d "$SRC_APP" ] && [ ! -L "$SRC_APP" ] || die "${APP_NAME}.app not found inside the disk image."
if [ "$TAG" != "v0.7.0" ]; then
  codesign --verify --deep --strict -R="$REQUIREMENT and identifier \"$BUNDLE_ID\"" "$SRC_APP" \
    || die "Invalid SCALARA app signature."
  spctl --assess --type execute "$SRC_APP" || die "Gatekeeper rejected the application."
fi

# ── Quit a running copy ───────────────────────────────────────────────────────
if pgrep -x "$APP_NAME" >/dev/null 2>&1; then
  info "Quitting the running ${APP_NAME}…"
  osascript -e "tell application id \"${BUNDLE_ID}\" to quit" >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    pgrep -x "$APP_NAME" >/dev/null 2>&1 || break
    sleep 1
  done
  pkill -x "$APP_NAME" >/dev/null 2>&1 || true
fi

# ── Install ───────────────────────────────────────────────────────────────────
TARGET="$INSTALL_DIR/${APP_NAME}.app"
[ -w "$INSTALL_DIR" ] || info "Administrator rights are needed to write to ${INSTALL_DIR}."
info "Installing to ${TARGET}…"
priv mkdir -p "$INSTALL_DIR"
priv rm -rf "$TARGET"
priv ditto "$SRC_APP" "$TARGET"

if hdiutil detach -quiet "$MOUNT_DIR" >/dev/null 2>&1; then MOUNTED=0; fi

ok "${APP_NAME} ${TAG} installed."
echo
echo "  • It lives in the menu bar (no Dock icon). Press ⌥ Space to dictate."
echo "  • On first launch, allow Microphone access, and Accessibility for auto-paste."
echo "  • Choose a Whisper model on first launch. Dictation then runs offline."
echo

info "Opening ${APP_NAME}…"
# Embedded terminals can inherit Node mode from their Electron host.
env -u ELECTRON_RUN_AS_NODE open "$TARGET" || echo "Open ${TARGET} manually to start it."
