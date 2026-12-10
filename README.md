# LEVEL 18

Charlie's 18th birthday QR treasure hunt. Mobile-only (iPhone Safari), static site for GitHub Pages.

## Editing content
All secret content (level tokens, riddles, hints, answers) lives in `content/content.mjs`, which is **git-ignored**.
After any change:

```sh
npm run build     # writes js/content.enc.js (encrypted, safe to publish) + qr-sheet.html (local, for printing)
```

## Testing locally
```sh
npm run serve     # http://localhost:8018
```
Open `qr-sheet.html` from the local server for a direct link to each level.
Tilt features need HTTPS on a real iPhone, so test those on the GitHub Pages URL.

## Parent override
Long-press the **LVL18** logo for 2 seconds and enter the PIN (set in `content/content.mjs`).
From there you can complete the current level, unlock up to a level (if the phone's progress was wiped), adjust the balance, view the log, or reset.

## Deploying
1. Create a GitHub repo (e.g. `hunt`) and push. `content/` and `qr-sheet.html` are never committed.
2. Settings → Pages → deploy from the `main` branch, root folder.
3. Set `config.baseUrl` in `content/content.mjs` to the Pages URL, run `npm run build` again, push, then print `qr-sheet.html`.
