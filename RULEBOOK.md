# Regex Game World — The Rulebook (v17)

> How Python's `re` engine really works, told as a board game.
> Every rule here matches **CPython 3.11+** behaviour, and every example has been run to confirm its output.

Regular expressions feel like magic spells you have to memorise. They are not. Underneath, the `re` module is a small, predictable machine that reads a string one character at a time, makes choices, and goes back to change those choices when it gets stuck. This rulebook turns that machine into a board game you can picture, so you can **predict** what any regex will do instead of guessing.

**Who this is for**

- **New to regex?** Read the plain explanations and the examples. You never need the "Under the hood" notes.
- **Experienced developer?** Skim the [translation table](#the-translation-table) first, then read the "Under the hood" notes. They name the real engine concept (backtracking, choice points, atomic groups…) behind each game rule.

**Requirements:** Python **3.11 or newer**. Possessive quantifiers (`*+`, `++`, `?+`, `{m,n}+`) and atomic groups (`(?>...)`) were added in 3.11 and raise `re.error` on older versions.

---

## Contents

1. [The board](#1-the-board)
2. [Confiscators: repeating things](#2-confiscators-repeating-things)
3. [Lives, Hearts and what happens on a crash](#3-lives-hearts-and-what-happens-on-a-crash)
4. [Gates and Curtains: checks that consume nothing](#4-gates-and-curtains-checks-that-consume-nothing)
5. [Scanners: looking ahead and behind](#5-scanners-looking-ahead-and-behind)
6. [The Polarity Inverter and custom filters](#6-the-polarity-inverter--and-custom-filters-)
7. [Pods: grouping, capturing and pocket dimensions](#7-pods-grouping-capturing-and-pocket-dimensions)
8. [Arenas: the `re` functions](#8-arenas-the-re-functions)
9. [Stadium Mutators: flags](#9-stadium-mutators-flags)
10. [A full walkthrough](#10-a-full-walkthrough)
11. [The verification suite](#11-the-verification-suite)

---

## The translation table

| Game term | What it means in regex | Engine concept |
|---|---|---|
| **Conveyor Belt** | The string being searched | Input subject |
| **Tile** | One character | One code point |
| **Feed head** | The current reading position | String pointer / cursor |
| **Passed / Consumed Tray** | Everything to the left of the current position | The already-scanned prefix |
| **State track** (`q1 → q2 → … → Finish`) | The pattern, read left to right | The compiled pattern program |
| **Toll Bridge** | A piece that must match exactly one character (`a`, `\d`, `.`, `[abc]`) | Single-character opcode |
| **Confiscator** | A quantifier: `*`, `+`, `?`, `{m,n}` | Repeat operator |
| **Choice point** | A place where the engine could have chosen differently | Backtrack point |
| **Guilt** | Going back to change an earlier choice after a failure | Backtracking |
| **Crash** | A piece fails to match | Match failure at this path |
| **Track** | One top-level alternative of `|` | Top-level branch |
| **Red / Black Heart** | Whether a failed attempt may retry from the next position | Unanchored vs anchored search |
| **Gate / Curtain** | `^`, `$`, `\A`, `\Z`, `\b`, `\B` | Zero-width assertion |
| **Scout Drone / Tray Scanner** | `(?=…)`, `(?!…)`, `(?<=…)`, `(?<!…)` | Lookahead / lookbehind |
| **DNA Cloning Pod** | `( … )` | Capturing group |
| **Self-Purging Pod** | `(?: … )` | Non-capturing group |
| **Ruthless Pod** | `(?> … )` | Atomic group |
| **Ruthless Confiscator** | `*+`, `++`, `?+`, `{m,n}+` | Possessive quantifier |
| **Clone-Linked Bridge** | `\1`, `(?P=name)` | Backreference |
| **Arena Pod #0** | The whole match | `match.group(0)` |
| **Victory Loot Chest** | The result you get back | The `Match` object or return value |
| **Stadium Mutator** | `re.I`, `re.M`, `re.S`, `re.X`, `re.A` | Flags |
| **Pocket Dimension** | `(?i: … )` | Scoped inline flags |

> In the playable prototype, Confiscators appear as **Hoarders** and Toll Bridges as **Toll Keepers**. The rules are the same.

---

## 1. The board

```
 Passed / Consumed Tray            Incoming Conveyor Belt
 (already read)        Feed head   (not read yet)
 [ a ][ b ][\n ]           ▼       [Tile 1][Tile 2][Tile 3][Tile 4]…[end edge]
                                         │
                                         ▼
 State track:   (q1) ──toll bridge──▶ (q2) ──▶ … ──▶ ((WIN))
                 ◀──────── Guilt rewinds right to left ────────
```

- **The belt** is your string, laid out as a flat row of single tiles. Spaces, tabs (`\t`) and newlines (`\n`) are tiles too. The belt has no structure of its own; all structure comes from the pattern.
- **The belt feeds forward into `q1`.** Tile #1 reaches the track first, then Tile #2, and so on.
- **States** (`q1`, `q2`, …) are checkpoints. A run **wins** when the tiles it needs have crossed the track and reached the double-circle **Finish**.
- **Toll Bridges** connect states. To cross one, you pay the exact tile printed on it (or any tile from its category, like "any digit"). Paid tiles go into the **Passed / Consumed Tray**.
- **Tolls are refundable mid-run.** While an attempt is still alive, paid tolls are only held. If the engine has to go back (see [Guilt](#layer-1--guilt-right-to-left)), the bridge hands its tiles back to the belt.
- **Arena Pod #0** is an invisible pod around the whole level. If the run loses, it returns `None`. If it wins, it keeps every tile consumed, even an empty `""` on a zero-tile win. That is `match.group(0)`.

**Under the hood:** the belt is the subject string, the feed head is the string index, and the tray is `string[:pos]`. Refundable tolls are why a regex engine can undo work: matched characters only become final once the whole match succeeds.

---

## 2. Confiscators: repeating things

A **Confiscator** sits on the track and takes several tiles in a row. Every Confiscator is a **choice point**: it could have taken a different number of tiles, so Guilt can come back to it later.

### The greedy Confiscator `*`

- **Greedy:** it grabs every matching tile in front of it, then checks whether the next bridge can continue.
- **Amnesiac:** it has no memory. Each time tiles reach it, it looks only at what is in its pocket now and what is on the belt.
- **Guilt-driven:** if something later crashes, Guilt makes it **spit tiles back one at a time**, newest first. Each spat-out tile is tested at the bridge *after* the Confiscator. It never eats them again, and it never restarts from `q1`.

```python
re.search(r"<.*>", "<a><b>").group()   # '<a><b>'  — grabs everything, spits back until > fits
```

### `+`: a mandatory bridge, then `*`

`a+` is really **one mandatory bridge** (the first `a`, which must be there) followed by an ordinary `a*` Confiscator for the rest.

### Cautious Confiscators `*?` and `+?`

The **lazy** versions. Before eating each tile they peek: if the next bridge can already go, they stop. They eat one more tile only when something later crashes.

```python
re.search(r"<.*?>", "<a><b>").group()  # '<a>'  — stops at the first >
```

### Bypass Gates `?` and `??`

A Confiscator whose pocket holds **at most one** tile.

- **Greedy `?`:** takes the tile if it can, otherwise takes the 0-tile detour. Under Guilt it spits its one tile back and switches to the detour.
- **Cautious `??`:** tries the 0-tile detour first and takes the tile only if the path ahead crashes.

```python
re.search(r"a?ab", "ab").group()       # 'ab' — a? takes the a, b-bridge crashes,
                                       #        Guilt makes a? give it back; then "ab" fits
```

### Exact and bounded counts `{n}` `{m,n}` `{m,n}?`

- `{n}` demands exactly *n* matching tiles in a row. `@{2}` needs `@@`; `@{1}` is just `@`.
- `{m,n}` is **m mandatory bridges**, then a Confiscator that may take anywhere from **0 to n − m** more.

### Ruthless Confiscators `*+` `++` `?+` `{m,n}+` (Python 3.11+)

Like the greedy versions, but **ruthless instead of guilt-driven**. A Ruthless Confiscator grabs everything it can and **never gives a single tile back**. When a later piece crashes, it refuses to spit, dumps its whole pocket back on the belt at once, and passes the rewind signal further back. `a*+` is shorthand for `(?>a*)`.

```python
re.search(r"x*+x", "xxx")              # None — x*+ takes all three x's and never returns one
re.search(r"a*+b", "aaab").group()     # 'aaab' — fine, because b never needed a tile back
```

**Under the hood:** greedy = try the longest count first, then shorter ones on backtrack. Lazy = shortest first, then longer. Possessive = only the longest count, with no backtrack point recorded.

---

## 3. Lives, Hearts and what happens on a crash

### Tracks: top-level `|`

- With no `|` in the pattern, the arena has **one track** and **one life**.
- Every bare (unenclosed) `|` adds a full-length backup track: `Track 1 | Track 2 | …`. *N* bare `|` give *N + 1* tracks.
- **Position first, track second.** At the current belt position, the tracks take turns **left to right**. The first track to win ends the game. If a track crashes, it refunds all its tolls, and the next track tries from the **same** tile.
- Only when **every** track has failed at this position does the arena move on to the next position.

```python
re.search(r"b|a", "ab").group()        # 'a' — at position 0, track "b" fails, track "a" wins.
                                       #       Track order only matters at the same position.
```

### Two layers of failure

When a piece crashes, the game resolves it in two layers:

```mermaid
flowchart TD
    A[A piece crashes] --> B{Any choice point left<br/>in this track?}
    B -- yes --> C["Layer 1: Guilt rewinds right to left<br/>to the newest choice point"]
    C --> D[That choice point tries its next option]
    D --> A2[Run continues forward]
    B -- no --> E{Another track left<br/>at this position?}
    E -- yes --> F[Next track tries from the same tile]
    E -- no --> G["Layer 2: Red Heart revive / Black Heart advance or shatter"]
```

#### Layer 1 — Guilt (right to left)

When something crashes downstream, Guilt travels **backwards** (right to left) through the active choice points, refunding tolls as it goes. The **newest** choice point gets the first chance to change:

| Choice point | What it does when Guilt reaches it |
|---|---|
| Confiscator `*` `+` `{m,n}` | Spits out one tile |
| Bypass Gate `?` | Spits its single tile and takes the 0-tile detour |
| Pod Fork `(A\|B)` / `(?:A\|B)` | Refunds its lane's tiles and switches to the next untried lane |
| Ruthless Confiscator / Ruthless Pod `(?>…)` | Refuses, dumps its tiles, and passes Guilt further back |

```python
re.search(r"(a*)(ab|b)", "aab").groups()   # ('aa', 'b')
# The fork (ab|b) is the newest choice point, so it switches lanes
# BEFORE Guilt ever makes a* spit a tile.

re.search(r"(a*)ab|(a*)b", "aab").groups() # ('a', None)
# Here the | is a top-level track. Track 1 (a*)ab wins after one spit,
# so track 2 never runs and its pod stays None.
```

#### Layer 2 — Track exhaustion

Only after **every** choice point in a track is used up does that track fail at this position. Then the next track gets its turn. If all tracks fail, the **Hearts** decide what happens next.

### The Hearts HUD

Each track gets a heart depending on how it is allowed to start.

**❤️ Red Heart: may start anywhere.**
Any track in `re.search()` (or a multi-sweep arena) that does **not** have a Start Gate (`^` or `\A`) sitting at `q1`. That includes patterns where `^` appears mid-track, like `r"foo\s^bar"`.
When every track fails at the current start position, the Red Heart **revives**: it pays the first tile of that attempt into the tray, so `q1` moves forward one tile (straight across `\n` borders), and everything tries again.

**🖤 Black Heart: tied to the start.**
Any track with `^` or `\A` at `q1`, or any track in a **Sudden Death** arena (`re.match`, `re.fullmatch`).

- **Without `re.MULTILINE`** (or with `\A`, or in Sudden Death): one Black Heart per track for the whole belt. If all tracks fail at Tile #1 and no Red Heart is present, every Black Heart **shatters** and the result is `None`.
- **With `re.MULTILINE` and `^` at `q1`:** the belt splits at every `\n` into **Sub-Belts**, and each track gets one Black Heart per Sub-Belt. When an attempt that started at a Sub-Belt's first tile fails, wherever the crash happens (even several lines later), all its tolls are refunded, and the rest of that starting Sub-Belt, up to and including its `\n`, is discarded into the tray. The next Sub-Belt's first tile steps up to `q1` with a fresh Black Heart.
- **Last Sub-Belt clause:** if the failed Sub-Belt was the last line (no `\n` after it), there is nothing left to try, and the result is `None`.

**Mixed HUD** (for example `r"^\d+|[a-z]+"`): one track has a Black Heart and another a Red Heart. The Red Heart keeps driving the one-tile revive across the belt. Without `re.M`, the Black Heart shatters after Tile #1 and its track sits out from then on. With `re.M`, the Black Heart sits out mid-line positions and rejoins at the start of each Sub-Belt.

```python
re.search(r"^\d+|[a-z]+", "x12 ab").group()  # 'x' — the ^\d+ track only gets Tile #1;
                                             #       the Red track wins there with 'x'.
```

| Setup | `re.MULTILINE` off | `re.MULTILINE` on | When every track fails |
|---|---|---|---|
| Single Red Heart (no `^`, no `\|`) | 1 Red Heart | 1 Red Heart (slides across `\n`) | Pay 1 tile into the tray, try again |
| Parallel Red Hearts (`cat\|dog`) | 1 Red Heart per track | 1 Red Heart per track | All tracks try left to right; if all fail, pay 1 tile |
| Black Hearts (`^` at `q1`) | 1 per track, whole belt | 1 per track **per Sub-Belt** | Off: fail at Tile #1 → `None`. On: refund, discard the rest of the line through `\n` (or `None` on the last line) |
| Strict Start / Sudden Death (`\A`, `match`, `fullmatch`) | 1 per track, whole belt | 1 per track (ignores `re.M`) | Needs an empty tray at Tile #1; no retries |
| Mixed (`^\d+\|[a-z]+`) | 1 Black + 1 Red | 1 Black per Sub-Belt + 1 Red | Red Heart revives across the belt; Black sits out (and, with `re.M`, rejoins at line starts) |

```python
re.search(r"^a\na\nb", "a\na\na\nb", re.M).span()   # (2, 7)
# The attempt from line 1 crashes on line 3, so line 1 is discarded
# and the attempt from line 2 wins.
```

**Under the hood:** a Red Heart is an unanchored search, which tries the pattern at index 0, 1, 2, … until one succeeds. A Black Heart is an anchored match: only index 0 (or, with `re.M` and `^`, only indices right after a `\n`). Discarding the rest of a line is equivalent to trying every mid-line position, because `^` would fail at all of them anyway.

---

## 4. Gates and Curtains: checks that consume nothing

Gates and Curtains are **zero-width**: they check something and either open or stay shut, but they never take a tile. Each is checked exactly where it sits on the track and never re-checked once passed.

### Start Gates `^` and `\A` (check the tray)

- **`\A` — Strict Start Gate:** opens only if the tray is completely empty, i.e. at Tile #1 of the whole belt. It ignores `re.MULTILINE`.
- **`^` — Start Gate:**
  - with `re.MULTILINE` **off**: same as `\A`.
  - with `re.MULTILINE` **on**: opens if the tray is empty **or** its top tile is `\n`. At `q1` this locks the attempt to the start of a line; mid-track (`r"foo\s^bar"`) it checks that the last tile consumed was `\n`.

```python
re.search(r"\Ab", "a\nb", re.M)                    # None — \A never cares about lines
re.search(r"foo\s^bar", "foo\nbar", re.M).group()  # 'foo\nbar'
```

### End Gates `$` and `\Z` (check the belt)

- **`$` — Exit Gate, with a one-`\n` grace allowance.** Without `re.M`, it opens when the belt is empty **or** when only one final `\n` is left. Because `$` takes no tile, that last `\n` stays on the belt, so a `\n` bridge *after* `$` can still take it.
- **`\Z` — Strict End Gate:** opens only when the belt is completely empty. Not even one trailing `\n`. `re.M` has no effect on it.

```python
re.match(r"\d+$", "123\n").group()     # '123'   — grace allowance
re.fullmatch(r"\d+", "123\n")          # None    — fullmatch allows no leftover \n
re.search(r"a$\n", "a\n").group()      # 'a\n'   — $ passes, then \n is still there to take
```

### Line borders in the middle of the belt (`$\n^`)

Without `re.M`, `$` only recognises the very end of the belt (and the single `\n` before it), so `a$\nb` on `"a\nb"` fails, and `\n^` can never pass anywhere. With `re.M`, `$` fires before every `\n` and `^` fires after every `\n`, including the **empty Sub-Belt after a trailing `\n`**:

```python
re.findall(r"^", "a\n", re.M)                 # ['', ''] — two line starts
re.search(r"^x?$", "a\n", re.M).span()        # (2, 2)   — the empty last line
[m.start() for m in re.finditer(r"$", "a\n")] # [1, 2]   — before the \n, and at the end
```

### Word-boundary Curtains `\b` and `\B`

A Curtain looks at the tile on its tray side and the tile on its belt side, and puts each on a team: **Team Word** (`\w`: letters, digits, `_`) or **Team Non-Word** (everything else, including the empty edge of the belt).

- **`\b` — Team-Change Curtain:** opens only where the two teams are **different**.
- **`\B` — Same-Team Curtain:** opens only where both sides are on the **same** team.

```python
re.search(r"\bcat\b", "concat cat").span()  # (7, 10) — inside "concat" both sides of c are word tiles
re.search(r"\Bcat", "concat cat").span()    # (3, 6)
```

**Under the hood:** all six are zero-width assertions. `^`/`$` with `re.M` are line anchors, `\A`/`\Z` are string anchors, and `$`'s grace allowance is Python's "end of string or before a final newline" rule.

---

## 5. Scanners: looking ahead and behind

Scanners are zero-width chambers that check a whole mini-pattern **without moving the feed head or taking any tiles**. Nothing after a scanner can proceed until its scan passes.

### Scout Drones `(?=…)` and `(?!…)` (look at the belt ahead)

- A **Scout Drone** `(?=…)` flies forward over the upcoming tiles from the feed head. It passes if its mini-track would match there.
- A **Hazard Drone** `(?!…)` passes only if its mini-track would **not** match.
- Drones can launch before `^` or `\A`, while the tray is still empty.
- Putting `.*` inside a drone scans the **whole rest of the belt**: `(?=.*\d)` means "somewhere ahead there is a digit".
- **Pods inside drones still capture.** A capturing pod inside a Scout Drone clones what it saw:

```python
re.search(r"(?=(\w+))", "hey").group(1)    # 'hey' — even though the match itself is ''
re.search(r"\d+(?!px)", "12px").group()    # '1'   — Guilt spits the 2 so the hazard is no longer seen
```

### Tray Scanners `(?<=…)` and `(?<!…)` (look at the tray behind)

- A **Tray Scanner** inspects the most recent tiles on top of the tray.
- It only works with **fixed-width** contents: plain bridges, not Confiscators like `*` or `+` (`(?<=a*)` raises `re.error`).
- **Empty-tray rule:** at Tile #1 the tray is empty, so a positive Tray Scanner `(?<=…)` always fails there, unless its own contents are zero-width (like `(?<=\b)`). A negative one `(?<!…)` passes at Tile #1, because an empty tray contains nothing forbidden.

```python
re.search(r"(?<=a)b", "b")             # None — nothing in the tray yet
re.search(r"(?<=\b)a", "a").group()    # 'a'  — the zero-width corner case
```

### Stacking and nesting

Scanners can stand side by side, each scanning from the same feed head: `(?=.*\d)(?=.*[A-Z])` means "contains a digit **and** a capital". They can also be nested: `(?<=(?<!\d)USD )`.

**Under the hood:** lookarounds run a sub-match and then throw away its position (but keep its captures, for positive ones). Python requires lookbehind to be fixed-width because it starts the sub-match exactly *width* characters back.

---

## 6. The Polarity Inverter `\` and custom filters `[…]`

### The Polarity Inverter `\`

A backslash flips the power of the one character to its right:

- **Strips power** from special symbols, so they mean their literal tile: `\.` is a dot, `\+` a plus, `\?` a question mark, `\\` a backslash.
- **Awakens power** in ordinary letters: `\d` any digit, `\w` any word tile (letters, digits, `_`), `\s` any whitespace. The capitals `\D`, `\W`, `\S` are their opposites.

### Whitelists `[…]` and Blacklists `[^…]`

- **Whitelist `[…]`** accepts any **one** tile from the list or range: `[a-zA-Z0-9_]`. Inside the brackets, most special symbols lose their power and are just tiles.
- **Blacklist `[^…]`**: a `^` as the very first character inside flips it to accept any one tile **except** those listed: `[^@]`, `[^\d]`.

### Escapes inside brackets

- `\n` and `\t` mean the same single tile inside or outside brackets. `\t` is an ordinary, powerless whitespace tile.
- Inside brackets, `[\b]` loses its Curtain power and becomes the single **backspace** tile (`\x08`). Use `[^\b]` for "not a backspace".
- `[\B]` is illegal and raises `re.error`.

```python
re.search(r"[\b]", "a\bb").group()     # '\x08'
re.compile(r"[\B]")                    # raises re.error: bad escape \B
```

---

## 7. Pods: grouping, capturing and pocket dimensions

### Pod Forks `(A|B)` and `(?:A|B)`

A `|` **inside** a pod is not a new track. It is a **lane switch** inside the current track: a choice point that Guilt rewinds right to left alongside the Confiscators. It only behaves like top-level tracks when it sits as the very first piece at `q1`.

### DNA Cloning Pods `( … )`

- A pod fuses several pieces into one unit and **clones** the tiles that pass through it into a numbered slot: `group(1)`, `group(2)`, …
- Slots are numbered by the position of each **opening** parenthesis, left to right.
- Outer pods still clone tiles that pass through inner Self-Purging Pods:

```python
re.search(r"((?:Mr|Mrs|Dr)\. (\w+))", "Hi Dr. Who").groups()  # ('Dr. Who', 'Who')
```

- **Inside a loop, only the last occupant stays.** Each lap overwrites the pod:

```python
re.match(r"(a|b)+", "abb").group(1)    # 'b'
```

### Clone-Linked Bridges `\1`, `\2`, `(?P=name)`

A toll bridge whose required tiles come **live** from an earlier pod. If Guilt makes that pod's Confiscator spit tiles, the linked bridge's demand updates too. If the linked pod never ran (it sat in a bypassed lane), the bridge crashes.

```python
re.search(r"(\w)\1", "abccd").group()  # 'cc'
re.search(r"(a)?b\1", "b")             # None — pod 1 never ran
```

### Nicknamed and Self-Purging Pods

- `(?P<name>…)` stamps a readable nickname on a numbered pod: `group("name")` and its number read the same clone.
- `(?:…)` groups pieces **without** cloning and without using a slot number.

### Ruthless Pods `(?>…)` (Python 3.11+)

The pod version of a Ruthless Confiscator. Once the feed head leaves the pod, it **seals shut**: every choice point inside (Confiscators, Bypass Gates, Pod Forks) is frozen. A later crash skips straight past the sealed pod to earlier choice points.

```python
re.search(r"(?>a*)a", "aaa")           # None — a* took every a and can never give one back
re.search(r"(?>a|ab)c", "abc")         # None — the untried lane "ab" is frozen
re.search(r"(?:a|ab)c", "abc").group() # 'abc' — without the seal, Guilt switches lanes
```

### Pocket Dimensions `(?flags:…)` and `(?-flags:…)`

Self-purging chambers that switch **Stadium Mutators** on (`i`, `m`, `s`, `x`, `a`) or off (`-i`, `-m`, `-s`, `-x`) **only inside their walls**. `a` cannot be switched off: `(?-a:…)` raises `re.error`. To capture inside one, nest a pod: `(?s:(.))`.

```python
re.search(r"(?i:a)b", "AB Ab").group() # 'Ab' — only the a is case-blind
```

**Under the hood:** capturing groups record start/end indices and are restored on backtrack. Atomic groups discard their internal backtrack points on exit. Scoped flags change how the pieces inside are compiled.

---

## 8. Arenas: the `re` functions

| Arena | Function | Rules |
|---|---|---|
| **Standard Exploration** | `re.search()` | Uses Red or Black Hearts per track. Tries tracks left to right at each position, revives/advances when all fail, stops at the first win. |
| **Sudden Death Entry** | `re.match()` | Every track gets a Black Heart (an invisible `\A` at `q1`). Dies on the first Tile #1 failure. Leftover tiles at the end are fine. |
| **Sudden Death Total Clear** | `re.fullmatch()` | All Black Hearts **plus** the Strict End Gate `\Z`: no leftover tiles, not even a trailing `\n`. |
| **Multi-Sweep** | `re.findall()`, `re.finditer()`, `re.sub()`, `re.split()` | Keep searching after each win, following the sweep rules below. |

`re.match()` with `$` is **not** the same as `re.fullmatch()`, because `$` still grants the one-`\n` grace allowance:

```python
re.match(r"\d+$", "123\n").group()     # '123'
re.fullmatch(r"\d+", "123\n")          # None
```

### Multi-Sweep rules

- **Normal win (1+ tiles):** the consumed tiles roll into the tray and the next tile steps up to `q1`.
- **Zero-tile win (`""`):** Pod #0 keeps `""`, then the arena immediately checks whether another track (or a longer branch) can win by taking **1 or more tiles at the same spot**, with a one-time ban on another empty win there. Only if nothing can does the arena move one tile forward. That skipped tile is left untouched in `re.sub` / `re.split` output.
- **End-of-belt edge check:** after the last tile, the arena makes one final check on the empty edge of the belt. It wins `""` if a zero-tile win is possible there, or ends cleanly.

```python
re.findall(r"|a", "a")                 # ['', 'a', '']
re.sub(r"|a", "-", "a")                # '---'
re.sub(r"x*", "-", "abc")              # '-a-b-c-'
```

### What each multi-sweep arena returns

- **`re.sub()`** replaces each winning slice. The replacement can weld clones in with `\1`, `\g<name>`, `\g<1>0` (group 1 followed by a literal `0`) and `\g<0>`.
- **`re.split()`** cuts at each win. With no cuts it returns `[original_string]`. Pods in the pattern add their clones to the result.
- **`re.findall()`** returns the numbered pods' clones if the pattern has any (a tuple per match with two or more), otherwise the whole match.
- **`re.finditer()`** yields one `Match` object per win.

**Under the hood:** this is Python 3.7+'s empty-match rule. After an empty match at position *p*, the next search may start at *p* but must not return another empty match there.

---

## 9. Stadium Mutators: flags

Flags apply to the whole level and can be stacked with `|` (for example `re.I | re.M`).

| Flag | Mutator | Effect |
|---|---|---|
| `re.IGNORECASE` (`re.I`) | Colour-blind | Bridges, Confiscators and Clone-Linked Bridges ignore upper/lower case. |
| `re.MULTILINE` (`re.M`) | Sub-Belts | Splits the belt at every `\n` for `^` and `$` checks. `\A` and `\Z` stay tied to the real ends of the belt. |
| `re.DOTALL` (`re.S`) | Night pass | `.` (and `.*`, `.+`) can also take `\n` tiles. |
| `re.VERBOSE` (`re.X`) | Blueprint comments | Unescaped spaces and `#` comments in the pattern are ignored. |
| `re.ASCII` (`re.A`) | ASCII only | `\w`, `\d`, `\s`, `\b` and `\B` only count ASCII characters, not all of Unicode. |

```python
re.search(r"\bé\b", "é", re.A)         # None — é is not a word tile in ASCII mode
```

---

## 10. A full walkthrough

`re.search(r"a*ab", "aaab")`: the track is **`a*` (Confiscator) → `a` (bridge) → `b` (bridge) → WIN**.

| Step | What happens | Tray | Belt |
|---|---|---|---|
| 1 | The belt rolls Tile #1 to `q1`. The Red Heart is in play. | | `a a a b` |
| 2 | `a*` greedily grabs all three `a` tiles. | `a a a` | `b` |
| 3 | Bridge `a` needs an `a`, but the next tile is `b`. **CRASH.** | `a a a` | `b` |
| 4 | **Guilt** rewinds right to left. The newest choice point is `a*`; it spits one `a` back. | `a a` | `a b` |
| 5 | Bridge `a` takes the returned `a`. | `a a a` | `b` |
| 6 | Bridge `b` takes `b`. **WIN.** | `a a a b` | |

Result: `'aaab'`. Guilt never had to go further back, and the Red Heart never had to pay a tile.

---

## 11. The verification suite

Every tricky rule above is backed by a CPython assertion. Run this file with Python 3.11+; it prints nothing if every rule holds.

```python
import re

# Tracks: position first, track second
assert re.search(r"b|a", "ab").group() == "a"

# Bypass Gate under Guilt
assert re.search(r"a?ab", "ab").group() == "ab"

# Pod Fork Guilt vs. parallel tracks
assert re.search(r"(a*)(ab|b)", "aab").groups() == ("aa", "b")
assert re.search(r"(a*)ab|(a*)b", "aab").groups() == ("a", None)

# Ruthless Pods (3.11+)
assert re.search(r"(?>a*)a", "aaa") is None
assert re.search(r"(?>a|ab)c", "abc") is None

# Sub-Belt crash recovery and the empty last line
assert re.search(r"^a\na\nb", "a\na\na\nb", re.M).span() == (2, 7)
assert re.findall(r"^", "a\n", re.M) == ["", ""]
assert re.search(r"^x?$", "a\n", re.M).span() == (2, 2)

# \A ignores re.MULTILINE
assert re.search(r"\Ab", "a\nb", re.M) is None

# $ and its one-\n grace allowance
assert re.match(r"\d+$", "123\n").group() == "123"
assert re.fullmatch(r"\d+", "123\n") is None
assert re.search(r"a$\n", "a\n").group() == "a\n"
assert [m.start() for m in re.finditer(r"$", "a\n")] == [1, 2]

# Zero-tile wins in multi-sweep arenas
assert re.findall(r"|a", "a") == ["", "a", ""]
assert re.sub(r"|a", "-", "a") == "---"

# Tray Scanner: empty tray and the zero-width exception
assert re.search(r"(?<=a)b", "b") is None
assert re.search(r"(?<=\b)a", "a").group() == "a"

# Pods inside Scout Drones still capture
assert re.search(r"(?=(\w+))", "hey").group(1) == "hey"

# [\b] is a backspace tile; [\B] is illegal
assert re.search(r"[\b]", "a\bb").group() == "\x08"
for bad in (r"[\B]", r"(?-a:\w)"):
    try:
        re.compile(bad)
        raise AssertionError(f"{bad} should raise re.error")
    except re.error:
        pass

# re.ASCII also changes \b
assert re.search(r"\bé\b", "é", re.A) is None
```

---

*Regex Game World Rulebook v17 by Abdulsalam Bello (Nox). Verified against CPython 3.11+.*
