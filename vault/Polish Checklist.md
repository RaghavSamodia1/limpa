# Polish checklist (motion, layout, accessibility)
Distilled on 13 Dec 2026 from open agent skills Raghav asked us to find ("skills that teach you how to do audit and checks"), all MIT licensed. Only the rules that fit this app are here; the sources have more.
- Motion: Emil Kowalski's [skills](https://github.com/emilkowalski/skills) (review-animations, improve-animations audit, choreograph)
- Interface rules: Vercel's [web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) and its [web-design-guidelines skill](https://github.com/vercel-labs/agent-skills)
- Web quality: Addy Osmani's [web-quality-skills](https://github.com/addyosmani/web-quality-skills) (accessibility, performance)
- Also seen: [ibelick/ui-skills](https://github.com/ibelick/ui-skills) (fixing-motion-performance, baseline-ui)

Run it before a PR that touches the table, cards or any screen. Tools: `tools/measure-smoothness.js`, `tools/check-screens.js`, a Playwright video (`recordVideo`) cut into frames with ffmpeg (look at 24 fps around one move).

## Motion
- **One lead at a time.** When a move sends a card somewhere and also changes the view, the card lands first, then the table changes (the view hold in `renderGame`). Two leads at once read as "everything moving".
- **Nothing pops.** Things that stay glide (FLIP); things that leave fade out where they were (`fadeLeavingMats`); things that arrive fade in a beat after the glide starts (no double exposure).
- **Easing.** Enter or exit: strong ease-out `cubic-bezier(.23,1,.32,1)`. Moving on screen: the flight curve `cubic-bezier(.3,.2,.2,1)`. Never `ease-in` on UI. Never `transition: all`.
- **Durations.** Presses 100–160 ms; UI 150–300 ms; card flights 400 ms; sheets up to 500 ms. Scale 0.94–0.97 on `:active`, never from `scale(0)`. Never cross-fade two layers that show the same thing in different places (the loading screen's title over the menu's): fade the top layer's content out first, then its background. Every tappable element has an `:active` look (the tap highlight is off everywhere): rows tint to `--paper-2`, `.link` and friend rows fade to .6.
- **Only `transform`/`translate`/`scale`/`opacity` move.** Never width, height, top, left.
- **Loops on one clock.** A redraw must not restart a pulse: use the `--sync12/14/16` negative delays.
- **Computers wait for the table to settle** before they move (`UI.viewSettle`), so a redraw doesn't cut a glide.
- **Reduced motion:** no flights, no holds, no glides; opacity changes may stay. The rule covers `::before`/`::after` too, and sets loops to one run (`animation-iteration-count:1`), or a 0.01 ms loop flickers forever. Check: `reducedMotion:'reduce'` in Playwright, then `document.getAnimations()` should be empty a second after the deal.
- Measure: `node tools/measure-smoothness.js . 40 4` should show no `TELEPORT` and few cuts (13 Dec: 30 cuts in 40 s at 4x slow CPU, all mid-glide hand-offs, no teleports).
- Drag: nothing jumps at pick-up or drop. Moves start from the finger (`UI.dragFrom` feeds `snapshot()`), a drop that changes nothing glides home (`dragHome`). When you touch the drag code, record a reorder, a refused meld add, a throw and a miss on video and look at the frames.

## Cards and glyphs
- **Never type suits in cards.** The app font has no suit characters, so each phone draws them from its own font, and the heart is much wider than the spade (iPhone A♥ spilled off the pile card). Cards, the menu row and the guide bullets use the drawn suits in the `index.html` sprite (`#s-S/H/D/C`, `suitSvg()`, CSS masks). Typed suits in running text are fine.
- A bigger copy of a card scales everything from one width (`--pw` for the piles), never just its font.

## Layout and input
- Screen class names must not reuse game class names: the profile screen was `.me`, the in-game seat style made it `position:relative`, and the page grew past the phone without scrolling. `check-screens` now catches a screen that can't scroll to its end.
- Sheets: the main action is visible without scrolling on 375 x 667 and 360 x 640 (pin it at the bottom of the sheet if the content can't shrink enough).
- Check 320 x 568 too (container queries for the New game seats go down to a 260 px table).
- The menu and New game never scroll, 320×568 to 430×932 (`tools/check-screens.js` fails if they do). Longer screens and sheets may scroll, but must scroll to their end and keep their main action pinned in view (room Start, results Play again).
- Plates, chips and labels that sit over a line or another element are solid: a see-through plate shows the line under the text. `tools/check-screens.js` flags any see-through label with an edge behind it (check 11). Thick frosted glass (blur 16 px or more, tint .85 or more) counts as solid; thinner glass does not.
- Text 11 px or more (12 px for notes); `check-screens` flags anything smaller.
- Headings and short notes use `text-wrap: balance`; paragraphs, list items and muted notes use `text-wrap: pretty` (no word alone on a last line).
- Longest names: `node tools/check-screens.js --long` uses 14-letter player names and 16-letter team names; a name may shorten with "…" but nothing may overlap or spill. In a sentence ("… is thinking"), only the name shortens.
- The results total row is in view above the pinned buttons without scrolling on every phone from 320×568 (`check-screens` check 13).
- Tap targets at least 44 px; inputs at least 16 px (or iOS zooms); `touch-action: manipulation`.
- Respect safe areas; `#sbar` paints the status-bar band on every screen.

## Speed
- Code that only some players need loads on first use: PeerJS when a room is created or joined, the computer players' threads with their first move. A failed load says so and a second tap retries.
- Lighthouse, mobile, served compressed like GitHub Pages (14 Dec 2026): performance 93 (first paint 2.3 s on its slow phone and network, blocking time 10 ms); accessibility, best practices and SEO 100. Over an uncompressed local server it reads lower (about 78); that is the server, not the app.

## Accessibility
- Contrast: `node tools/check-screens.js` walks every visible text against its nearest solid ground (4.5:1, 3:1 for large text; icons need 3:1). 13 Dec: clean after the How to play team chips became drawn icons and the extra-deck count badge moved to #CC4318.
- Words on glass, a gradient or the bare sky: check 15 of `check-screens` hides the words, takes a picture and measures each word against the pixels really under it (30 Dec 2026, with the glass look). Run it in light and `--dark` after any colour, tint or blur change.
- Every button has a name; icon-only buttons have `aria-label`. Cards without one get `role="img"` and the card's name.
- Focus rings visible (`:focus-visible`); status cues never colour only.
- Every sheet is a dialog named by its title (`role="dialog"`, `aria-modal`, `aria-labelledby`, set in `render()` for any `.ov > .modal`); focus moves into it when it opens; the screen behind is `inert` while it is open; Escape closes it (like Android's back button).
- Headings go down one level at a time: a screen's h1, then h2 section titles; a sheet's h2, then h3. The app sits in `<main id="app">`. Cards in flight are `aria-hidden` (the real card is already in place).
- Scroll areas a keyboard can reach: How to play's pages take focus. The game's meld areas scroll by touch only (a focusable area inside the tilted table could scroll it on focus).
- Check a crowded table with every hint line showing (`full` in the screen check): hints under the view switcher push it up over the mat, and check 14 fails if any meld stays under it after scrolling.
- The big Pile view (every draw step) is sized by `fitPiles()` in js/app.js: `--pbig` from 2.5 card heights down to 1.2, gaps and the pile row scale with it. Check the `last` screen (empty stack, "Last turn" hint) at 320 px.
- A new text field gets `enterkeyhint` and either `data-enter="<button act>"`, `data-next="<field id>"` or nothing (Enter closes the keyboard); names get `autocorrect="off" spellcheck="false"`.
- Online screens in tests and tools set `UI.net.role` (`host` or `guest`); `host: true` does nothing, so a fixture with it shows the guest's view.
- `node tools/check-screens.js` runs axe-core's rules on the iPhone size when it is installed (`npm i --no-save axe-core@4.10.2`). 14 Dec: no violations on all 16 screens.
- Copy uses the `…` character.
- On the tilted table (a 3D scene), iPhone Safari can ignore z-index and draw a scrolling box over the labels on its edge. Keep backgrounds, borders and shadows off scrollers that have something on their edge; paint them on a layer that never scrolls (as the mats do with `.zonewrap::before`).
- `fitMelds` fits exactly (`scrollHeight <= clientHeight`, no slack): 1 px of slack left mats that scrolled by 1 px.
- No typed symbols on cards (♠ ♥ ♦ ♣ ★): the app font has none, so each phone draws them its own size. Use the drawn sprites (`suitSvg('S'|'H'|'D'|'C'|'J')`).
- `tools/check-screens.js` has a `table` screen (the finished game after "View table", hand empty): 20 screens at 5 sizes.
- The room screen and New game share `seatTable`: change one, look at both (`tools/check-screens.js` covers lobby, room and guestRoom).
- After a visible change, remake the store screenshots (`npm run store:kit`) so the listing matches the app.
- Anything new on the table gets a spoken name: cards via `sayCard`, engine text via `spoken()`, moves through `announce()`. Decorations (card backs, fans, counts shown in a label) are `aria-hidden`. `test/a11y-table.js` checks the tree has no suit symbols.
