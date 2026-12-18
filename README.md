# Autocut

A browser video editor for AI-generated clips. Drop in clips (named 01, 02, 03... in story order), paste the dialogue, and Autocut cuts them together with captions. Preview it on a timeline, then render a 1080p or 720p WebM.

## What is in this folder

- `public/index.html` is the landing page; `public/app.html` is the whole editor (one file, no build step); `public/studio.html` is Studio Editing.
- `api/auth.js`, `api/autocut.js`, `api/projects.js` are the Vercel functions (sign in, AI, saved projects). Their code is in `lib/handlers/`, shared login code is in `lib/auth.js`.
- `vercel.json` tells Vercel to serve `public/` and sets the userscript file type.

## Deploy on Vercel

1. Put this whole folder in a GitHub repo. In Vercel choose **Add New > Project**, import the repo and keep the defaults (Framework Preset: **Other**; no build command; `vercel.json` already sets the output folder to `public`).
2. **Database (required for sign in and saved projects):** open the project, then **Storage > Marketplace > Upstash Redis**, create a database and connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
3. **Environment Variables (Project Settings):** add `SESSION_SECRET` (any long random text, 16+ characters). Optional: `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and an AI key such as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` or `MISTRAL_API_KEY`.
4. **Redeploy** (Deployments > the latest one > Redeploy) so the new variables apply.
5. **Check the setup:** open `https://your-site.vercel.app/api/health`. It shows `"ready": true` when the secret and database both work, or lists what is still missing in `todo`. It never shows any secret value.
6. Open the site. The landing page is the home page; **Sign in** opens the editor.

With the Vercel CLI instead: `npm i -g vercel`, then `vercel --prod` from this folder.

## Good to know

- The editor works without the function. If the function or the key is missing, Auto generate video cut falls back to the built-in file-name rules.
- Your video files never leave the browser. Only the file names, notes, durations and dialogue text are sent to the function.
- The function uses a fast model by default so it finishes inside the function time limit. Set `AUTOCUT_MODEL` to change it.
- Anyone with the site link can call the function and use your key. The AI function only answers signed-in people, so strangers cannot use your key.
- Rendering uses the browser's recorder and plays the cut in real time. Use Chrome or Edge on a computer, and keep the tab open while it renders.

## Thumbnail and channel art

Edit the master prompt once (it is remembered in your browser). Each new cut creates a thumbnail, profile picture and banner as PNGs from your footage, plus prompts you can paste into an AI image generator.

## Copy and paste prompts

Type a video title, channel name and topic, then copy the thumbnail, profile picture or banner prompt into ChatGPT or another image AI. No API key needed.

## Niche video prompt

Pick a niche, genre, language and clip count, then copy the video prompt into ChatGPT or another AI. Make the clips in a video AI, drop them into Autocut and paste the dialogue. Choose 9:16 Reels under Shape for vertical video.

## Auto write prompts

With ANTHROPIC_API_KEY set in Vercel, this button writes the title, dialogue and one prompt per clip. Without it, you get basic clip prompts with no dialogue.

## Two pages

**Create from niche** holds the niche options and prompts. **Edit clips** holds the editor, timeline, rendering and channel art.

## Auto save

In Chrome or Edge on a computer, choose a location once per visit and Autocut creates a `videos` folder there for finished renders. Otherwise they go to Downloads.

## Clip platform

Pick where you make clips; prompts use that clip length and link to the site.

## Nano Banana pictures

Auto write prompts also lists picture prompts for characters, scenes and items, and marks which to attach to each clip.

## Frame to video

Step 2 hands each clip to Google Flow: pick a start frame (upload one, or the last frame of the previous clip), press Next, and Autocut copies the prompt, saves the frame and opens Flow. Drop the finished clips back in; when all are in, Autocut cuts and renders the video. Flow cannot be controlled from another site, so the paste and Generate steps in Flow are manual.

