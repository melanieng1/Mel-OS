# Mel OS — Project Brief

**Mel OS** (written "Mel OS": capital O and S) is a personal "second brain" / life dashboard for one user (Melanie). Single source of truth for thoughts, to-dos, habits, money, health, calendar, things to buy, travel, people — continuous across years (2027, 2028, 2029…).

## Hard requirements
- **$0 cost.** Free tiers only.
- **Private.** Login required; only the owner can see data. One deliberate exception: a trip itinerary can be shared as a **read-only link** (see Travel).
- **Real web app, not hosted on Claude.** Front end on **GitHub Pages**.
- **Installable PWA** (iPhone home screen) + works on laptop/iPad; same login everywhere. Needs an **Account** page.
- Must hold lots of data long-term.

## Stack (decided)
- Front end: static app on GitHub Pages, PWA (manifest + service worker).
- Backend: **Supabase free plan** — Postgres, Auth (single user), Edge Functions, Row Level Security on every table.
  - Free plan: 500 MB DB, 1 GB file storage, unlimited API requests. Pauses after 1 week of inactivity → add a free GitHub Actions scheduled ping.
  - Store links/thumbnails URLs for saved reels, not video files.
- Secrets (AI key, iCloud app-specific password, any tokens) live ONLY in Supabase Edge Function secrets — never in front-end code or the repo.
- AI sorting: needs a free-tier LLM API (TBD) called from an Edge Function; keyword/rule-based fallback if quota runs out.

## Integrations
- **Apple Health** (sleep, heart rate, steps): no web API. Use a free iOS **Shortcuts** automation (Find Health Samples → Get Contents of URL POST to an Edge Function) daily. Sleep auto-fills habits like "asleep before 12" / "up by 8".
- **Apple Calendar**: two-way sync via iCloud **CalDAV** from an Edge Function (app-specific password). Map Apple calendar colours 1:1 (colours are per calendar).
- **Instagram/TikTok saves**: Muse (Meta's agent) has no known way to push to custom apps. Plan:
  1. iOS share-sheet Shortcut "Send to Mel OS" → Edge Function → AI routes it to a Library section (Wishlist, Travel, Recipes, Learning).
  2. Optional: read the existing Muse → Notion database via Notion API in the background.
  - There is no separate "Saved (Muse)" page: social saves, Thought Dump entries and manual adds all land in the same Library sections.
- **Notion expenses**: one-time CSV import.

## Design decisions (Dec 2026)
- **$0:** free libraries only.
- **Icons:** one set for the whole app, **Lucide** (ISC). The icons are inlined in `js/icons.js`; use `lucide(name, size)` from `js/ui.js`.
- **Cycle data** is the most sensitive data in the app. It stays behind login like everything else and is hidden from Home by default.
- **Saving behaviour:** saves go straight to their own tabs. Anything the AI is unsure about lands in the Thought Dump inbox.
  - "Sure" means confidence ≥ 0.75 (`AUTO_FILE` in `js/ai.js` and `supabase/functions/_shared/classify.ts`). A `#type` hashtag (e.g. `#wishlist`) makes it sure.
  - Rule fallback scores every type by matching rules: one clear winner is sure; a tie or no match goes to the Inbox.
  - Filed captures show a "Filed to X · Undo" toast (`announceCapture`); Undo and "Back to Inbox" call `unfile()`, which deletes the routed row.
  - Notes are kept as notes in Thought Dump; people mentions attach to the matched person.
  - The share-sheet `capture` Edge Function files the same way and returns `filed_to` for the Shortcut's notification.
- **Build order:**
  1. Sidebar (done).
  2. Customizable Home (done).
  3. Cycle (done).
  4. Workouts (done).
  5. Revisit the existing pages one at a time, in sidebar order. Thought Dump + saving behaviour: done. To-Dos: done. Projects: done. Calendar: done. Goals: done. People: done. Habits: done. Journal: done. Health: done. Cycle: done. Workouts: done. Recipes: done. Expenses: done. Learning: done. Travel: done. Wishlist: done. Yearly Wrapped (with video): done. Account: done. Step 5 complete.
- **Process:** stop for Melanie's feedback after each step before starting the next.
- **App-wide (Dec 2026 update):**
  - **Capture box:** Home and Thought Dump share one capture box (`captureBox()` / `wireCapture()` in `js/ui.js`): auto-growing text, a plain mic icon (Dictate) and a rounded-square up-arrow send button that's grey while the box is empty and black once there's text. Enter sends, Shift+Enter adds a line. The phone's + button opens the same box in a sheet (`openCapture()` in `js/capture.js`).
  - **Filters are dropdowns,** not chip rows, on Recipes, Learning, Wishlist and Travel (`filterSelect()` in `js/ui.js`, listen for `change` on `[data-filter]`).
  - **Even layouts:** card grids use equal-height rows (`grid-auto-rows: 1fr`).
  - **Import from a link** (`js/link-import.js`): paste a YouTube, TikTok, Instagram, Google Maps or web link and "Auto-fill" (or just paste) fills the form; everything stays editable. In demo mode only the link itself, YouTube/TikTok oEmbed and Google Maps names and pins are read; with Supabase the `link-preview` Edge Function also reads page metadata, JSON-LD recipes and places, YouTube descriptions and prices. Instagram mostly gives only the source.
  - **Voice is dictation only (Dec 2026):** no orb, no voice overlay, nothing speaks back, nothing is sent automatically. The mic types what she says into the box (`wireDictate()` on top of `dictate()` in `js/ui.js`, Web Speech API, keeps listening across pauses); tap it again (red square while listening) or start typing to stop. Send (or Enter) sends; a capture with dictated words is saved with source `voice`.

## Sidebar
Home sits alone at the top. Each section is listed with its tabs and their Lucide icons:
- **Productivity:** Thought Dump (brain), To-Dos (square-check), Projects (folder-kanban), Calendar (calendar), Goals (target), People (users).
- **Self-care:** Habits (flame), Journal (notebook-pen), Health (heart-pulse), Cycle (moon), Workouts (dumbbell), Recipes (chef-hat).
- **Lifestyle:** Expenses (wallet), Learning (graduation-cap), Travel (plane), Wishlist (gift).
- **Pinned to the bottom:** Yearly Wrapped (sparkles), Account (user).

Notes:
- Cycle uses moon, not droplet, because the Habits water tracker already uses drops.
- Health and Workouts stay separate pages.
- `NAV` in `js/app.js` is the source of truth for the default order.
- **Her own order:** press and drag a tab (hold, then drag on phones) to move it within or between sections; a blue line shows where it lands, no grip icons, Undo toast. Saved to the account as `settings` key `nav_order` (one slug list per NAV group, cached on the device in `melos:nav_order`); tabs added later keep their default section (`navGroups()`).
- Drag code is shared with To-Dos: `dragSort()` in `js/drag-sort.js` (pointer events, blue `.drop-line`, auto-scroll, Esc cancels).

## Page specs
- **Home**: greeting + a **customizable widget grid**.
  - **Customize** turns on edit mode: drag to reorder (SortableJS, vendored in `vendor/`), S / M / L to resize (1 column / 2 columns / full width), ✕ to remove, plus a "+ Add widget" gallery grouped by sidebar section.
  - **Widgets:** Quick capture, Today's focus, Schedule, Goals, Birthdays, Resurfaced, Habits today, Habit heatmap, Mood, Health snapshot, Cycle phase (private, never on by default), Today's workout, Month spending.
  - **Saving:** the layout is saved to the account (`settings` keys `home_layout_desktop` / `home_layout_phone`). Phones (≤760px) get their own layout.
  - **Code:** `js/pages/home.js`, widgets in `js/pages/a-widgets.js`.
  - **Figma:** 01 Home (with Customize button), 01b Home · Customize, 01c Home · Add widget.
  - Replaces a weekly check-in.
  - Widgets in a row are the same height, also while editing. Outside edit mode the last widget in a row widens to fill empty columns (`fillRows()`, display only).
- **Thought Dump**: zero-effort capture (text box + voice-to-text). AI sorts each entry into type (project idea, to-do, note, people, learning, wishlist, travel e.g. "I want to go to London"), adds tags, extracts due dates, links related entries. Views: **brain map** drawn as an actual brain made of glowing nerves on a dark navy panel (inspired by a neural-network brain image): each section is a glowing hub in a brain region (Projects frontal, To-Dos top, Notes parietal, Learning, People temporal, Wishlist occipital, Travel cerebellum), each thought is a spark wired to its hub by a nerve, dashed white curves are AI-found links, and tapping a spark shows a frosted tooltip), Inbox to review/accept/edit AI labels, List, Timeline, search.
  - The capture box is the shared one (same as Home), with the Dictate button and an icon-only send button.
  - Inbox holds only the unsure items; a "Recently filed" side column (last 2 weeks) shows where sure ones went, with "Back to Inbox".
  - Type icons are Lucide (`typeIcon()` in `js/pages/a-lib.js`), not emoji.
  - Figma: 02 Thought Dump (brain map), 02b Thought Dump · Inbox.
