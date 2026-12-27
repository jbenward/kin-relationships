# Relationships: handoff

## Goal (Ben, 2026-12-27)
Kins live between chats (lose a job, meet someone, cheat, break up), driven by personality, with an Off switch and partial levels. A relationships app that grows to timelines, moods, how family and friends feel about the user, marriage and in-laws, and consistency with the Kin on every change. Later: spin an NPC (Abella's sister Jodie) off into a Kin of her own, from a description, put in a group chat.

## Decisions
- Separate app (not inside Random Events). Intimacy Tracker stays separate and will read the feed.
- New Kins start Off. Default approval is Ask me first.
- Direct feed through the account's shared folder (`shared/relationships/<kin>.json`), own account only. All sharing goes through `src/feed.js` so a server can replace the folder.
- Platform limits: apps cannot post as the Kin or write her memory. A tell is up to 1,000 characters, 7 days; the note is re-sent every run under key `life`.

## Design
- Rules in `screen/lib/engine.js`, enforced after she answers: level gate, stage by stage with a gap, max open storylines, weekly cap, infidelity needs an existing relationship and is always secret.
- Away detection: `kin chat --days 3` (grant `chat:read:3`), timestamps only.
- Secrets are never in the feed. People carry `driver` ('npc' | 'kin') and `kinId` for the later spin-off.

## Next
1. Intimacy Tracker reads the feed (partners, storylines).
2. Describe a person to her and have her fill in personality/looks (consistency back and forth); on any edit, tell her.
3. Marriage and in-laws: people relations exist; add how in-laws react to bond changes.
4. Secrets, Secrets: hidden affairs become undiscovered secrets.
5. Spin-off Kin and group chat.
6. Server provider in `src/feed.js`.