Step 1 of Frame to video makes reference pictures: each picture prompt gets your master prompt added in front, opens Flow for text to image, and the picture you upload is auto picked as the start frame for clip 01.

## Flow helper (optional)

Install `public/autocut-flow-helper.user.js` in Tampermonkey or Violentmonkey, then tick "Auto send with the Autocut helper" in Step 1. Text to image then opens Flow, starts a new project, picks Image mode, types the master prompt plus picture prompt and presses Enter. It is a best-effort script: if Google changes Flow, a step may fail, and the prompt is then copied for you to paste.

## Roblox Town Story planner

Choose the Roblox Town Story niche to see 5 story ideas, hooks for the first second, and an episode planner that works out clips and minutes from your credits.

## Version 2 changes

### No cuts between clips
The default arrangement is now **Keep every clip whole, no cuts**. Every clip plays from its first to its last second, back to back in file-name order, so a 10 second clip stays 10 seconds. Playback uses two video players and loads the next clip early, so clip changes do not stall in the preview or in the rendered video. The older trimming modes are still in the Arrange menu.

### Auto dialogue (text only)
If the dialogue box is empty, Auto generate video cut writes the dialogue first and shows it as captions timed inside each clip. There is no voice. The **Auto write dialogue (text only)** button does it on demand. Order of sources: the plan from Improve with AI, then your AI provider, then a built-in writer (English, basic).

### Any AI
Open **AI settings** at the top. Pick Claude, ChatGPT, Gemini, Grok, DeepSeek, Groq, OpenRouter, Mistral, or any OpenAI-compatible address (for example a local Ollama at `http://localhost:11434/v1`), paste the key and press Test the AI. The key is sent with each request and is not stored on the server. It stays in this browser tab, or on this computer if you tick Remember. The function only calls the listed providers; the custom address is called straight from your browser.

### Login first, then the master prompt is sent
In AI settings choose an AI website (ChatGPT, Gemini, Claude, Grok, Copilot, Meta AI, DeepSeek, Google Flow, Kling, Runway, Hailuo, Higgsfield). The send buttons (video prompt, thumbnail master prompt, reference pictures) work like this:

- With the **Autocut AI helper** (`public/autocut-flow-helper.user.js`, Tampermonkey or Violentmonkey): Autocut opens the site. If you are not logged in, the helper shows a badge and waits (up to 15 minutes). The moment you are logged in it types the prompt and sends it. Autocut shows whether the helper has seen you logged in.
- Without the helper: Autocut will not go on until you log in and tick "I am logged in". It then copies the prompt and opens the site for you to paste.

The helper is best-effort, because AI websites change their pages. If a step fails, the prompt is copied for you. If you host Autocut on your own domain, add an `@match` line for it at the top of the script.

## Login for users and admins (version 2.1)

The whole app is behind a sign-in screen. Accounts are stored in an Upstash Redis database that you connect from the Vercel Marketplace. Passwords are hashed with scrypt, sessions are signed tokens that last 7 days, and 5 wrong passwords lock an account for 10 minutes. The AI function also checks the login, so strangers cannot use your API key.

**Set up (once):**
1. Deploy the whole folder and connect the Upstash Redis database (see Deploy on Vercel above).
2. In **Project Settings > Environment Variables** add `SESSION_SECRET` (any long random text, 16+ characters). Redeploy.
3. Admin, choose one:
   - Recommended: add `ADMIN_EMAIL` and `ADMIN_PASSWORD`. That account is always an admin and can always sign in, even if the stored account is changed or locked.
   - Or skip them: the first person to create an account becomes the admin, so do this yourself right after deploying.

**Roles**
- **User**: can use the editor and the AI features.
- **Admin**: everything a user can do, plus the **Admin** button: add users, change roles, reset passwords, disable or delete accounts, and switch "Let people create their own account" on or off.
- Safeguards: you cannot delete, disable or demote yourself, and there is always at least one active admin. A disabled account loses access immediately.

Note: the page itself is a public file, so the sign-in screen is a front door for the app and its AI. Your clips never leave the browser.

