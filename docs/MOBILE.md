# Mobile apps (Android & iOS)

GlassFlow is a Progressive Web App: `public/manifest.webmanifest` + `public/sw.js`.

## Install
- **Android:** Chrome → ⋮ → *Install app*. Shortcuts: *Register truck*, *Log production* (long-press the icon).
- **iOS / iPadOS:** Safari → Share → *Add to Home Screen*.

The service worker caches only the app shell and static assets; Supabase data is never cached, so figures are always live.

## Publishing to the stores (optional)

### Google Play — Trusted Web Activity
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest https://<your-domain>/manifest.webmanifest
bubblewrap build
```
Host the generated `assetlinks.json` at `https://<your-domain>/.well-known/assetlinks.json`.

### App Store / Play Store — Capacitor
```bash
npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init GlassFlow com.yourcompany.glassflow --web-dir=out
# point server.url in capacitor.config.ts at your deployed site, then:
npx cap add android && npx cap add ios
npx cap open android   # / ios
```
Using `server.url` keeps one deployment for web and apps; Apple may require some native value (push notifications, camera for truck plates) for approval.
