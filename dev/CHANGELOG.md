# Changelog

## 0.10.1

- Log: "Cover hidden info" (and the filter and Problems only) now stay as you set them while the app redraws Settings. Before, any redraw ticked the cover box again. It still ticks itself when the app is opened.

## 0.10.0

- A log of everything the app does, in Settings: runs, asks and tells (sizes only), saves, problems and server calls, with a filter box (a Kin's name shows only her lines), Problems only, Copy, Clear log and a Keep N lines box (500 by default). Lines that touch something hidden start with a lock, carry full detail, and are covered by default (Cover hidden info). Kins moved to or back from the backup are logged. Replaces the old 50-line server log.

## 0.9.2

- Everything this app keeps about a cleared Kin (log, storylines, secrets, events, settings, her saved people) now moves out of the main files into a backup (archive/<id>.json), written and read back before anything is removed, so a run that stops half-way loses nothing. A Kin is cleared only after all four other apps have shared their Kin lists and she has been missing everywhere for a full day. When the same Kin id is attached again, the Sync settings offer "Put her back" or "Leave her out". Leaving her out keeps the backup untouched; nothing is ever deleted.

## 0.9.1

- Kins deleted from your account are cleared out of sync. Each app now shares which Kins it is attached to; a Kin that none of your apps lists, for a full day, counts as deleted. Her people leave the sync (kept in sync/forgotten.json, and brought back if she returns) and you are told once. A Kin only unticked in one app is never touched, and nothing is cleared if a Kin list failed to load or an app has not updated yet.

## 0.9.0

- The people your Kin keeps private (named in Intimacy Tracker) can now show here as "Kept private", with Look and Snoop buttons. A Look or Snoop counts in all three apps: she is told once and the person is uncovered everywhere. Needs both **Also sync private story details** here and the matching box in Intimacy Tracker; both are off by default.
- Someone who is also in a hidden storyline reads as that one secret, not two.
- The wording of **Also sync private story details** now says her private people are included.



## 0.8.2

- In Surprise me mode, hidden storylines (open, ended or in the Timeline) now show as "Something she's keeping" in this app until you have looked at them in Secrets, Secrets. Ask me first still shows them, since you approved them.
- Writes one short phrase per hidden storyline (for example "an affair with Dev (going on for 3 months)") to the shared folder for Random Events' optional clue suggestions. Over the sync server it is sent only with "Also sync private story details" ticked.

## 0.8.1

- Takes in the short affair summary Intimacy Tracker can send (only if its own box is ticked): who, the month it started, and the month it ended or that it is ongoing. It becomes a hidden storyline, never doubles one that already has that person, closes when the log says it is over, and does not come back once you take it back. Over the sync server it is read only with "Also sync private story details" ticked here too.

## 0.8.0

- A storyline that ends is kept with its start and end, and shows how long it lasted. A secret that ended without being found out stays secret, shows under "Behind her" on the Now tab, and goes to Secrets, Secrets as a past secret.
- She is told about past affairs (guilt if never told, relief if it came out), and the question asks for a feeling when a storyline ends or comes out. New mood: relieved.
- The shared feed carries start, end, found-out time and outcome for each storyline. A hidden storyline appears there once it is found out, confessed or looked at in Secrets, Secrets. Nothing else about secrets changes.

## 0.7.3

- Each person's card shows a line "To <Kin> (from Intimacy Tracker): Parent · Wary" (read only; it does not change the relation or feeling you set here).
- A label (relation, and feeling when shared) arriving on a person you already have is taken; nothing else about them changes.

## 0.7.2

- People can carry two short labels, sent as plain text by Intimacy Tracker: who they are to the Kin (relation) and, only when its private-details box is ticked, how she feels. This app keeps them with the person when syncing and pasting so they are not lost; it does not show them yet.

## 0.7.0

- Every app now looks and behaves the same at the top: the status pill is capped at 40 characters (longer text is cut with … and kept in the log), never pushes the Kin and alias pickers onto a second row on a wide screen, and on a narrow screen the pickers sit under the title and pill. Tapping the pill opens the server log at the bottom of Settings.
- New Server log card at the bottom of Settings: the last 10 lines of what this app said to the sync server (scroll for up to 50; older lines drop off).
- Tab underline is flat in every app; the page is wider on computers (same width in every app); a hidden tab can no longer show under another one.
- Settings save as you change them (no Save settings button). Sync and Copy/Paste live in Settings.

## 0.6.0

- Aliases tab: tick which Kins know which alias. A Kin is only told about the aliases ticked for her. The alias list moved off People.

## 0.1.0
First version: levels, ask-first, storylines, timeline, people, bond, folder feed.

## 0.2.0
Secrets hand-off: private `shared/relationships-private/<kin>.json` (sealed under Surprise me), replies read from `<kin>.reply.json` (revealed, confessed, taken_back).

## 0.3.0
Import people and aliases (Paste, shared-folder pull, Copy everything). Aliases live in aliases.json; she is told they are the user.

## 0.5.1
New opt-in box "Also sync private story details" (off by default). Hidden storylines and their replies go over the sync server only if ticked; unticking overwrites them on the server. Clearer sync wording (nightly sync, what the server sees).
