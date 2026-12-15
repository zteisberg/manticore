# Commander Brackets Ruleset

Authoritative reference for the Magic: The Gathering Commander Brackets system codified in this repository, so decks can be evaluated consistently without re-fetching the announcement.

- **Effective Date:** December 14, 2026
- **Source:** [Commander Brackets Beta Update – December 14, 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026) (Gavin Verhey, Commander Format Panel)
- **Machine-Readable Data & Evaluator:** [`src/commander-brackets.js`](../src/commander-brackets.js)
- **Scheduled 2027 Panel Check-Ins:** March 8, 2027 · June 21, 2027 · October 4, 2027 · December 13, 2027

---

## Bracket Summary

| Bracket | Name          | Expected Setup (before losing) | Max Game Changers | Max Permanent Fast Mana GCs | Multiple Extra Turns | Two-Card Combos | Mass Land Denial |
| ------- | ------------- | ------------------------------ | ----------------- | --------------------------- | -------------------- | --------------- | ---------------- |
| **1**   | Exhibition    | ~9 turns                       | 0                 | 0                           | No                   | No              | No               |
| **2**   | Battlecruiser | ~8 turns                       | 0                 | 0                           | No                   | No              | No               |
| **3**   | Clash         | ~7 turns                       | Up to 3           | **0**                       | No                   | **No**          | No               |
| **4**   | High-Power    | ~5 turns                       | Up to 6           | Up to 3                     | Allowed              | Allowed         | **No**           |
| **5**   | Unlimited     | Any (cEDH / win-first)         | Unlimited         | Unlimited                   | Allowed              | Allowed         | Allowed          |

---

## Bracket Definitions

### Bracket 1: Exhibition

- Theme-first, novelty, flavor, and entertainment over power.
- Flexible format rules as agreed upon by the table (unusual/unlegal commanders, Un-cards, playtest cards).
- Expectations (unless agreed otherwise): ~9 turns of setup before losing, **0 Game Changers**, no intent to take multiple extra turns, no two-card combos, no mass land denial.

### Bracket 2: Battlecruiser

- Renamed from _Core_ (no longer tied strictly to preconstructed decks).
- Focused game plans with low early-game pressure and incremental wins built over several turns.
- Expectations: ~8 turns of setup before losing, **0 Game Changers**, no intent to take multiple extra turns, no two-card combos, no mass land denial.

### Bracket 3: Clash

- Renamed from _Upgraded_. Expect more disruption, consistency, and power.
- Expectations: ~7 turns of setup before losing, **up to 3 Game Changers**, **0 Permanent Fast Mana Game Changers**, no intent to take multiple extra turns, **no two-card combos** (the previous "before turn six" phrasing is removed), no mass land denial.

### Bracket 4: High-Power

- New high-power casual tier bridging Clash and Unlimited (capturing former "Bracket 3.5" / high-power casual decks).
- Explosive, well-tuned decks where extra turns and two-card combos are fully allowed.
- Expectations: ~5 turns of setup before losing, **up to 6 Game Changers** (at most **3 from Permanent Fast Mana**), no mass land denial.

### Bracket 5: Unlimited

- Combines the former Brackets 4 and 5. Inclusive of cEDH, though not limited to the cEDH metagame (decks at this tier should generally be able to hang in a cEDH pod).
- **No restrictions whatsoever** — prioritizing victory above all else.

---

## Policy Clarifications

- **Intent over checklist:** Brackets describe gameplay expectations, not a rigid banlist. A 0-Game-Changer deck can still play at Bracket 3–4 power, and a deck with extra Game Changers can still play casually. Discuss exceptions during the pregame conversation.
- **Extra turns ("multiple extra turns"):** Replaces the older "chaining extra turns" phrasing with a single question: _"Do you intend to take more than one additional turn?"_
  - Basic heuristic for Brackets 1–3: **at most one extra-turn card per deck**, and avoid including even one if the deck is built to recur, copy, or loop it.
  - Incidental/unplanned extra turns via opponents' cards or low-probability planeswalker ultimates (e.g., `Ral Zarek` on his own) are fine.
- **Permanent Fast Mana & `Sol Ring`:** Only the 12 cards in the _Permanent Fast Mana_ Game Changer category count against the fast-mana limits (0 in Bracket 3, max 3 in Bracket 4). **`Sol Ring` is intentionally excluded** and remains allowed in every bracket as a single iconic piece of fast mana.
- **Two-card combos:** Disallowed at any turn in Brackets 1, 2, and 3 (the old "before turn six" exception is gone). Applies to intentional two-card loops, infinite turns, instant wins, or hard locks built into the deck; accidental combos formed using opponents' cards are not barred.
- **Mass Land Denial (MLD):** Disallowed in Brackets 1, 2, 3, and 4 (allowed only in Bracket 5). Covers effects that regularly destroy, exile, bounce, keep tapped, or replace the mana output of four or more lands per player without replacing them (e.g., `Armageddon`, `Ruination`, `Back to Basics`, `Blood Moon`, `Winter Orb`, `Static Orb`, `Stasis`, `Sunder`, `Mycosynth Lattice` + `Nevinyrral's Disk`).