- **To-Dos**: Now / Next / Later columns, AI priority (due date + priority + age), "continue where you left off" projects, drag onto Calendar to time-block.
  - Hovering a card explains its rank (`whyRank()` in `js/pages/a-lib.js`).
  - **Drag to prioritise:** drag a card up or down (hold first on phones) to set her own order, or into another column; blue line, Undo. Saved as `todos.sort_order` (migration 0006). Cards with no place yet (new, or moved by menu / "Move to Now" / the edit sheet) sit at the top in AI order (`colSort()`). A column she has ordered shows "Sort by AI" (with Undo) instead of its hint.
  - A "due soon but not in Now" card lists to-dos in Next/Later that are overdue or due by tomorrow: tap one or "Move all to Now" (with Undo).
  - Ticking one off shows "Done" with Undo. A brain icon marks to-dos captured in Thought Dump.
  - Phones show Now / Next / Later as tabs, one column at a time.
  - Projects show their Lucide icon (`projectIcon()` in `js/pages/a-lib.js`).
  - Code: `js/pages/todos.js`. Figma: 03 To-Dos, 03b To-Dos · Revisit.
- **Habits** (ref: GitHub-style heatmap app screenshots): habits are per year.
  - Layout: quick logging at the top (today's habits as tiles: tap a whole tile to tick it, water drops, the day ring), then tabs **This week** (current year) / **Monthly** / **Yearly** (`?tab=`).
  - **Monthly:** a habits × 12 months table showing how often each habit hit its goal (% of days, coloured on the data ramp), then the chosen month (`&m=`) as day dots; tap a day to open it (`monthRate()` / `monthView()`). Types: yes/no, count + target (water 5/8 cups), time target (sleep/wake). Overall year heatmap (darker = more habits done that day) + per-habit heatmap + weekly circles. Stats: current streak, success rate, best streak, total completed. Today checklist; water tracker with tappable drops.
  - Each habit has a Lucide **icon** (`habits.icon`, migration 0004_icons), picked from `HABIT_ICONS`. Without one, the icon is guessed from the name (`habitIconName()` in `js/pages/a-lib.js`); on a new habit the picker follows the name until you choose.
  - A "This week" grid (habits × last 7 days) sits under the year overview; tapping a cell opens that day to edit. The day popup stays open while you tick several habits.
  - Habit cards show the goals they support (from `goals.linked_habit_ids`).
  - Code: `js/pages/habits.js`, helpers in `js/pages/c-util.js`, `css/c.css`. Figma: 05 Habits, 05b Habits · Revisit.
- **Expenses** (mirror Notion): columns Date, Name, Location, Category, Amount, Card Used, Notes. Categories: Travel, Food, Entertainment, Shopping, Miscellaneous, Bills & Logistics. CA$. Views: This month (table + SUM at bottom), all-time totals per category (cards), monthly board with total per month at top, By card. Extras: AI quick-add ("28 paint night evana cafe rbc"; Enter or the same grey-to-black arrow send button as the capture box), CSV import, **Tax & adulting**: tuition T2202 credit, tax-deductible flag, receipts vault, TFSA/RRSP/FHSA room, subscriptions/recurring bills.
  - A receipt is a link or a file: "Add receipt" takes a photo (shrunk to 1600px) or a PDF (up to 10 MB), with Undo. The edit sheet shows "File attached · Open · Remove". Demo receipts are data URLs, opened as a blob (`openReceipt()`).
  - Category icons are Lucide (`CAT_ICON` / `catIcon()` in `js/pages/c-util.js`: plane, utensils, ticket, shopping-bag, package, receipt), also on Home's spending widget.
  - "Search all expenses" (name, place, card, notes, category, amount) shows matches from every month with a sum, in place of the month table.
  - Quick add, the inline add row, the add sheet, Delete and CSV import all show Undo (import Undo removes the whole batch).
  - Subscriptions due within a week get "Log charge": it adds the charge to Expenses and moves the next date on a month or year, with Undo.
  - On phones the ledger is a two-line list (date · name · amount / category · card); location and notes stay in the edit sheet.
  - Code: `js/pages/expenses.js`, parsing in `js/pages/c-expense-lib.js`, `css/c.css`. Figma: 08 Expenses, 08b Expenses · Revisit.
- **Goals**: yearly vision sentence; goals by area (Career, Health, Money, Growth, Relationships, Projects) with progress, quarterly milestones, linked habits. Year switcher keeps past years.
  - Each goal has a Lucide **icon** (`goals.icon`, migration 0004_icons), picked from `GOAL_ICONS`; goals without one use their area's icon (`AREA_ICON` / `goalIcon()` in `js/pages/a-lib.js`). The old `emoji` column is unused.
  - A pace chip compares progress with how much of the year has gone (Done / On track / A bit behind / Behind; current year only).
  - Linked habits show their habit icon (`habitIcon()`). Linked projects show their project icon.
  - Demo goals get icons, habit links and project links from `goalLinks()` in `js/seed/index.js`.
  - Code: `js/pages/goals.js`, `css/b.css`. Figma: 11 Goals, 11b Goals · Revisit.
- **Journal**: mood sticker ring, energy 1–5, weather, diary entry (tags removed from the UI; old `tags` data is kept), photos, auto "today" chips pulled from other tabs, year-in-pixels mood grid, past entries as a sticker calendar.
  - **Stickers:** her set of 60, cut from her screenshots into `assets/moods/<page>-<nn>.webp` (transparent, about 7 KB each). Six pages of 10: Happy, Good, In between, Tired, Sad, Stressed (`STICKER_PAGES` / `STICKERS` in `js/pages/b-mood.js`, each with a name). The art comes from another app's sticker pack: fine in this private app, keep it out of anything public.
  - Every entry still has one of the 5 mood levels (awful → amazing) for stats, Year in Pixels, Wrapped and Cycle. A sticker sets the level from its page (Happy → amazing, Good → good, In between → okay, Tired → meh, Sad and Stressed → awful, with a few overrides). Entries without a sticker show their level's default (`DEFAULT_STICKER`).
  - `moodSticker(mood, size, sticker)` returns an `<img>`; `entrySticker(entry, size)` for rows. Home's Mood widget, Cycle's Journal link and Wrapped (card and video, which uses the year's most-picked sticker for the top mood) show the entry's own sticker.
  - **Ring picker:** "Hi, how are you today?" on green washi tape with 10 stickers in a circle, arrows and page dots to change page. Picking one collapses it to the chosen sticker with its name and "Change".
  - **Weather:** a button next to Energy opens a 4×4 grid of Lucide weather icons (`WEATHER`). Stored in `journal_entries.weather`; the sticker in `journal_entries.sticker` (migration 0005).
  - **Past entries:** grid-paper card with the year above the month on washi tape, ← / → months. Calendar view: 5 columns of wobbly circles with the day number, the sticker on logged days, "Today". Tapping a day shows its card beside it (under it on phones): weekday and MM.DD, weather, sticker, energy on tape, the text, photos, Edit. List view shows the month as those cards. Search covers words and sticker names across all entries.
  - Autosaves about a second after you stop typing or change mood, energy, tags or photos; leaving the page mid-edit saves too. "Save entry" saves now and refreshes the page. Saves run one at a time, so the day never gets two entries.
  - Photos: Upload from the device (downscaled to 1200px and kept in Storage, see Photos and files) or paste an image link.
  - "Across Mel OS" chips (Lucide icons) link to to-dos done, habits, workouts, events, thoughts captured, spend, steps and sleep for that day.
  - **Voice journaling:** "Dictate" types into the entry (appended after a blank line). "Clean up" shows Raw vs Cleaned and lets her keep either (with Undo). Clean-up runs on the device by default (`cleanTranscript()` in `js/clean-text.js`: drops um/uh/like/you know, repeats, fixes capitals and full stops). "Use AI" (Supabase only, off by default, setting `journal_ai_clean`) sends that text to Google Gemini through the `journal-clean` Edge Function.
  - Year in Pixels is a small card in the side column under "Last 30 days". Past entries no longer show cycle phase or tags.
  - Delete has Undo, which also restores the People notes.
  - Code: `js/pages/journal.js`, moods, stickers and weather in `js/pages/b-mood.js`, `css/b.css`. Figma: 06 Journal, 06b Journal · Revisit, 06 Journal · v3.
- **Health**: avg sleep/steps/resting HR/bedtime cards, sleep stages chart, steps 30-day, HR line, AI insights linking habits/mood/health.
  - A 7 / 30 / 90-day range switch (`#/health?range=N`, 30 by default) drives the stat cards, their "vs previous period" comparisons and the steps and heart-rate charts. Sleep stages show the last 7 nights on the 7-day view, otherwise 14.
  - The sleep chart has a dashed 7h target line; x-axis labels are thinned to about 5.
  - Stat and insight icons are Lucide (bed, footprints, heart-pulse, moon, zap, dumbbell, phone-off, calendar, sparkles). Tapping a Recent days row opens that day to edit.
  - The Apple Health sync card notes that Apple Watch workouts sent the same way land in Workouts.
  - Code: `js/pages/health.js`, `css/c.css`. Figma: 07 Health, 07b Health · Revisit.
- **Calendar**: follows Apple Calendar's UI/UX exactly (macOS on desktop, iOS on phone).
  - Views: Day / Week / Month / Year.
  - Calendar-list sidebar with a mini month.
  - Double-click or drag to create; drag to move; drag the bottom edge to resize.
  - Click selects; double-click opens the Apple-style popover (Event | Reminder toggle, calendar colour picker, location, date/time, alert/repeat/travel time, invitees, notes). It autosaves as you type.
  - Right-click menu; Delete key with ⌘Z undo.
  - Reminders (to-dos with a due date) appear in the all-day row.
  - Unscheduled to-dos drag onto the grid to time-block.
  - On phones: week strip, bottom sheets, and a compact month view with a day list.
  - Unscheduled to-dos in the sidebar are sorted by AI priority (most urgent first).
  - Year view shades only each month's own days (busier = darker).
  - On phones the calendar list is an overlay; tapping outside closes it.
  - Toolbar, nav and sidebar buttons use Lucide icons (panel-left, plus, chevrons).
  - Code: `js/pages/calendar.js`, `js/pages/b-cal-pop.js`, `css/calendar.css`.
  - Figma: 04 Calendar, 04b Calendar · Revisit.
- **Projects**: board of Active / Ideas / Done with a filter, plus a detail page (about, steps that drive progress, linked to-dos, next step → to-do, linked goal).
  - Each project has a Lucide **icon** (`projects.icon`, migration 0004_icons), picked from a 24-icon grid (`iconPicker()` / `PROJECT_ICONS` in `js/pages/a-lib.js`). The old `emoji` column is unused.
  - Ideas filed from Thought Dump get the lightbulb icon and a "From Thought Dump" tag; "Start project" moves an idea to Active (with Undo).
  - Active projects untouched for 10+ days show a "Quiet N days" tag.
  - When every step is ticked, the detail page offers "Mark done".
  - Code: `js/pages/projects.js`, `css/b.css`. Figma: 13 Projects, 13b Projects · Revisit.
- **People** (under CAPTURE): context library — birthday, how we met, photo, notes timeline (auto from Thought Dump/Journal mentions), gift ideas, reminders, "last caught up".
  - Mentions: a capture or journal entry that names a known person (full or first name as a capitalised word, `mentions()` in `js/ai.js`) adds a note to their timeline. Deleting the thought removes that note.
  - "Time to catch up?" follows each circle's rhythm: Close 14 days, Family 21, Friends 30, Work 60 (`CATCH_UP` / `dueCatchUp()` in `js/pages/a-lib.js`). Home's People widget uses the same rule.
  - A "Coming up" card lists reminders that are overdue or due within a week, plus birthdays in the next 2 weeks.
  - "Caught up today" has Undo. A gift idea can be sent to Wishlist as a gift for that person (status gift, with Undo).
  - Icons are Lucide (cake, coffee, bell, pen-line / brain / notebook-pen for note sources).
  - No tags (removed). **Photos:** upload one per person (square-cropped, `people.avatar_url`), pick from contacts where the browser supports the Contact Picker API, or tap the avatar on a person's page to change it (with Undo). With Supabase, Account → "Use contact photos" runs the `contact-photos` Edge Function: it reads iCloud Contacts over CardDAV with the same app-specific password as the calendar and saves photos to Storage for people matched by name (skips people who already have one).
  - Code: `js/pages/people.js`, `css/a.css`. Figma: 10 People, 10b People · Revisit.
- **Library** = things Melanie wants to keep, whatever the source (social saves, Thought Dump, manual add). Sections:
  - **Wishlist**: everything she wants to buy, very visual.
    - Compact uniform grid (5–6 cards a row on desktop, 2 on phones); every card has a square photo area whatever the photo's shape.
    - In the edit sheet, drag the photo to reposition it and use the slider (or scroll) to zoom; saved as `wishlist_items.image_pos` `{x, y, zoom}` and applied with `object-position` + `scale` (`imgStyle()`).
    - One filter bar: status tabs, then Category, Type, Brand and Sort dropdowns, then search. The product link field auto-fills name, shop, price and photo. Image on every item: AI pulls it from a pasted link, or she uploads a photo. Category chips (Beauty, Skincare, Clothes, Home, Tech, Gifts) → sub-category → brand filters; status (want / bought / gift idea), source (Instagram, TikTok, Thought Dump, added by me), price, priority, where to buy.
    - Category icons are Lucide (`WISH_ICON` / `wishIcon()` in `js/pages/wishlist.js`: sparkles, droplet, shirt, house, laptop, gift, package), on the chips and on cards with no photo. Source chips carry camera / play / brain icons.
    - Captures filed to Wishlist get a category guessed from their words (`wishCategory()` in `js/ai.js`, the same rules in the `capture` Edge Function); no match means Other.
    - Cards: "Bought" / "Move back" and an open-link button (always shown on touch screens), "For Aisha" links to that person. Cards open with Enter.
    - Search covers name, brand, store, notes, category, sub-category and who it's for; an empty result offers "Clear filters".
    - Add, Delete and Bought / Move back show Undo (no confirm dialogs).
    - Phones show two columns.
    - Code: `js/pages/wishlist.js`, `css/d.css`. Figma: 09 Wishlist, 09b Wishlist · Revisit.
  - **Travel** (a full section, Beli-style ranking for *any* place, not just restaurants):
    - Tabs: **Map · Calendar · Trips · Want to go**. References: Beli's dining map + monthly photo calendar, extended to every kind of place.
    - **Categories** (filter layer everywhere): Restaurants, Cafés, Bars, Sightseeing, Stays (hotels/Airbnbs/etc.), Activities, Shopping.
    - **Map** (default): world map with one dot per place; filled = been (ranked), hollow = want to go. Filters Been / Want to go + category. Below: segmented **Countries / Cities / Categories** list, sortable (count, score), each row = name, number of places, average score circle, chevron. Drill down World → country (Canada, USA, Japan, Korea, China, Hong Kong…) → state/city → places. Share the map.
    - **Calendar**: month grid; a day you ranked places shows a photo from that day plus a count badge. Month stats (spots ranked, categories, cities). Tapping a day opens a popup (desktop) / bottom sheet (mobile) with that day's itinerary: places in time order with category and score, "Open full trip", "Share day".
    - **City view**: city map with numbered pins, ranked list filtered by category, top place per category, want-to-go list, tips for the city.
    - **Place page**: photos, "How was it?" (loved it / fine / not for me) then quick "which did you prefer?" comparisons that place it in her rankings → 0–10 score, rank in city/category and overall; would go back; private notes; tips & tricks; details (price, who with, tags, source, which trip); visit history.
    - **Trips / itineraries**: past trips day by day with each stop's score and notes; trip stats (avg score, top place, spend from Expenses Travel category); lessons learned. **Share itinerary** = read-only link with toggles (scores, tips, photos, private notes off by default), revocable. Needs a public read-only page that exposes only the toggled fields of that one trip (e.g. per-trip share token served by an Edge Function).
    - **Want to go** list fed by social saves + Thought Dump.
    - **Filters:** Category and Location dropdowns (Location = a country or "London, UK"; on Map it zooms to that place and, for a city, lists its places). Country and city pages show only Category. State `S.cat` / `S.loc` in `d-travel-common.js` (`inFilters()`).
    - **Add from a link:** the add sheet starts with a link field. A Google Maps link fills the name and pin, and the city from the nearest known city (`nearestCity()` in `d-world.js`); category is guessed from words; Instagram/TikTok set the source, keep the caption in notes and use the post's photo.
    - **Real photos ($0, free sources):** places without a photo get one from Wikipedia / Wikimedia Commons (`js/pages/d-photos.js`), looked up in the background 3 at a time, up to 30 per visit. A page only counts when its title matches the place's name (and is within 40 km), so small cafés fall back to a photo of their city (setting `travel_city_photos`) rather than a wrong match. Tried places are remembered (`travel_photo_tried`); setting `travel_wiki_photos` = false turns it off. Only the place name and city are sent to Wikipedia. Credits (photographer, licence, Commons link) are stored in `places.photo_credit` and shown under the photo. Wikipedia photos are left out of share links and of Wrapped "moments".
    - Upload a photo on a place page, or paste an image anywhere on it (with Undo). Trip covers fall back to the first city's photo, then the best place photo.
    - **Icons:** category icons are Lucide (`PLACE_ICON` / `catIcon()` in `js/pages/d-rank.js`: utensils, coffee, wine, landmark, bed, ticket, shopping-bag), also on the public share page. Source tags carry camera / play / brain icons. Map zoom buttons and chevrons are Lucide.
    - **Undo, no confirm dialogs:** deleting a place (restores its visits and the category's scores), a trip, a visit, a stop or a photo; adding a visit or stop; "New link (revoke old)" (Undo brings the old link back); linking and unlinking expenses.
    - **Trip spend:** a Spend card lists the Travel expenses that count: those linked by `expenses.trip_id`, plus unlinked ones dated inside the trip. "Link" adds one from outside the dates (closest first, skipping any that fall inside another trip), e.g. a flight booked months ahead; linked rows can be unlinked. The Spend tile jumps to the card, and trip cards show the total.
    - Code: `js/pages/travel.js`, `d-travel-views.js`, `d-travel-common.js`, `d-rank.js`, `d-world.js`, `d-share-view.js`, `css/d.css`. Figma: 14a–14e, 14db Travel · Trip itinerary · Revisit.
  - **Recipes**: saved recipes (as is).
    - Each card has a clickable source link; the detail page embeds YouTube videos (youtube-nocookie) and has "Open on …".
    - Type and Sort are dropdowns. "Add recipe" starts with a link field that fills title, source, time, photo, ingredients and steps (`parseRecipeText()`); ingredients from video captions need Supabase. P2: "what can I make with what's in my fridge/pantry".
    - Cards: a Lucide food icon when there's no photo (`recipeIcon()` from tags/title), a source chip for TikTok / Instagram / YouTube / Thought Dump, and the time.
    - Sort: A–Z, Most made, Quickest, Newest. Cards open with Enter too.
    - "What can I make?" ranks recipes by the share of ingredients you have. The pantry list is remembered (`settings` key `recipe_pantry`). Each match has a button to add what's missing to To-Dos as one "Buy for …" to-do (with Undo).
    - Recipe detail marks the ingredients you have ("You have 4 of 7") and offers "Add N missing to To-Dos". "Made it" and Delete have Undo (no confirm dialogs). No emoji.
    - Code: `js/pages/recipes.js`, `css/d.css`. Figma: 15 Recipes, 15b Recipes · Revisit.
  - **Learning**: notes + courses + saves she's learning from;
    - One bar at the top: Courses / Notes / Saves tabs, a Topic dropdown and search. Cards sit in even rows. The add sheet starts with a link field that fills the title and notes (and makes it a save). keep as is for the prototype, expand into her main note-taking space in V2.
    - Tabs Courses / Notes / Saves with tag chips. Search covers all three tabs: the tab counts show matches, and an empty tab offers the tabs that do match.
    - Lucide icons guessed from tags and title (`learnIcon()` in `js/pages/learning.js`: languages, amphora, pen-tool, code, piggy-bank…); done courses show circle-check.
    - Saves show a source chip (Instagram, TikTok, YouTube or the site's name). Items filed from Thought Dump get a brain "Thought Dump" tag (found through `thoughts.routed_id`); a learning capture with a link is filed as a save, otherwise as a note.
    - "+ 1 lesson", Add and Delete show Undo (no confirm dialogs). Lessons, status and next step only show in the edit sheet for courses. Cards open with Enter.
    - Code: `js/pages/learning.js`, `css/d.css`. Figma: 16 Learning, 16b Learning · Revisit.
- **Cycle** (Flo-like; built):
  - Log period start/end with optional flow, symptoms and mood.
  - Phase ring (menstrual → follicular → ovulation → luteal), next-period prediction and days until each phase.
  - General wellness phase tips, not medical advice.
  - Links to Workouts (intensity), a Home widget, and mood in Journal. Hidden from Home by default.
  - Calendar of actual / predicted periods, fertile window and ovulation; history with averages; privacy toggles (`cycle_prefs` setting).
  - Predictions average the last 6 cycles (15–60 days); ovulation ≈ 14 days before the next period.
  - Data: tables `cycle_periods`, `cycle_days` (migration 0002). Never sent to the AI, not in search.
  - **Patterns** card: symptoms that came back in at least half of the last 6 cycles, per phase (with "N/6"), plus the usual mood per phase. A heads-up says when the pre-period symptoms usually start ("Bloating and cravings usually start about 3 days before your period… expect them from around Dec 30"). Worked out on the device only (`patterns()` in `e-cycle-lib.js`).
  - The day log links to that day's Journal entry (mood and first line) or offers "Write in Journal for …".
  - Logging, starting, ending, editing and deleting a period all show an Undo toast (no confirm dialogs).
  - Code: `js/pages/cycle.js`, maths in `js/pages/e-cycle-lib.js`, `css/e.css`, demo seed `js/seed/e.js`. Figma: 25 Cycle, 25b Cycle · Revisit.
- **Workouts** (built):
  - **Saved routines** (above the saved social workouts): each routine is a list of intervals (minutes, level, optional note) with a repeat count, drawn as a bar strip. "Log" prefills a workout from it; "Done N×" counts uses. Table `routines` (migration 0005), code `js/pages/f-routines.js`. Seeded: Stairmaster A (2 min L5 → 2 L7 → 1 L9, ×4), Stairmaster B (3 L5 → 3 L7 → 3 L9 → 1 L11, ×2), Elliptical (2 min each at 14 → 16 → 18 → 20 → 22 and back down, 1 min with arms / 1 min without).
  - **Activity picker** when logging (walk, Stairmaster, treadmill, elliptical, bike, rower, weights, run, yoga, Pilates, hike: `ACTIVITIES` in `f-workout-lib.js`); it sets kind and title and shows as the icon in history and the week strip (`workouts.activity`). New logs default to the last activity used.
  - Log gym / home / run / class / other with title, date, start time, minutes, effort 1–5, distance (runs), notes and an optional link to a saved workout.
  - Apple Watch workouts arrive through the Health shortcut (`workouts` list on a day sent to `health-ingest`). They're saved once per `external_id`, so re-sending never duplicates them or undoes edits.
  - Logging a workout (by hand or from the Watch) checks off this year's yes/no habit named like "Workout" / "Exercise" / "Gym".
  - Page: last-7-days strip with week streak, month / year / average-a-week stats; Today card with the cycle intensity suggestion; year heatmap like Habits (darker = longer), with counts per kind; Recent list; Saved-workouts library (favourites, source filters, notes, "Done N×", Log it).
  - Thought type `workout` routes saves to `saved_workouts`; the brain map has a Workouts hub.
  - Runs show their pace ("6:05 /km"). Under the year heatmap: km run this year, longest run and best pace on runs of 3 km+ (`runStats()` / `pace()` in `f-workout-lib.js`); tapping one opens that workout.
  - Recent has kind filter chips (All / Gym / Home / Run / Class / Other) and "Show more".
  - Logging shows Undo, which also unticks the Workout habit if logging ticked it (`checkHabit()` returns `{ name, undo }`). Deleting a workout or a saved workout shows Undo (no confirm dialogs); a restored saved workout keeps its "Done N×" history.
  - Data: tables `workouts`, `saved_workouts` (migration 0003). Code: `js/pages/workouts.js`, helpers in `js/pages/f-workout-lib.js`, `css/f.css`, demo seed `js/seed/f.js`. Figma: 26 Workouts, 26b Workouts · Revisit.
  - Later: follow-along mode, then pick → follow → auto-log → habit checked off.
- **Yearly Wrapped**: a story-card page plus a generated highlights video (original Mel OS styling, not a copy of any brand's look).
  - A year switcher, then a full-width "Play your Wrapped" row (year, era, play button, Save as video), then a compact grid of 10 small stat cards (5 a row) so the whole year fits on one screen: habits, most consistent habit, journal, money, people, places, steps, workouts, thoughts, to-dos. Cycle data is never included.
  - **People:** who came up most this year (person notes from Thought Dump, Journal and manual notes, plus catch-ups); the card lists the top 3, and the video has a "Your people" scene after Mood.
  - Story icons are Lucide (flame, trophy, wallet, map-pin, footprints, dumbbell, brain, square-check); the journal card shows the year's most common mood sticker (`moodSticker()`).
  - The Workouts card shows hours moving, km run and the longest run (`runStats()`).
  - **Video:** "Play your Wrapped" opens a full-screen 9:16 player (canvas 1080×1920) with 13 animated scenes, about 95 seconds: intro, moments, habits, most consistent habit, mood, where you went (map with flight arcs), top spots, money, steps, workouts, thoughts + to-dos, your era, summary card.
    - Moments uses real photos (Journal photos, place photos, trip covers); with none, it shows place cards instead.
    - The "era" (Explorer, Mover, Steady One, Reflector, Dreamer, Fresh Start) comes from the year's strongest area (`eraOf()`).
    - Music is generated in the browser with Web Audio (no audio files). Mute, pause, tap left/right to skip, hold to pause, Space / arrows / Esc on desktop.
    - "Save as video" plays it through once while recording (MediaRecorder, MP4 where the browser supports it, else WebM) and downloads `melos-wrapped-<year>.mp4`, about 55 MB. Hiding the tab pauses playback, music and recording together.
    - Cycle data is never read. Everything is drawn on the device; nothing is uploaded.
  - Code: `js/pages/wrapped.js`, data in `js/pages/c-wrap-data.js` (`wrapData()`), player in `js/pages/c-wrap-player.js` (`openWrapped()`), `css/c.css`. Figma: 17 Yearly Wrapped, 17b Yearly Wrapped · Revisit, 17c Yearly Wrapped · Video (storyboard).
- **Account**: name, sign-in, where the data lives (demo vs Supabase, with setup steps), integration setup (share sheet, Apple Health, Apple Calendar, AI sorting), export / import JSON, install guide and privacy.
  - The integrations card is "Apple Calendar + Contacts": Sync calendar now, and Use contact photos.
  - **Shared links** lists every trip with a live share link, which fields it shows, Copy and "Turn off" (with Undo). It's the one place to see everything public.
  - Import adds only records that aren't already there and shows Undo, which removes exactly those records. "Reset demo data" keeps its confirm dialog because it can't be undone.
  - Code: `js/pages/account.js`, `css/app.css`. Figma: 18 Account, 18b Account · Revisit.

## Design
- Lo-fi wireframes: https://www.figma.com/design/Uk2ZKIBGyGshPiNpFIejak
  - Dec 2026 update frames on the High Fidelity page, "· v2": 01 Home, 02 Thought Dump, 05 Habits, 06 Journal, 10 People, 26 Workouts, 15 Recipes, 16 Learning, 14a Travel, 09 Wishlist, 17 Yearly Wrapped (from x 38500), then 06 Journal · v3 (stickers, ring, calendar).
  - Desktop 01–13, 15–18; Travel 14a Map · 14b Country › City · 14c Place · 14d Trip itinerary · 14e Calendar; 09 Wishlist.
  - Mobile 12a/12b, 19–24 (20 = Travel map), 20b Travel calendar.
- **High Fidelity** page (same Figma file): restyle of every lo-fi frame (same names and positions) plus "00 Style guide" and "12c Mobile · Voice capture". Design system: ivory + holographic (Bubbla-style references: warm cream surfaces, sunlit glow, pearl/holo accents, clean sans type).
  - Type: Inter throughout. Page titles Inter Medium 30 at −2.5% tracking; card titles Medium 15; body Regular 13 in grey.
  - Background: ivory (#F2F1EF → #F7F5F1 → #F6F4EF), heavily blurred colour wash (layer blur 220 desktop / 140 mobile) of haze blue #D8E2F3, sunlight #FCE8CC, lilac #E2DEF6, apricot #F8E3D2, plus a "bg/grain" layer: 50% grey fill in Soft Light blend with a duotone Noise effect (size 0.5, density 0.7) for fine film grain. Blobs and grain sit behind the content. No decorative orbs in the background.
  - Cards: white 72%, 1px white stroke, background blur 24, 1px white inner top highlight, warm two-layer shadow (#7A6E5C 5% y2 blur6 + 9% y14 blur36), radius 20.
  - Palette: Ink #1C1C22, Ink 2 #4A4A52, Muted #8E8D93, Periwinkle (data/lines) #8E9BDB, Rose #EFC0D2, Apricot #F3D2AE, Sage #B5DDCF, Sky #A8CBEE. Data ramp #EEEDF0 → #7482CC.
  - Buttons: primary CTA = black pill #16161A with white text; active chip = solid white raised (inner highlight + warm shadow); inactive = ivory #ECE9E3.
  - Holographic gradients (lavender → sky → peach → pale gold) for photo placeholders, done chips and icon tiles.
  - Orbs: "Orb / Voice" = the speaking/listening orb (frosted milky sphere, soft periwinkle/lilac/pink swirls, thick white rim, halo), used for voice capture in the Figma frames (12a, 12c). The app no longer uses it: voice is a plain Dictate mic (Dec 2026). Resize instances with rescale so blurs scale. "Orb / Pearl, Rose, Sky" = iridescent pearls for the mobile + button and moods only (not background decoration).
  - Components: "Sidebar / Glass". Mobile tab bar uses SVG line icons (unicode glyphs don't render reliably).
- Next: Apple Calendar colour screenshot → swap into hi-fi.

## Suggested build order
1. Supabase project, auth, RLS, PWA shell + sidebar on GitHub Pages
2. Thought Dump (capture → AI sorting)
3. Habits + heatmaps
4. Expenses + Notion CSV import
5. Home (pulls from others)
6. Health Shortcut, Calendar CalDAV sync, share-sheet → Library, then Goals, Journal, People, Travel, Wishlist, Wrapped

## Build status (Dec 2026)
- **Built end to end:** all 18 pages, the public `share.html`, the Supabase migrations (0001 base, 0002 cycle, 0003 workouts, 0004 icons, 0005 routines + photo framing + photo credits + journal sticker and weather, 0006 to-do drag order) and 8 Edge Functions (including `contact-photos` and `journal-clean`), the GitHub Actions workflows (Pages deploy, keep-alive, CalDAV sync) and README.md with setup steps.
- **Not yet deployed or connected:** the user creates the Supabase project and GitHub repo with her own accounts. With `config.js` empty, the app runs in demo mode with seeded sample data stored in localStorage.
- **Git:** private repo `melanieng-pm/MelOS` (branch `main`). `melanieng-pm` is Melanie's BetterUp GitHub account (a member of the `betterup` org); this Mac also has a second account, `melanieng1`, so push with the active gh account (`git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push`). GitHub Pages isn't turned on yet, so the Pages workflow fails on each push and nothing is published. The Supabase project isn't set up yet.
- **Code map:**
  - No build step: vanilla ES modules.
  - `js/store.js` is the data layer (local or Supabase adapter).
  - **Photos and files:** `upload(file, folder)` in `js/store.js` keeps a photo or receipt in the private `receipts` bucket at `<user id>/<folder>/<year>/<id>.<ext>` and returns the path `receipts/…`, which is stored in the record; demo mode returns a data URL. `fileUrl(ref)` turns a path into a signed link (1 hour, cached 50 min, asked for in batches). `js/media.js` (`watchMedia()`, started in `boot()` with Supabase) swaps those paths for signed links on every `<img>`, `<a>` and background image, so pages render records as they are. Pickers use `pickPhoto(folder, max, opts)` / `filePhoto(file, folder, max, opts)` from `js/pages/d-img.js`. **Cleanup:** when an update or delete drops a stored file (photo replaced or removed, receipt changed, record deleted), `db.update` / `db.remove` put it on a to-delete list on the device (`melos:file-trash`, 15 min); fresh uploads go on it too (12 h, so files from cancelled forms go). `sweepFiles()` runs 20 s after sign-in and every 10 minutes: it deletes due files that no record points at (`FILE_COLS` lists the columns), so Undo keeps the file; a failed lookup keeps it queued. `contact-photos` with overwrite deletes the photo it replaces.
  - `js/ui.js` holds the html templates and components.
  - `js/ai.js` does classification and routing.
  - Pages live in `js/pages/<slug>.js`, with helpers prefixed a-/b-/c-/d-/e-/f- by area. Area CSS is in `css/a–f.css`.
  - Demo seeds are in `js/seed/a–f.js`. Seeds added later run once on existing demo data through `LATER_SEEDS` in `js/seed/index.js`.
- **Swap points:**
  - Mood stickers: files in `assets/moods/`, listed in `STICKER_PAGES` in `js/pages/b-mood.js`.
  - Calendar colours: `calColor()` in `js/pages/b-cal.js` accepts hex values.
- **Local preview:** macOS blocks the preview server from reading Desktop, so it serves a mirror. Run `rsync -a --exclude .claude ./ /private/tmp/claude-501/s/481341544576/scratchpad/site/`, then open localhost:5173. The service worker can serve the old copy on the first reload after a change; reload again.
- **Known gaps:**
  - The Edge Functions have never been run (no Deno here); expect small fixes on first deploy.
  - Storage uploads and signed links are only tested in demo mode; check them on the first connected run.
  - Demo seed links only the flights to their trips (`travelLinks()` in `js/seed/index.js`); other trip expenses count by date.