## Tampermonkey helper
Tampermonkey is a free browser extension (Chrome, Edge, Firefox, Safari), so it cannot be bundled in this folder. Autocut guides the install instead: AI settings in the app and the landing page both have the store links and an **Install Autocut helper** button (it links to `autocut-flow-helper.user.js`, served with the right type so Tampermonkey shows its Install page). The app shows **Detected** next to the helper once it is installed and the page is reloaded.

## Look (version 3)
Flat editor style with one warm orange accent, underline tabs and tighter panels, in light and dark. Colours are the variables at the top of the `<style>` in `app.html` and `index.html`.

## Saved projects (version 3.1)
Everything saves by itself about 2 seconds after you change something, and when you leave the page. Use **My projects** (top bar) to open, switch or delete projects and **New project** to start another. When you sign in, your latest project opens again.

A project keeps the text and settings: niche, story idea, characters, prompts, dialogue, picture and frame prompts, thumbnail text, and your timeline edits (trims, captions, order). Video and picture files stay in your browser, so after opening a project drop the same clips in again (same file names) and the saved timeline comes back. Limits: 50 projects per person, 200 KB each. Projects live in the Redis database under the person's account and nobody else can open them; deleting a user deletes their projects.

New function: `api/projects.js`.

## Logo and AI video maker (version 3.2)
**Logo:** `public/logo.svg` is used in the header, sign-in screen, landing page and as the browser tab icon. Replace that one file to change it everywhere.

**AI video maker:** in **AI settings > C. AI video maker** pick OpenAI Sora or Google Veo and paste your own key. After Create from niche writes the clip prompts, press **Make clip with AI** on one clip or **Make all clips with AI video**. Autocut sends each prompt to the video AI, waits, downloads the clip and drops it into step 3 as `01_ai_clip.mp4`, `02_ai_clip.mp4`... where it is joined with no cuts and given captions. Any niche works, including the custom niche box.
- It runs in the browser with your own account, so it costs your credits and the key never goes to this site's server. The key stays in this tab unless you tick Remember.
- Model names change over time. If a call says the model was not found, type the current model name in the Model box.
- Tested against simulated servers only. The real Sora and Veo services were not reachable from where this was built, so check one short clip first.


## Studio Editing + AutoPrompt
`public/studio.html` is the Studio Editing tool (12 niches from niche-generate, no API key). It writes script, text-to-image, frame-to-video, items/furniture, channel name, thumbnail, profile picture and banner prompts. Open it at `/studio.html` on your site (the landing page links to it).

`public/autocut-autoprompt.user.js` is a Tampermonkey / Violentmonkey script. Install it (New script, paste, save), then in Studio click **Send to AutoPrompt**. On Google Flow, Higgsfield, Gemini, ChatGPT, Claude and other listed sites a small panel fills (and, if you tick Auto-submit, submits) the prompts. It is separate from `autocut-flow-helper.user.js`; both can be installed together. Auto-submit is off by default and image/video generation can spend credits.
- Hosted on your own domain? Add `// @match https://your-domain.com/studio.html` to the AutoPrompt script.
- Note: like the rest of `public/`, `studio.html` is a public file; the sign-in screen only protects the editor and the AI function.
- Tested in simulated pages only, not on the live AI sites.

## Moving from Netlify to Vercel
This folder was ported from the Netlify version. The front end is the same; the three functions now live under `api/` (the page calls `/api/auth`, `/api/autocut` and `/api/projects`) and accounts and projects are stored in Upstash Redis instead of Netlify Blobs. Accounts made on a Netlify deployment do not move over: create them again (the first account becomes admin unless you set `ADMIN_EMAIL` and `ADMIN_PASSWORD`).
Not verified: the Vercel and Upstash side was tested with a simulated Redis server and simulated requests, not on a real Vercel deployment. If sign in says the database is not set up, step 2 above was missed or the project was not redeployed after connecting it.
