# Mel OS

Mel OS is a private "second brain" web app: thoughts, to-dos, habits, money, health, calendar, travel, wishlist and people in one place, kept for years. It runs in any browser, installs on the iPhone home screen, and costs $0 (free tiers only).

- **Front end:** static files in this folder, published free on GitHub Pages.
- **Back end:** a free Supabase project (database, login, file storage, Edge Functions).
- **Your data** lives only in your Supabase database. Only your login can read it.

---

## Try it now (demo mode, 1 minute)

```sh
cd ~/Desktop/MelOS
python3 -m http.server 8000
```

Open <http://localhost:8000>. With `config.js` left empty, Mel OS runs in **demo mode**: sample data, stored only in that browser, with no login. Nothing leaves your computer.

---

## Go live (about 45 minutes, once)

| # | Step | Where |
|---|------|-------|
| 1 | Create a free Supabase project | supabase.com |
| 2 | Create the database tables | Supabase SQL editor (or CLI) |
| 3 | Create your login and close sign-ups | Supabase → Authentication |
| 4 | Put the project URL + anon key in `config.js` | this folder |
| 5 | Set secrets and deploy the Edge Functions | Terminal (Supabase CLI) |
| 6 | Publish on GitHub Pages | github.com |
| 7 | Install on iPhone | Safari |

### 1. Create a Supabase project

1. Sign up at <https://supabase.com> with your own account and click **New project** (Free plan).
2. Pick a region near you and save the database password somewhere safe (password manager).
3. When it's ready, open **Project Settings → API** (or **API Keys**). You need:
   - **Project URL**, e.g. `https://abcdefgh.supabase.co`. The part before `.supabase.co` is your **project ref**.
   - **anon / publishable key**: safe to put in the app.
   - **service_role / secret key**: never put this anywhere. Mel OS doesn't need you to copy it; Edge Functions get it automatically.

### 2. Create the tables

**Easiest:** Supabase → **SQL Editor** → New query → paste all of `supabase/migrations/0001_init.sql` → **Run**. Then do the same, in order, with `0002_cycle.sql` (the Cycle tables), `0003_workouts.sql` (the Workouts tables), `0004_icons.sql` (Lucide icons for projects, goals and habits) `0005_routines_photos.sql` (workout routines, photo framing and credits, journal stickers and weather) and `0006_todo_order.sql` (your drag order for to-dos).

**Or with the CLI** (see step 5 for installing it):

```sh
supabase link --project-ref <project-ref>
supabase db push
```

This creates one table per data type, turns on Row Level Security for every table (each row is visible only to the account that owns it), and creates a private `receipts` storage bucket for receipts and photos.

### 3. Create your login, then close sign-ups

1. **Authentication → Users → Add user → Create new user.** Enter your email and a long password, tick **Auto Confirm User**.
2. Copy your user's **UID** (click the user). This is your `OWNER_USER_ID` for step 5.
3. **Authentication → Sign In / Providers** (or **Providers → Email**): turn **off** "Allow new users to sign up". Now nobody else can create an account.
4. **Authentication → URL Configuration:**
   - **Site URL:** your GitHub Pages address from step 6, e.g. `https://<github-username>.github.io/<repo-name>/`
   - **Redirect URLs:** add the same address, plus `http://localhost:8000/` if you test locally.

### 4. Fill in `config.js`

```js
window.MELOS_CONFIG = {
  supabaseUrl: 'https://<project-ref>.supabase.co',
  supabaseAnonKey: '<anon or publishable key>',
};
```

Only these two values go in the app. The anon key is public by design; Row Level Security protects your data.

### 5. Secrets and Edge Functions

Install the Supabase CLI (Mac):

```sh
brew install supabase/tap/supabase
supabase login
cd ~/Desktop/MelOS
supabase link --project-ref <project-ref>
```

Make three random tokens (run once per token and copy each result):

```sh
openssl rand -hex 24
```

Set the secrets. They are stored in Supabase only, never in the code:

