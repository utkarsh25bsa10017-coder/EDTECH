#!/usr/bin/env bash
# Open the disk image, copy the app, start it twice, check it stays up.
set -euo pipefail
mkdir -p shots
hdiutil attach out/*.dmg -nobrowse -mountpoint /tmp/pq >/dev/null
rm -rf /Applications/Prashnottar.app; cp -R /tmp/pq/Prashnottar.app /Applications/
hdiutil detach /tmp/pq >/dev/null
A=/Applications/Prashnottar.app
lipo -archs "$A"/Contents/MacOS/*; /usr/libexec/PlistBuddy -c "Print LSMinimumSystemVersion" "$A/Contents/Info.plist"
codesign --verify --deep --strict "$A"
for r in 1 2; do
  open "$A"; sleep 18
  pgrep -x prashnottar-app >/dev/null || pgrep -f "$A" >/dev/null || { ls ~/Library/Logs/DiagnosticReports | tail; echo "FAIL: not running"; exit 1; }
  screencapture -x "shots/run$r.png" || true
  pgrep -fl "com.apple.WebKit.WebContent" | head -2 || { echo "FAIL: no web content process"; exit 1; }
  pkill -f "$A" || true; sleep 3
done
if ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i prashnottar; then echo "FAIL: crash report"; exit 1; fi
echo "PASS on $(sw_vers -productVersion) $(uname -m)"
