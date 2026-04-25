# Setup Guide — Personal To-Do Assistant (POC Validation)

This guide takes you from zero to a running app. Follow every step in order.
Estimated time: 45–60 minutes.

---

## What you will have at the end

- A running Next.js app at `http://localhost:3000`
- Convex backend live and synced
- OpenAI NLP parsing working (tested via a standalone script)
- Signup, login, and password reset flows functional
- Push notification toggle wired up
- An admin account you can log into at `/admin`

---

## Part 1 — Create accounts (do this first, in any order)

### 1.1 — Convex account

1. Go to **https://convex.dev**
2. Click **"Get started for free"**
3. Sign up with GitHub (recommended) or email
4. Once signed in, you land on the Convex dashboard — you do not need to create a project manually, the CLI will do it

---

### 1.2 — OpenAI account and API key

1. Go to **https://platform.openai.com**
2. Sign up or log in
3. Click your profile icon (top right) → **"API keys"**
4. Click **"+ Create new secret key"**
5. Give it a name (e.g. "todo-assistant") → click **"Create secret key"**
6. **Copy the key immediately** — it is only shown once. Save it somewhere safe (e.g. a notes app). It looks like: `sk-proj-abc123...`
7. You will need to add a payment method and some credit. Go to **Billing** → **Add payment method** → add $5–10 credit. GPT-4o-mini costs ~$0.15 per 1000 calls — more than enough for POC testing.

---

### 1.3 — Cloudflare account and Turnstile keys

Turnstile is Cloudflare's captcha. It is free.

1. Go to **https://dash.cloudflare.com**
2. Sign up or log in (you do not need a domain)
3. In the left sidebar scroll down to **"Turnstile"** and click it
4. Click **"Add site"**
5. Fill in:
   - **Site name:** `todo-assistant` (or anything)
   - **Domain:** type `localhost` and press Enter to add it
   - **Widget type:** select **"Invisible"**
6. Click **"Create"**
7. You will see two keys:
   - **Site Key** — starts with `0x4AA...` — this goes in your frontend
   - **Secret Key** — this goes in your backend (Convex)
8. Copy both keys and save them somewhere safe

> **Note:** For local development with `localhost`, Cloudflare also provides universal test keys that always pass. If you run into any captcha issues during testing, use these:
> - Test site key: `1x00000000000000000000AA`
> - Test secret key: `1x0000000000000000000000000000000AA`

---

## Part 2 — Set up the project

Open a terminal (Command Prompt, PowerShell, or Windows Terminal) and navigate to the project:

```
cd F:\claude\ai-weekender
```

All commands in this guide should be run from this directory unless stated otherwise.

---

### 2.1 — Install packages

```
npm install
```

Wait for it to finish. You will see some warnings about vulnerabilities — ignore them for now.

---

### 2.2 — Generate VAPID keys for push notifications

VAPID keys identify your server to the browser push service. You generate them once and never change them.

```
npx web-push generate-vapid-keys
```

You will see output like:

```
=======================================

Public Key:
BNlMxyz...

Private Key:
abc123...

=======================================
```

Copy both keys and save them. You will need them in the next steps.

---

### 2.3 — Create the `.env.local` file

This file stores public configuration that the browser needs. It must stay on your machine and never be committed to git.

In the project folder (`F:\claude\ai-weekender`), create a new file called exactly `.env.local` (note the dot at the start). Open it in any text editor (Notepad is fine) and paste the following, replacing the placeholder values:

```
NEXT_PUBLIC_CONVEX_URL=      # fill in after step 2.4
NEXT_PUBLIC_TURNSTILE_SITE_KEY=your_turnstile_site_key
NEXT_PUBLIC_VAPID_PUBLIC_KEY=your_vapid_public_key
```

Leave `NEXT_PUBLIC_CONVEX_URL` blank for now — you will fill it in after the next step.

---

### 2.4 — Connect to Convex

This step links your local project to your Convex account, creates a new Convex project, and uploads all your backend functions and database schema to the cloud.

