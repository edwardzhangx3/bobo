# Desktop Pet

Electron desktop pet made from the provided cat video.

The app creates a transparent, borderless, always-on-top pet window. It extracts a ring of transparent cat frames from `assets/pet.mp4`, then maps the mouse direction around the pet to calibrated frame anchors so the cat appears to look toward the cursor.

## Features

- Transparent floating Electron window
- Always on top
- Draggable pet
- Right-click menu for lock/unlock, reset position, quit
- Mouse-direction tracking with calibrated frame anchors
- Debug overlay for checking cursor direction and frame phase

## Upload To Your GitHub

Create an empty repository on GitHub first. Do not add a README or `.gitignore` on GitHub because this project already has them.

Then run these commands in PowerShell on this computer:

```powershell
cd "C:\Users\Edward Zhang\Documents\Codex\2026-06-13\files-mentioned-by-the-user-v2\outputs\desktop-pet"
git init
git add .
git commit -m "Initial desktop pet"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
git push -u origin main
```

Replace `YOUR_USERNAME` and `YOUR_REPO_NAME` with your own GitHub account and repository name.

If GitHub asks you to log in, follow the browser or terminal prompt. If `git` is not installed, install Git for Windows first:

```text
https://git-scm.com/download/win
```

## What Not To Upload

Do not upload these manually:

```text
node_modules/
dist/
*.log
*_sheet.png
```

They are ignored by `.gitignore`.

## Install On Mac From GitHub

On the Mac, install Node.js LTS first:

```text
https://nodejs.org
```

Then open Terminal and run:

```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
cd YOUR_REPO_NAME
npm install
npm start
```

Important: do not copy `node_modules` from Windows to Mac. Run `npm install` on the Mac so Electron downloads the macOS binary.

## Package On Mac

After confirming `npm start` works on the Mac:

```bash
npm run package:mac
```

The packaged app will be created under `dist/`.

If macOS blocks the app because it is unsigned, you can still run the development version with:

```bash
npm start
```

For sharing a polished Mac app with other people, you would eventually need Apple code signing/notarization. For your own Mac, `npm start` or a local package build is enough.

## Usage

- Drag the pet with the left mouse button.
- Right-click the pet to open the menu.
- Use `Lock position` to prevent dragging.
- Use `Reset to bottom right` to move it back.
- Use `Toggle direction debug` to show the red cursor direction line and current frame phase.
- If the cat looks the wrong way, use `Rotate mapping left/right` or `Flip mapping direction`.

## Development Commands

```bash
npm install
npm start
```

Windows package:

```bash
npm run package:win
```

Mac package:

```bash
npm run package:mac
```
