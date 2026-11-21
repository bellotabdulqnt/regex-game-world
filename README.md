# Regex Game World

A 2D browser game for learning **Python regular expressions** by watching — and calling — every move of the matching engine.

Tiles roll along a conveyor belt. Every piece of a pattern is a character standing on the track: Toll Keepers take one exact tile, Hoarders grab runs and spit tiles back under **Guilt** (backtracking), Switch Operators try lanes, Start Gates and Doormen guard the ends, Scout Drones fly ahead, DNA Pods clone what they match, and the Sweeper Cart keeps going for `findall`, `sub` and `split`. The belt pauses at the key moments and asks **you** to make the call.

Based on the *Regex Game World Rulebook* by Abdulsalam Bello (bellotabdulqnt).

## Play

**Play it now:** https://bellotabdulqnt.github.io/regex-game-world/

Or download this repo and open `index.html` in any modern browser. No install, no server, no dependencies.

## What's in it

| Mode | What you do |
|---|---|
| **World Map** | 8 worlds, 111 rounds: Belt & Toll Bridges, Confiscators, Hearts & Forks, Guards & Curtains, Scanners, Pods & Clones, Ruthless Pods & Pocket Dimensions, Multi-Sweep Arenas. Red, Black and Mixed boss rounds. |
| **Live Inspection** | The belt pauses: *How many tiles will the Hoarder take? Who does Guilt rewind to? Does the Start Gate open?* A wrong call costs an Inspector Stamp; stamps left become your ★. |
| **Belt rounds** | Pick a belt, build a belt from a tile palette, or **Prove It**: press *Impossible!* and tap the culprit. |
| **Workshop** | 9 build levels: you write the pattern; characters appear on the track as you type and a test bench checks every string. |
| **Free Arena** | Any pattern, any string, any call (`search`, `match`, `fullmatch`, `findall`, `finditer`, `split`, `sub`) and flags. Share an arena as a link. |
| **Code Map** | Press **M** (or the `{ } Code Map` button, or tap the blueprint bar) at any time. It shows the current pattern as code, maps every token to its character on the track (hover to find it), shows live state (feed head, tray, clones, results), and holds the **Syntax Atlas** of every piece of regex syntax in the game with a runnable example. |

Two art styles (Palace and 1930s Rubber-hose), synthesised sound effects and music (Web Audio, no audio files), speed control, step forward/back, and a reduce-motion setting.

**Keys:** `Space` play/pause · `←` `->` step · `M` Code Map · `1`–`9` pick a call · `Esc` close.

## How it works

```
index.html          the page
css/style.css       both skins, all animations
js/engine.js        the regex engine: a backtracking matcher following CPython's sre semantics,
                    recording one snapshot per event (pass, crash, grab, spit, Guilt, lane switch,
                    clone, drone, seal, revive, shatter, win…) for the animator
js/layout.js        turns the parsed pattern into a 2D arena (rails, lanes, pod frames)
js/art.js           every character drawn in code as SVG with named layers
                    (body, eyes, mouth, arm-left, sack, sign, barrier, door…)
js/audio.js         Web Audio sound effects and music
js/codex.js         the Syntax Atlas and plain-English descriptions for the Code Map
js/game.js          screens, Live Inspection, rendering, Workshop, Free Arena
data/levels.json    every round and build level (answers generated with CPython)
data/levels.js      the same data as a script, so the game runs from file://
tests/              differential tests against CPython
tools/build_data.js regenerates data/levels.js after you edit levels.json
```

The art follows one rule from the Rulebook: each character is a single function returning SVG with named layers, and CSS animations target those names. A hand-drawn SVG with the same layer names can replace any character without touching the game code.

## Correctness

The engine is tested against CPython's `re`:

```bash
node tests/run_tests.js
```

This checks every level answer, every pick-a-belt option and every workshop reference, plus ~14,000 random cases (`tests/cases.json`, `tests/cases_extra.json`) covering quantified groups, backreferences, named groups, look-arounds, atomic groups, possessive quantifiers, scoped flags, `sub` templates and error patterns. To regenerate the cases (Python 3.11+):

```bash
python tests/make_cases.py 6000 > tests/cases.json
python tests/make_cases_extra.py 8000 > tests/cases_extra.json
```

The GitHub Action in `.github/workflows/test.yml` runs the tests on every push.

## Editing levels

Edit `data/levels.json`, then run `node tools/build_data.js` and `node tests/run_tests.js`. A round needs `id`, `world`, `title`, `call`, `pattern`, `flags`, `belt_mode` (`fixed`, `options` or `palette`), `inspection` (`light`, `medium`, `full`), `stamps`, and for fixed rounds `string`, `view`, `answer` and `choices`.

## Hosting your own copy

1. Fork or upload this repo to GitHub.
2. Go to Settings > Pages > Deploy from a branch > `main` / root, and save.
3. After a minute the game is live at `https://<your-username>.github.io/<repo-name>/`.

## Not yet in this world

Conditional groups `(?(1)…)`, `\G`, and `re.ASCII`/`re.LOCALE` byte-level behaviour. The engine raises a clear error for these.
