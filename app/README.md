# Prashnottar app (Android, Windows, macOS)

A Tauri 2 shell written in Rust. It bundles the website build (`../web/dist`), so the app and the site share one UI, and calls the API at `PUBLIC_API_BASE` (baked in at build time). Payments, printing, PDFs and Google sign-in open in the system browser (`web/src/scripts/native.ts`). iPhone users use the website.

## Building and testing

**Actions → App builds → Run workflow** (also on tags `app-v*`). Every build is installed, started, used and closed by `app/test/*` on:

| System | Versions | Download |
|---|---|---|
| Android | 8.0 to 15, all four processor types | one APK |
| Windows | Server 2022 and 2025 (same base as Windows 10/11), Windows 11 ARM | x64, x86 (32-bit), ARM64 installers |
| macOS | 15 (Intel and Apple silicon), 26; built for 10.15 and later | one universal .dmg |

Android 7 and older can't run it (a Tauri library needs Android 8). Windows 7 and 8.1 can't either: Microsoft ended WebView2 for them and Rust no longer supports them. The website works there.

## Signing

- **Android:** CI produces an unsigned APK and AAB. Sign them with the release key, which is kept off GitHub; every update must use the same key.
- **Windows:** unsigned, so SmartScreen shows "More info → Run anyway" until a code-signing certificate is bought.
- **macOS:** ad-hoc signed, so the first start needs right-click → Open (or Privacy & Security → Open Anyway). Removing that needs an Apple Developer account.
