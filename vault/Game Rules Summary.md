# Game rules that matter for code
Full rules: `docs/RULES.md` (wins over any older PRD).
- 4 players, 2 teams (classic). Hand 13. Centre stack 33. Each team has an **extra deck** to claim by emptying the hand.
- Meld = 3+ cards. Run (sequence of one suit) or set (same rank, max 3 sets per team). 7+ cards = completed.
- Wildcards: Jokers and 2s. A meld with a wildcard is **impure**.
- Scoring at end of each turn: pure completed meld 200, impure 100, Timpa (13 natural cards) 500, going out +100, unclaimed deck -100.
- **Going out** needs: deck claimed, an extra-deck card melded, 2+ completed melds, **at least one pure**, then empty the hand. This is why bots that spam impure melds could not finish, see [[Computer Players]].
- Game ends on going out, or after the final turn once the stack is empty.
- After taking the pile, the glowing top card **cannot be deselected** and is added to any meld you make (New meld, tapping a meld, dragging). Refusals while it is pending say what works (e.g. add it to a meld, or Return) and light up a legal move. The green Place tick shows only for melds the rules will accept (the empty-hand rule included).
- Wildcard placement is automatic in the UI (the old "where does the Joker go" picker was removed). Making a completed pure meld impure still asks for confirmation.
- **Table rules** (21 Dec 2026, `docs/RULES.md` 13): per game in `state.rules` (`E.makeRules`): `players` 4 or 6, `decks`, `handSize`, `extraDeckSize`, `completeAt` (5 to 10), `outMelds` (1 to 4), `outPure` (0 to outMelds), `deckToCentre`. 3v3 classic: 3 decks (162), hand 15, extra decks 13, centre 45, melds of 9, 3 melds with 1 pure to go out. Each meld keeps its own size in `m.need`. `cardPoints` (default off): classic points plus card values (`E.cardValue`: A 1½, 2 = 2, Joker 3, 3-7 ½, 8-K 1); every melded card for its team (finished or not, live in `teamScore` via `t.cardPts`), each card left in a hand for the other team at the end (`t.fromHands`), an unclaimed extra deck, the stack and the pile for nobody (`docs/RULES.md` 13.1). Use `E.rulesOf(state)` (old saves have no `rules` = classic 2v2), never `CFG.completeAt`, in new code. Only classic 2v2 is rated.
