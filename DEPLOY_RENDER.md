# Deploying ChordVerse Studio Permanently on Render.com (Free 24/7 Worldwide)

This package runs natively on **Node.js 22** with **zero external npm dependencies** (`buildCommand: ""`) and deploys in ~25 seconds on Render's Free Tier (Singapore region for fast loading in Nepal & worldwide).

## Step 1: Upload to GitHub (2 Minutes — No Git CLI Needed)
1. Go to **https://github.com/new** and create a repository named `chordverse-studio` (Public or Private).
2. Click **"uploading an existing file"**.
3. Extract `e:\Claude-anti\chordverse-render-deploy.zip`.
4. Drag-and-drop ALL files and folders inside it (`server.mjs`, `package.json`, `render.yaml`, `.gitignore`, `capacitor.config.json`, `DEPLOY_RENDER.md`, `lib/`, `public/`) into GitHub and click **Commit changes**.

## Step 2: Deploy on Render.com
1. Go to **https://dashboard.render.com** and sign in with GitHub.
2. Click **New + → Blueprint** (reads `render.yaml` automatically — Singapore region, Node 22, Free plan).
3. Select your `chordverse-studio` repository.
4. For **`GEMINI_API_KEY`**:
   - **Optional!** Leave it blank and ChordVerse still works 100% automatically using its Built-in Zero-Quota Harmonic Engine.
   - If you want AI-enhanced chord voicings, paste a Google AI Studio key (`https://aistudio.google.com/apikey`). The built-in **429 Quota Shield** automatically falls back on any 429/404 with zero errors.
5. Click **Apply** and wait ~30 seconds.

## Step 3: Verify & Install on iPhone / Android
1. Verify health: `https://<your-app>.onrender.com/api/health` → returns `"status": "ok"`.
2. Open `https://<your-app>.onrender.com` on your phone:
   - **iPhone (Safari):** Tap **Share** → **Add to Home Screen**.
   - **Android (Chrome):** Tap **Install App** (or ⋮ menu → **Install app**).
3. Your permanent HTTPS URL works 24/7 anywhere in the world — even when your laptop is off!

