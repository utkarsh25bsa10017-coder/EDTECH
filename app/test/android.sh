#!/usr/bin/env bash
# Install, start, use and restart the app on an emulator; fail on a crash or a blank screen.
set -euo pipefail
APK=$1; P=in.prashnottar.app; mkdir -p shots
adb install -r "$APK"
adb logcat -c || true
start() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; }
alive() { [ -n "$(adb shell pidof $P | tr -d '\r')" ]; }
start; sleep 25
why() { echo "--- exit reasons"; adb shell dumpsys activity exit-info $P | head -40 || true; echo "--- crash log"; adb logcat -b crash -d | tail -60 || true; echo "--- launch"; adb logcat -d | grep -E "ActivityTaskManager|ActivityManager|lowmemorykiller|lmkd|$P" | tail -60 || true; echo "--- top"; adb shell dumpsys activity activities | grep -E "ResumedActivity|topResumed" || true; }
alive || { why; echo "FAIL: not running after start"; exit 1; }
adb exec-out screencap -p > shots/1-start.png
adb shell input swipe 500 1200 500 300 300; sleep 2
adb exec-out screencap -p > shots/2-scroll.png
# 400 random touches inside the app.
adb shell monkey -p $P --pct-syskeys 0 --throttle 60 -s 7 400 >/dev/null || true
sleep 4
adb exec-out screencap -p > shots/3-monkey.png
# Rotate, background, kill, start again.
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1; sleep 3; adb shell settings put system user_rotation 0
adb shell input keyevent HOME; sleep 2; adb shell am force-stop $P; start; sleep 12
alive || { why; echo "FAIL: not running after restart"; exit 1; }
adb exec-out screencap -p > shots/4-restart.png
adb logcat -d > shots/logcat.txt
if grep -E "FATAL EXCEPTION|Fatal signal|ANR in $P" shots/logcat.txt | head; grep -qE "FATAL EXCEPTION.*|Fatal signal" shots/logcat.txt && grep -A3 -E "FATAL EXCEPTION|Fatal signal" shots/logcat.txt | grep -q "$P"; then echo "FAIL: crash"; exit 1; fi
python3 - <<'PY'
import sys
from PIL import Image
im = Image.open("shots/1-start.png").convert("L")
n = len(set(im.resize((200, 300)).getdata()))
print("distinct shades on start screen:", n)
sys.exit("FAIL: blank screen" if n < 24 else 0)
PY
adb uninstall $P
echo PASS
