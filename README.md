# Relationships

Give your Kin a life of her own between chats. Come back after a day or two and find that she met someone at work, fell out with her sister, or got closer to an old friend, shaped by her personality and how things really are with you. You choose how much life she gets, from nothing at all to the full drama, and you approve each turn if you like. A timeline, her people and how they feel about you keep it all consistent.

## Basic usage

1. Open the app, pick your Kin, and go to **Settings**. New Kins start **Off**. Choose **Life only**, **Social** or **Full**.
2. Leave **Ask me first** on (the default) or switch to **Surprise me**.
3. Add her family and friends under **People**, and set where things stand under **Now**.
4. A few times a day, when you haven't chatted for a while, the app asks her what has happened in her life. Approve or decline what comes back on **Now**, read it on **Timeline**, and take back anything with **Take back**.

## Features

- **Same header in every app.** Working Kin (listed A to Z, opens on the Kin you came from), My alias, a coloured status pill (green fine, purple working, amber waiting for you, red needs attention), and a **How to use** tab with the basics and tips for getting the most out of the app together with the others.
- **Aliases tab: which Kin knows you as whom.** A grid with one row per alias and one column per Kin. Tick the Kins that know an alias (All and None tick a whole row). A Kin is only told about, and only matches names to, the aliases ticked for her, so if several Bens exist and only one is ticked for Abella, "Ben" means that one. Every alias starts ticked for every Kin (and so does a Kin you add later) until you untick, so nothing changes by itself. The ticks sync with your aliases by Kin id, scrambled with your sync key like everything else.
- **A log of everything the app does** (bottom of Settings; tap the status pill at the top to jump there). Runs, questions and tells to your Kins (sizes only, never what was said), saves, problems and what it says to the sync server, newest at the bottom. A line about one Kin starts with her name: type a name in the filter box (top right of the log) to see only her lines. Anything touching something hidden or secret starts with a lock, is logged in full so you can find faults, and shows its names and text as dots while **Cover hidden info** is ticked (it ticks itself again each time the app opens; the filter and Copy use what is on screen, so a covered name can't be searched for). Options under the log: Problems only, how many lines to keep (500 by default), Copy, Clear log. Moving a Kin to her backup and putting her back are logged too.
- **Levels per Kin**: Off, Life only (job, family, health), Social (friends, new people), Full (dating, breakups, infidelity). A Pause button is always on the Now tab.
- **Her personality decides**: the app asks her, in character, and most days nothing happens. The rules (levels, one step at a time, pacing, infidelity only inside an existing relationship) are enforced in code, whatever she answers.
- **Storylines move in stages** over days, such as spark, talking, flirting, dating.
- **Ask me first or Surprise me**, and **Take back** with a note telling her it didn't happen.
- **Timeline** with moods, and **secrets** she keeps to herself.
- **People** with how they feel about you, notes and a description kept for later.
- **Where things stand with you** (friends up to married), which she can refresh herself.
- **Bring people in from your other apps**: Copy everything in The Other Life of a Kin (or Random Events, Secrets, Secrets), then Paste on the People tab, or on your own account pull from the shared folder. Your own names (aliases) come with it and are never added as people in her life. She is told who you are.
- **Affairs that end, come out or stay secret.** When a storyline ends it is kept, with how long it lasted ("ended after 3 months, never found out"), under **Behind her** on the Now tab. She is told about it, so she can think back on it with guilt, or with some relief once it has come out. Past secrets go to Secrets, Secrets too. A hidden storyline reaches the shared feed (and Intimacy Tracker) only when it comes out or you have looked at it in Secrets, Secrets.
- **Affairs seen in Intimacy Tracker's log** (only if you ticked its box over there) arrive as a hidden storyline with who and the months it started and ended, without doubling one she already has.
- **Kept private.** People she keeps private (named in Intimacy Tracker) appear covered, with Look and Snoop. Needs **Also sync private story details** here and the matching box in Intimacy Tracker. Names only; a Look or Snoop here counts in the other apps too.
- **Clues for Random Events.** A short phrase per hidden storyline is shared so Random Events (if you turn on its **Clues from her secrets**) can suggest a small clue, like a hotel keycard. Over the sync server it needs **Also sync private story details**.
- **Hidden affairs and other secrets** go to Secrets, Secrets through a separate private folder (never the feed Intimacy Tracker reads). They stay sealed when you chose Surprise me, and confessing or taking one back in either app is followed by the other.
- **Sharing with your other apps** is set once for all Kins (Settings), and each Kin follows it unless you override it for that Kin (shared folder, sync server or off): partners, storylines and people go to your account's shared folder (your own account only), or through the optional **sync server** on any account. Hidden storylines (secrets), and the people she keeps private if Intimacy Tracker's box is also ticked, go only to the shared folder, and over the sync server only if you tick **Also sync private story details** (off by default; the risk is that they pass through the maker's server, scrambled with your key, readable by anyone who has your key). Sync runs by itself in the background once a key is set, and the server sees which app, Kin id and version is talking. Make a sync key on the Settings tab, then paste the same key into your other apps. What is sent is scrambled with your key first, kept 7 days, and the server only counts, anonymously, how many people and Kins use the apps, how often, which app version, and whether a sync failed. People also carry one label for who they are to her (Parent, Colleague...) from Intimacy Tracker; the one-word feeling (Friend, Wary...) travels only with **Also sync private story details** ticked, never her sentences.
- **Your people and characters move between apps** through the same sync key: Secrets, Random Events, Other Life and Intimacy Tracker. Settings has a box for all Kins and one per Kin (on or off). People are added, never overwritten or deleted by sync. Hidden storylines never go with them.

## Privacy and cost

It reads when you last chatted, never what was said. When a level is on it asks your Kin one short question a few times a day, and tells her a short private note. It makes no model calls of its own.

## For developers

- `kin.json` manifest, `main.js` run entry, `screen/` the panel, `screen/lib/engine.js` the logic shared by both, `src/feed.js` the one place that shares data with other apps (folder and the sync server), `src/sync.js` the encrypted client for the sync server.
- The screen owns `kins/<id>/config.json`; `main.js` owns `kins/<id>/state.json`. Neither writes the other's file.
- `npm test` (Node 22). Preview the screen by serving `screen/` and opening `index.html`.
- [dev/docs/HANDOFF.md](dev/docs/HANDOFF.md) has the design and what comes next.

## Sending to Kindroid

Never `kin send .` (it uploads dev/ and test/). Use `node dev/publish.mjs` (runtime files only); `--dry-run` lists them.