---

## December 14, 2026 Changelog

- **Unbanned (placed directly onto Game Changers):** `Griselbrand`, `Sylvan Primordial`.
- **Added to Game Changers (10 total):** `Griselbrand`, `Sylvan Primordial`, `Entomb`, `Demonic Consultation`, `Tainted Pact`, `Displacer Kitten`, `Mana Drain`, `Mox Opal`, `Mox Amber`, `Gemstone Caverns`.
- **Removed from Game Changers (4 total):** `Biorhythm`, `Coalition Victory`, `Consecrated Sphinx`, `Panoptic Mirror`.
- **Structure changes:** Merged old Brackets 4 and 5 into **Bracket 5: Unlimited**, added **Bracket 4: High-Power**, banned Permanent Fast Mana GCs and all two-card combos from **Bracket 3: Clash**, and organized all 59 Game Changers into 5 functional categories.

---

## Game Changers List (59 Cards)

### By Category

#### Disruption (17)

Cards that make it difficult to interact with you or difficult for others to play their game.

- Aura Shards
- Braids, Cabal Minion
- Cyclonic Rift
- Drannith Magistrate
- Farewell
- Fierce Guardianship
- Force of Will
- Glacial Chasm
- Grand Arbiter Augustin IV
- Humility
- Narset, Parter of Veils
- Notion Thief
- Opposition Agent
- Orcish Bowmasters
- Teferi's Protection
- Tergrid, God of Fright
- The Tabernacle at Pendrell Vale

#### Tutors (15)

Cards that search your library for one or more cards and increase consistency.

- Crop Rotation
- Demonic Consultation
- Demonic Tutor
- Enlightened Tutor
- Entomb
- Gamble
- Gifts Ungiven
- Imperial Seal
- Intuition
- Mystical Tutor
- Natural Order
- Survival of the Fittest
- Tainted Pact
- Vampiric Tutor
- Worldly Tutor

#### Resource Advantage (11)

Cards that grant a tremendous resource advantage, either immediately or snowballing over time.

- Bolas's Citadel
- Field of the Dead
- Griselbrand
- Jeska's Will
- Mana Drain
- Necropotence
- Rhystic Study
- Seedborn Muse
- Smothering Tithe
- Sylvan Primordial
- The One Ring

#### Permanent Fast Mana (12)

Permanents that accelerate mana access. **Banned in Brackets 1–3; capped at 3 in Bracket 4; unlimited in Bracket 5.**

- Ancient Tomb
- Chrome Mox
- Gaea's Cradle
- Gemstone Caverns
- Grim Monolith
- Lion's Eye Diamond
- Mana Vault
- Mishra's Workshop
- Mox Amber
- Mox Diamond
- Mox Opal
- Serra's Sanctum

#### Combo Pieces (4)

Cards whose primary function is assembling a game-ending or overwhelming combo.

- Ad Nauseam
- Displacer Kitten
- Thassa's Oracle
- Underworld Breach

---

### By Color

- **White (7):** Drannith Magistrate, Enlightened Tutor, Farewell, Humility, Serra's Sanctum, Smothering Tithe, Teferi's Protection
- **Blue (11):** Cyclonic Rift, Displacer Kitten, Fierce Guardianship, Force of Will, Gifts Ungiven, Intuition, Mana Drain, Mystical Tutor, Narset, Parter of Veils, Rhystic Study, Thassa's Oracle
- **Black (14):** Ad Nauseam, Bolas's Citadel, Braids, Cabal Minion, Demonic Consultation, Demonic Tutor, Entomb, Griselbrand, Imperial Seal, Necropotence, Opposition Agent, Orcish Bowmasters, Tainted Pact, Tergrid, God of Fright, Vampiric Tutor
- **Red (3):** Gamble, Jeska's Will, Underworld Breach
- **Green (7):** Crop Rotation, Gaea's Cradle, Natural Order, Seedborn Muse, Survival of the Fittest, Sylvan Primordial, Worldly Tutor
- **Multicolor (3):** Aura Shards, Grand Arbiter Augustin IV, Notion Thief
- **Colorless (14):** Ancient Tomb, Chrome Mox, Field of the Dead, Gemstone Caverns, Glacial Chasm, Grim Monolith, Lion's Eye Diamond, Mana Vault, Mishra's Workshop, Mox Amber, Mox Diamond, Mox Opal, The One Ring, The Tabernacle at Pendrell Vale
