[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zziayindu/saltbound-chart-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zziayindu/saltbound-chart-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

# Saltbound Chart

An original turn-based tactics game built for the make.fun competition
[Make the best turn-based tactics game](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
($100 across 50 places). Five tide-chart wardens hold a drowning coast
against the drowned dead — and against the tide itself, which floods the
shallows every two rounds.

## Play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts        # http://localhost:8080
```

No build step, no network requests, no dependencies. Mouse and keyboard
(Tab cycles wardens, arrows move the cursor, Enter confirms, A attack,
Q ability, Space wait, E end phase).

## The game

- **3-mission campaign** — The Drowned Causeway, Kelpwood Ambush, and
  The Bell Under Water, ending in a boss fight against the Mother of
  Low Water, who tolls a drowned bell that roots wardens standing in water.
- **5 hero classes** with distinct silhouettes and abilities: Mara the
  Chartkeeper (swap places with an ally, hit aura), Ivo the Lanternier
  (3x3 Flare Bloom that blinds), Sef the Harpooner (hook and drag foes),
  Ana the Tidecaller (heal + cleanse), Bram the Breakwater (party shield).
- **4 foe kinds + boss** with real AI: husks advance, fog archers kite at
  range 3, eel skitters race for the back rank, brine brutes soak damage,
  and every foe picks the tile and target with the best expected value.
- **Positioning that matters** — kelpwood cover (−25% to be hit), beacon
  hills (+1 range, +2 damage), flanking (+15% hit, +3 damage, higher
  crit), lantern shrines that heal, and a **tide clock** that floods low
  ground for 3 damage and slows movement, announced two rounds ahead.
- **Exact combat forecasts** — every modifier is itemised before you
  commit: base hit, cover, blind, aura, flank, crit, expected damage,
  counterattack, and whether the hit kills. Misses explain themselves
  in the battle log.
- **Turn order by speed** shown across the top, move-range and
  attack-range overlays that never hide the board, path preview, undo
  move, three difficulties, generated WebAudio sound, and a battle log.

## Layout

- `game/` — the playable game as static files (`index.html`, `style.css`,
  `data.js`, `engine.js`, `render.js`, `audio.js`)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (cover first)
- `serve.ts` — dependency-free local preview server

## License

MIT — see `LICENSE`.