Run:

```
npx convex dev
```

What happens:
1. A browser window opens asking you to log in to Convex — log in with the same account you created in step 1.1
2. It asks you to create a new project — type a name like `todo-assistant` and press Enter
3. Back in the terminal, you will see it deploy your schema and functions. It ends with something like:

```
✔ Deployed Convex functions:
  ...
✔ Convex functions ready! (15 functions)

   You can now use your app with Convex at:
   https://happy-animal-123.convex.cloud
```

4. **Copy the URL** (the `https://happy-animal-123.convex.cloud` part) — this is your `NEXT_PUBLIC_CONVEX_URL`

5. Open `.env.local` and fill in:
   ```
   NEXT_PUBLIC_CONVEX_URL=https://happy-animal-123.convex.cloud
   ```

> **Keep this terminal window open.** `npx convex dev` runs continuously and syncs any changes you make to your Convex functions. If you close it, open a second terminal for other commands.

---

### 2.5 — Set Convex environment variables

These are the secret keys that your backend (Convex) needs. They are stored securely in the Convex cloud — never in your code.

1. Open the Convex dashboard: **https://dashboard.convex.dev**
2. Click on your project (`todo-assistant`)
3. Click **"Settings"** in the left sidebar
4. Click **"Environment Variables"**
5. Add each of the following by clicking **"Add variable"**:

| Variable Name | Value |
|---|---|
| `OPENAI_API_KEY` | Your OpenAI key from step 1.2 (starts with `sk-proj-...`) |
| `TURNSTILE_SECRET_KEY` | Your Turnstile secret key from step 1.3 |
| `VAPID_PUBLIC_KEY` | Your VAPID public key from step 2.2 |
| `VAPID_PRIVATE_KEY` | Your VAPID private key from step 2.2 |
| `VAPID_SUBJECT` | `mailto:bhuyam@gmail.com` |

After adding each one, click **"Save"**. The `npx convex dev` terminal will show a message confirming the env var was updated.

---

## Part 3 — Run the app

### 3.1 — Start the development server

Open a **new terminal window** (keep the `npx convex dev` one running) and run:

```
cd F:\claude\ai-weekender
npm run dev
```

You will see:

```
  ▲ Next.js 16.2.4
  - Local:        http://localhost:3000
  - Network:      http://192.168.x.x:3000
```

Open **http://localhost:3000** in your browser. You should see the landing page with an "Add a task" button.

---

## Part 4 — POC validation

### POC 2 — Test OpenAI NLP parsing (do this first, no browser needed)

Open a **new terminal** (keep the other two running) and run:

```
cd F:\claude\ai-weekender
set OPENAI_API_KEY=sk-proj-your-key-here
node poc/poc2-test-harness.mjs
```

On Mac/Linux use `export OPENAI_API_KEY=...` instead of `set`.

This runs 15 natural language task inputs through GPT-4o-mini and prints a table showing:
- The parsed task title
- The parsed due date and reminder time
- Latency per call
- Pass/fail for each case
- p50 and p95 latency at the end

**What to look for:**
- p50 latency should be under 1,200ms
- p95 latency should be under 2,000ms
- At least 10 of 15 cases should parse correctly (some ambiguous ones will fail — that is expected)

Save or screenshot the output — we will review it together.

---

### POC 1 — Signup flow with Turnstile

1. Go to **http://localhost:3000**
2. Click **"Add a task"**
3. Type a task like `Call dentist tomorrow at 3pm, remind me at 2pm`
4. Click submit — the Turnstile captcha runs invisibly in the background
5. You should see the signup/login prompt appear
6. Click **"Create account"**
7. On the signup page, enter your email and a password
8. Submit the form — you should be redirected to the dashboard with your task already added

**What to verify:**
- The task you entered before signing up appears in the dashboard immediately after signup
- No errors in the browser console (press F12 to open developer tools)

---

### POC 6 — Password reset flow

