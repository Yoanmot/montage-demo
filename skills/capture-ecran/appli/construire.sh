#!/bin/bash
# Construit « Captures du studio.app » (universelle, signée ad hoc) ; gardée dans le dépôt, rien à compiler ailleurs.
# ATTENTION : un programme reconstruit perd l'autorisation d'enregistrer l'écran (à redonner une fois par Yoan).
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; A="$ICI/Captures du studio.app"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
for a in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -target "$a-apple-macos13.0" "$ICI/Captures.swift" -o "$T/C-$a" \
    -framework AppKit -Xlinker -weak_framework -Xlinker ScreenCaptureKit
done
rm -rf "$A"; mkdir -p "$A/Contents/MacOS"
lipo -create "$T/C-arm64" "$T/C-x86_64" -output "$A/Contents/MacOS/Captures"
cat > "$A/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>Captures</string>
  <key>CFBundleIdentifier</key><string>com.ia-yoan.studio.captures</string>
  <key>CFBundleName</key><string>Captures du studio</string>
  <key>CFBundleDisplayName</key><string>Captures du studio</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSScreenCaptureUsageDescription</key><string>Pour que ton monteur prenne lui-même les captures que tu lui demandes.</string>
</dict></plist>
P
codesign --force --sign - --identifier com.ia-yoan.studio.captures "$A"
codesign --verify --strict "$A" && "$A/Contents/MacOS/Captures" etat