```sh
supabase secrets set \
  OWNER_USER_ID=<your user UID from step 3> \
  CAPTURE_TOKEN=<random token 1> \
  HEALTH_TOKEN=<random token 2> \
  SYNC_TOKEN=<random token 3> \
  GEMINI_API_KEY=<key from Google AI Studio, see below> \
  MELOS_TIMEZONE=America/Toronto
```

Apple Calendar secrets are added later (see [Apple Calendar](#apple-calendar-two-way-sync)).

Deploy all six functions:

```sh
supabase functions deploy
```

If it complains about Docker, run `supabase functions deploy --use-api` instead.

| Function | What it does | Who can call it |
|---|---|---|
| `ai-sort` | Sorts a Thought Dump entry (to-do, travel, wishlist…) with Gemini, or keyword rules if Gemini is unavailable | You, signed in |
| `capture` | Receives shares from the "Send to Mel OS" Shortcut and files them to their tab (or the Thought Dump inbox if unsure) | Requests with `CAPTURE_TOKEN` |
| `health-ingest` | Saves daily sleep, steps, heart rate and Apple Watch workouts; ticks "asleep before 12" / "up by 8" and workout habits | Requests with `HEALTH_TOKEN` |
| `caldav-sync` | Two-way Apple Calendar sync | You, signed in, or GitHub Actions with `SYNC_TOKEN` |
| `link-preview` | Gets the title, image and price from a pasted product link | You, signed in |
| `trip-share` | Read-only page data for a trip you chose to share | Anyone with that trip's link, while sharing is on |

`supabase/config.toml` turns off Supabase's gateway JWT check for these functions because each one checks the caller itself (login, token, or share link). Keep the in-code checks.

**Optional secrets**

| Secret | Default | Use |
|---|---|---|
| `MELOS_TIMEZONE` | `America/Toronto` | Your timezone, for "today", bedtimes and all-day events |
| `GEMINI_MODEL` | `gemini-flash-latest` | Pin a specific Gemini model |
| `ALLOWED_ORIGIN` | `*` | Set to `https://<github-username>.github.io` so only your site can call the functions from a browser |
| `CALDAV_URL` | `https://caldav.icloud.com/` | Only if you use a non-iCloud CalDAV server |

#### Gemini API key (free)

1. Go to <https://aistudio.google.com/apikey> and sign in with a personal Google account.
2. **Create API key**, copy it, and set it as `GEMINI_API_KEY` (above). Don't paste it anywhere else.

The free tier has per-minute and per-day request limits. When you hit them, or if the key is missing, Mel OS falls back to keyword rules automatically and keeps working. On the free tier Google may use prompts to improve its products, so Thought Dump text you capture is sent to Google. If you don't want that, leave `GEMINI_API_KEY` unset and Mel OS uses the rules only.

### 6. Publish on GitHub Pages

1. Create a GitHub repository and push this folder to the `main` branch.
   - **The repo must be public for $0.** GitHub Pages on private repos needs a paid plan. That's fine: the code holds no secrets (only the public anon key) and your data stays in Supabase.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. Every push to `main` now publishes the site (`.github/workflows/pages.yml`). Your address is `https://<github-username>.github.io/<repo-name>/`. Put it in Supabase's Site URL (step 3).
4. Repo **Settings → Secrets and variables → Actions → New repository secret**, add:

| Repo secret | Value | Used by |
|---|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | keep-awake + calendar sync |
| `SUPABASE_ANON_KEY` | the anon / publishable key | keep-awake |
| `SYNC_TOKEN` | same value as the Supabase secret `SYNC_TOKEN` | calendar sync |

**Scheduled jobs**

| Workflow | Schedule | Why |
|---|---|---|
| `keepalive.yml` | every 3 days | Free Supabase projects pause after 7 days with no activity. This makes a tiny database request so yours never pauses. |
| `caldav.yml` | every 30 minutes | Runs the Apple Calendar sync. Skips quietly until `SYNC_TOKEN` is set. |

GitHub switches off scheduled workflows after 60 days with no commits to the repo, and emails you first. Re-enable them from the **Actions** tab, or push any commit.

### 7. Install on iPhone, iPad and Mac

- **iPhone / iPad:** open your GitHub Pages address in **Safari → Share → Add to Home Screen.** Sign in once.
- **Mac:** Safari → **File → Add to Dock**, or Chrome's install icon in the address bar.

Same login everywhere; data syncs through Supabase.

---

## iOS Shortcuts

Both Shortcuts contain a token. Don't share them; if you ever do, rotate the token (see [Security](#security)).

### "Send to Mel OS" (share sheet)

Share any Instagram, TikTok or YouTube post, link or text to Mel OS. When the AI is sure what it is, it goes straight to its tab (Wishlist, Travel, Recipes, Workouts, Learning, To-Dos…). Anything it's unsure about lands in the Thought Dump inbox for you to check.

1. **Shortcuts → +** → name it **Send to Mel OS**.
2. Tap **ⓘ** (details) → turn on **Show in Share Sheet**. Set it to receive **URLs**, **Text** and **Safari web pages**.
3. Add the action **Get Contents of URL**:
   - **URL:** `https://<project-ref>.supabase.co/functions/v1/capture`
   - **Method:** POST
   - **Headers:** `x-melos-token` = your `CAPTURE_TOKEN`
   - **Request Body:** JSON, two Text fields: `url` = *Shortcut Input*, `text` = *Shortcut Input*
4. Optional: add **Get Dictionary Value** `filed_to` from *Contents of URL*, then **Show Notification** "Saved to *Dictionary Value*" (it's empty when the save went to the inbox).

The reply is `{"ok": true, "type": "travel", "title": "…", "filed_to": "Travel"}`; `filed_to` is `null` when it went to the inbox.

### "Health → Mel OS" (daily automation)

Sends last night's sleep plus yesterday's steps and resting heart rate every morning. Sleep also ticks bedtime/wake habits.

**Shortcuts → Automation → + → Time of Day** (e.g. 9:00 AM, Daily) → **Run Immediately** → **New Blank Automation**, then add:

1. **Date** = Current Date → **Adjust Date: Get Start of Day** → rename the result *Today*.
2. **Adjust Date: Subtract 1 day** from *Today* → rename it *Yesterday*.
3. **Sleep:**
   - **Find Health Samples** where Type is *Sleep*, Start Date is in the last *1 day*, Value is *Core*, *Deep* or *REM* (any). Sort by Start Date, oldest first.
   - **Get Details of Health Sample: Duration** → **Calculate Statistics: Sum** → **Convert** to *minutes* → this is `sleep_minutes`.
   - From the same samples: **Get First Item** → **Get Details: Start Date** → **Format Date: ISO 8601** → `bedtime`.
   - **Get Last Item** → **Get Details: End Date** → **Format Date: ISO 8601** → `wake_time`.
   - Optional: repeat the Find + Sum + Convert with Value = *Deep*, *Core*, *REM* only, for `sleep_deep`, `sleep_core`, `sleep_rem` (minutes).
4. **Get Contents of URL** (sleep, saved under today's date):
   - **URL:** `https://<project-ref>.supabase.co/functions/v1/health-ingest`, **Method:** POST
   - **Headers:** `x-melos-token` = your `HEALTH_TOKEN`
   - **Request Body:** JSON with `sleep_minutes`, `bedtime`, `wake_time` (and the stage fields if you made them)
5. **Steps and heart rate for yesterday:**
   - **Find Health Samples** where Type is *Steps*, Start Date is between *Yesterday* and *Today* → **Calculate Statistics: Sum** → `steps`.
   - **Find Health Samples** where Type is *Resting Heart Rate*, Start Date is between *Yesterday* and *Today*, Limit 1 → **Get Details: Value** → `resting_hr`.
   - **Format Date** *Yesterday* with Custom format `yyyy-MM-dd` → `date`.
   - **Get Contents of URL** to the same address and header, JSON body `date`, `steps`, `resting_hr`.
6. **Apple Watch workouts for yesterday** (optional, fills the Workouts page):
   - **Find Health Samples** where Type is *Workouts*, Start Date is between *Yesterday* and *Today*.
   - **Repeat with Each** sample: make a **Dictionary** with `type` = *Name* (e.g. "Running"), `start` = *Start Date*, `end` = *End Date* (both formatted ISO 8601). Add `calories`, `distance_km` or `avg_hr` if you have them. **Add to Variable** *Workouts*.
   - **Get Contents of URL** to the same address and header, JSON body `date` (yesterday) and `workouts` = the *Workouts* variable (as an Array).

**What health-ingest accepts.** One day as JSON, or `{"days": [ {…}, {…} ]}`. All fields are optional. The function is lenient:

| Field | Examples it understands |
|---|---|
| `date` | `2026-12-19`, ISO date-time. Missing = today in `MELOS_TIMEZONE`. |
| `sleep_minutes` / `sleep_hours` | `452`, `"7.5"` (hours), `"7 hr 32 min"`, `"7:32"` |
| `sleep_deep`, `sleep_core`, `sleep_rem` | minutes (plain numbers 12 or under are read as hours) |
| `bedtime`, `wake_time` | `"23:41"`, `"11:41 PM"`, ISO date-time |
| `steps` | `8421`, `"10,234"`, a list (summed) |
| `resting_hr` | `58`, a list (averaged) |
| `hr_samples` | a list of numbers or objects (stored as-is) |
| `workouts` | a list of `{type, start, end}` with optional `minutes`, `calories`, `distance_km`, `avg_hr`. `type` is Apple's name ("Running", "Traditional Strength Training", "Pilates"…) and picks the kind: run, gym, class, home or other. |

Each Watch workout is saved once: sending the same day again never duplicates it or undoes edits you made in the app. It also checks off this year's yes/no habit named like "Workout", "Exercise" or "Gym" for that day. Logging a workout by hand in the app does the same.

Sleep is filed under the date you **woke up**, so the 19 December row holds the night of 18→19 December. Bedtime habits compare on a night clock: 23:50 counts as before a 00:00 target and 00:30 counts as after it. Wake habits ("up by 8") pass at or before the target time. The habit log's `value` is the actual time in minutes after midnight.

Test from a Mac terminal:

```sh
curl -X POST "https://<project-ref>.supabase.co/functions/v1/health-ingest" \
  -H "x-melos-token: <HEALTH_TOKEN>" -H "Content-Type: application/json" \
  -d '{"sleep_minutes": 452, "bedtime": "23:41", "wake_time": "07:13", "steps": 8421}'
```

---

## Apple Calendar (two-way sync)

1. Go to <https://account.apple.com> (appleid.apple.com) → **Sign-In and Security → App-Specific Passwords → +**, name it "Mel OS", and copy the password (format `abcd-efgh-ijkl-mnop`). This is not your Apple ID password, and you can revoke it there at any time.
2. Set the secrets:

   ```sh
   supabase secrets set ICLOUD_USERNAME=<your Apple ID email> ICLOUD_APP_PASSWORD=<app-specific password>
   ```

3. In Mel OS: **Account → Sync now**. After that, GitHub Actions syncs every 30 minutes.

How it behaves:

- Each Apple calendar becomes a Mel OS calendar with the **same colour**.
- Events from 30 days ago to 180 days ahead are pulled in. Events you add in Mel OS to an Apple-linked calendar are created in Apple Calendar; edits you make in Mel OS are sent back.
- If an event changed in both places, Apple Calendar's version wins.
- Repeating events show as one entry per occurrence. Edit those in Apple Calendar; Mel OS treats them as read-only.
- Events deleted in Apple Calendar disappear from Mel OS at the next sync. To delete an Apple event, delete it in Apple Calendar.
- Events in Mel OS-only calendars (names that don't match an Apple calendar) stay in Mel OS.

---

## Import your Notion expenses (once)

1. In Notion, open the expenses database → **••• → Export → Markdown & CSV** → unzip the download.
2. In Mel OS: **Expenses → Import CSV** and pick the `.csv` file.

Expected columns: `Date, Name, Location, Category, Amount, Card Used, Notes`. Categories: Travel, Food, Entertainment, Shopping, Miscellaneous, Bills & Logistics. Amounts are CA$.

---

## Costs: $0

| Service | Free tier limits that matter | What Mel OS does about it |
|---|---|---|
| Supabase | 500 MB database, 1 GB file storage, 5 GB egress/month, 500,000 Edge Function calls/month; **pauses after 7 days idle**; 2 free projects | Stores links and thumbnails for social saves, not videos. `keepalive.yml` prevents pausing. |
| GitHub Pages + Actions | Pages is free for **public** repos. Actions minutes are unlimited for public repos (2,000/month for private) | Keep the repo public. If you go private, change `caldav.yml` to hourly. |
| Google Gemini API | Free tier with per-minute and per-day limits (see Google AI Studio) | Falls back to keyword rules when limits are hit or the key is missing. |
| Apple Health, iCloud Calendar, Shortcuts | Free | — |

If Supabase ever pauses anyway, open the project in the Supabase dashboard and click **Restore**; nothing is lost.

---

## Security

**Where each secret lives**

| Secret | Lives in | Never in |
|---|---|---|
| Supabase URL + anon key | `config.js` (public, by design) | — |
| Service-role key | Supabase only (automatic inside functions) | the repo, the app, Shortcuts |
| `GEMINI_API_KEY`, `ICLOUD_USERNAME`, `ICLOUD_APP_PASSWORD`, `OWNER_USER_ID` | Supabase secrets | the repo, the app |
| `CAPTURE_TOKEN`, `HEALTH_TOKEN` | Supabase secrets + your iPhone Shortcuts | the repo, the app |
| `SYNC_TOKEN` | Supabase secrets + GitHub repo secrets | the repo files |

**How your data is protected**

- **Login required** everywhere, and sign-ups are off, so yours is the only account.
- **Row Level Security** on every table: the database itself refuses to return rows that aren't yours, even to someone holding the anon key.
- **Receipts and photos** are in a private bucket, in a folder named after your user id; they're opened with short-lived signed links.
- **Shared trips** are the only public data. A trip is shared only when you turn sharing on. The link shows only the fields you toggle (scores, tips, photos; private notes are off by default), never ids or anything else. Turn sharing off or make a new link to revoke it instantly.
- **Link previews** fetch only public web addresses (no local or private network addresses) with a 6-second timeout.

**Rotating a token** (do this if a phone is lost or a Shortcut was shared):

```sh
supabase secrets set CAPTURE_TOKEN=$(openssl rand -hex 24)
```

Then paste the new value into the Shortcut header. Same for `HEALTH_TOKEN`, and for `SYNC_TOKEN` (also update the GitHub repo secret). To cut off Apple Calendar access, revoke the app-specific password at account.apple.com.

Never paste the service-role key, Gemini key, iCloud password or tokens into `config.js`, a commit, a chat or an issue. `.gitignore` excludes `.env` files.

---

## What's where

```
index.html, config.js, manifest.webmanifest, sw.js   app shell + PWA
css/, js/, icons/                                     the app (js/schema.js = data model)
supabase/migrations/0001_init.sql                     tables, RLS, storage bucket
supabase/migrations/0002_cycle.sql                    Cycle tables (owner-only RLS)
supabase/migrations/0003_workouts.sql                 Workouts log + saved-workouts library
supabase/migrations/0004_icons.sql                    Lucide icon per project, goal and habit
supabase/functions/                                   Edge Functions (+ _shared helpers)
supabase/config.toml                                  function settings
.github/workflows/                                    Pages deploy, keep-awake, calendar sync
```

**Adding a field later:** add it to `js/schema.js`, then add a new migration file, e.g. `supabase/migrations/0005_add_x.sql` with `alter table public.<table> add column <name> <type>;`, and run it the same way as step 2.