1. Go to **http://localhost:3000/reset-password**
2. Enter the email address you signed up with
3. Complete the Turnstile (invisible)
4. Click submit — you should see a "Set new password" form appear
5. Enter a new password
6. Submit — you should be redirected to login
7. Log in with the new password to confirm it worked

---

### POC 7 — localStorage timing (verified during POC 1)

If POC 1 worked correctly (task appeared after signup), POC 7 is validated. The useEffect pattern handled the timing correctly.

---

### POC 3, 4, 5 — Push notifications

1. Log in and go to the dashboard at **http://localhost:3000/dashboard**
2. Find the **"Reminders"** toggle (small switch, top area of the page)
3. Click it — your browser will show a **"This site wants to send notifications"** popup
4. Click **"Allow"**
5. The toggle should turn cyan (`#00bbff`) — this means your push subscription was saved to Convex

**To test a reminder firing:**
1. Add a task with a reminder time 2–3 minutes from now (type something like `Test reminder in 2 minutes, remind me in 1 minute`)
2. Wait — at the reminder time you should see a browser notification appear even if the tab is minimised
3. Click **"Mark Complete"** in the notification — go back to the dashboard and verify the task shows as complete

**What to verify:**
- Toggle turns on/off without errors
- Notification appears at roughly the correct time (within a few seconds)
- "Mark Complete" in the notification actually marks the task complete in the dashboard

---

## Part 5 — Create your admin account

### 5.1 — Sign up as admin

The admin user is created by signing up through the normal flow and then promoting that account. If you already signed up in POC 1, skip to step 5.2. If you want a separate admin account, sign up with a different email first.

---

### 5.2 — Promote your account to admin

1. Go to the Convex dashboard: **https://dashboard.convex.dev**
2. Click your project (`todo-assistant`)
3. Click **"Functions"** in the left sidebar
4. Find **`adminSetup`** in the function list and click it
5. Click **`setAdminByEmail`**
6. In the **"Arguments"** panel that appears, enter:
   ```json
   { "email": "your@email.com" }
   ```
   Replace with the email you signed up with.
7. Click **"Run"**
8. You should see: `{ "success": true, "message": "your@email.com is now an admin." }`

---

### 5.3 — Verify admin access

1. Log in to the app at **http://localhost:3000/login**
2. After logging in, check the navigation bar — you should see an **"Admin"** link
3. Click it — you should be taken to **http://localhost:3000/admin**
4. You should see the stats bar and your user listed in the users table

---

## Part 6 — What to report back

Once you have run through the above, note down:

1. **POC 2 results** — the full table output from the test harness, or a screenshot
2. **Any errors** you saw in the browser console (F12 → Console tab) during signup, task creation, or push notification testing
3. **Push notification result** — did the notification appear? Did "Mark Complete" work?
4. **Password reset** — did the flow complete without errors?

We will review these results together and do a final pass before starting the full build.

---

## Troubleshooting

**`npx convex dev` says "not authenticated"**
→ Run it again — it will open a browser window to log in

**"NEXT_PUBLIC_CONVEX_URL is not defined" error in browser**
→ Make sure `.env.local` is in the root of the project (`F:\claude\ai-weekender\.env.local`) and that you restarted `npm run dev` after creating it

**Turnstile widget not appearing**
→ Double-check `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in `.env.local`. Try the universal test key: `1x00000000000000000000AA`

**Push notifications not appearing**
→ Make sure you clicked "Allow" when the browser prompted. Check that `VAPID_PUBLIC_KEY` in Convex env vars matches `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in `.env.local` (they must be identical)

**"Cannot find module './\_generated/api'" error**
→ `npx convex dev` must be running. The `_generated` folder is created by it automatically.

**Task not appearing after signup**
→ Open browser console (F12) and look for errors during the signup redirect. The most common cause is a missing or mismatched Convex URL.

**Admin page shows "Unauthorised"**
→ Make sure you ran the `setAdminByEmail` mutation in step 5.2 with the exact email you are logged in with (case-sensitive)
