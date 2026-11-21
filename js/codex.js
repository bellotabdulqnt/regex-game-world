// Regex Game World — the Code Map.
// Every piece of regex syntax in the game, its character, what it does, and a tiny example,
// plus a plain-English description of any parsed node for the live map of the current arena.
const Codex = (() => {
  const W = { 1: "Belt & Toll Bridges", 2: "Confiscators", 3: "Hearts & Forks", 4: "Guards & Curtains", 5: "Scanners", 6: "Pods & Clones", 7: "Ruthless Pods & Pocket Dimensions", 8: "Multi-Sweep Arenas" };
  // [code, character, world, meaning, example pattern, example string, call]
  const ATLAS = [
    ["a", "Toll Keeper", 1, "Matches exactly this one tile.", "cat", "concatenate", "search"],
    [".", "Masked Keeper", 1, "Any single tile except \\n (with re.S it wears a night pass and accepts \\n too).", "c.t", "cut cot", "search"],
    ["\\d", "Digit Badge Keeper", 1, "One digit tile 0-9 (any Unicode decimal digit).", "[aeiou]\\d", "x9 a7", "search"],
    ["\\w", "Word Badge Keeper", 1, "One word tile: a letter, a digit or _.", "\\w\\W\\w", "a-b c_d", "search"],
    ["\\s", "Space Badge Keeper", 1, "One whitespace tile: space, \\t, \\n, \\r, \\f, \\v.", "a\\sb", "a b", "search"],
    ["\\D \\W \\S", "Crossed-Badge Keepers", 1, "Capital badges are the opposite team: anything that is NOT a digit / word / space tile.", "\\D+", "42abc", "search"],
    ["[abc]", "Bouncer (guest list)", 1, "One tile that is on the guest list. Ranges like a-z are allowed.", "[aeiou]", "xyz oak", "search"],
    ["[^abc]", "Bouncer (ban list)", 1, "One tile that is NOT on the ban list.", "[^aeiou ]+", "a big oak", "search"],
    ["\\.", "Polarity Inverter", 1, "A backslash strips a special tile of its power: \\. is a plain dot.", "\\d\\.\\d", "3x4 5.6", "search"],
    ["\\n \\t", "Special-tile Keepers", 1, "Newline and tab tiles, drawn as ↵ and ⇥ on the crates.", "a\\nb", "a\nb", "search"],
    ["*", "The Hoarder", 2, "Grabs as many tiles as it can (0 or more), then spits them back one by one under Guilt.", "<.*>", "<a><b>", "search"],
    ["+", "Hoarder with a Stamp", 2, "Like * but must take at least one tile.", "a+b", "caaab", "search"],
    ["?", "Bypass Gate", 2, "Takes one tile if it can, or none.", "a?ab", "ab", "search"],
    ["{n} {m,n} {m,} {,n}", "The Counter", 2, "Exactly n tiles, or between m and n.", "a{2,3}", "aaaa", "search"],
    ["*? +? ?? {m,n}?", "Cautious Hoarder", 2, "Lazy: takes the minimum first, and one more only when Guilt asks.", "<.*?>", "<a><b>", "search"],
    ["*+ ++ ?+ {m,n}+", "Ruthless Hoarder", 2, "Possessive: grabs everything and never gives a tile back.", "x*+x", "xxx", "search"],
    ["Guilt", "Guilt (backtracking)", 2, "When a later piece crashes, Guilt rewinds right to left to the newest piece that still has a choice.", "a*ab", "aaab", "search"],
    ["search", "Red Heart arena", 3, "re.search tries every start position: when an attempt fails, the Red Heart pays the front tile into the tray and tries again.", "a+b", "caaab", "search"],
    ["a|b", "Switch Operator (lanes)", 3, "Tries lane 1, then lane 2... The first lane to win at the earliest position wins.", "cat|dog", "hotdog cat", "search"],
    ["(a|b)", "Pod Fork", 3, "Lanes inside a pod: the fork is a choice point Guilt can come back to.", "(a|ab)(c|bcd)", "abcd", "search"],
    ["match", "Black Heart arena", 4, "re.match only tries tile #1. If that fails, the Black Heart shatters.", "\\d+", "42abc", "match"],
    ["fullmatch", "Total Clear", 4, "re.fullmatch also demands that no tile is left on the belt.", "\\d+", "123\n", "fullmatch"],
    ["^", "Start Gate", 4, "Opens only when the tray is empty (or, with re.M, when the tray's top tile is \\n).", "^b", "a\nb", "search"],
    ["$", "Doorman", 4, "Opens at the end of the belt, or just before one final \\n (the grace allowance). With re.M also before any \\n.", "\\d+$", "123\n", "search"],
    ["\\A", "Sealed Start Gate", 4, "Like ^ but ignores re.M: only ever at the very start.", "\\Ab", "a\nb", "search"],
    ["\\Z", "Strict Doorman", 4, "Only at the very end — no grace allowance.", "a\\Z", "a\n", "search"],
    ["\\b", "Scanning Curtain", 4, "Opens where a word tile meets a non-word tile (or the belt edge). Consumes nothing.", "\\bcat\\b", "concat cat", "search"],
    ["\\B", "Same-Team Curtain", 4, "Opens only between two tiles of the same team.", "\\Bcat", "concat cat", "search"],
    ["(?=...)", "Scout Drone", 5, "Flies ahead and checks the pattern is there, without moving the feed head.", "\\d(?=px)", "5em 7px", "search"],
    ["(?!...)", "Hazard Drone", 5, "Passes only if the pattern is NOT ahead.", "\\d+(?!px)", "12px", "search"],
    ["(?<=...)", "Tray Scanner", 5, "Looks back into the tray for the pattern (fixed width only).", "(?<=\\$)\\d+", "€5 $30", "search"],
    ["(?<!...)", "Ban Scanner", 5, "Passes only if the pattern is NOT just behind.", "(?<!b)a", "ba ca", "search"],
    ["(...)", "DNA Pod", 6, "Clones the tiles it matches into a numbered group: .group(1), .groups().", "(\\w+)@(\\w+)", "me@site", "search"],
    ["(?:...)", "Self-Purging Pod", 6, "Groups pieces (for a Hoarder or lanes) but keeps no clone.", "(?:ab)+", "ababx", "search"],
    ["(?P<name>...)", "Nicknamed Pod", 6, "A DNA pod you can also read by name: .group('name').", "(?P<y>\\d{4})-(?P<m>\\d\\d)", "on 2026-11", "search"],
    ["\\1 (?P=name)", "Clone-Linked Bridge", 6, "Demands an exact copy of what pod 1 cloned. Crashes if the pod never ran.", "(\\w)\\1", "abccd", "search"],
    ["(...)+", "Lap Hoarder", 6, "A Hoarder that repeats a whole pod. Each lap overwrites the clone; only the last lap stays.", "(a|b)+", "abb", "match"],
    ["(?>...)", "Ruthless Pod", 7, "Once exited, the vault slams shut: Guilt cannot change any choice inside.", "(?>a*)a", "aaa", "search"],
    ["(?i:...) (?-i:...)", "Mutator Pocket", 7, "Switches a flag on or off for just the pieces inside.", "(?i:a)b", "AB Ab", "search"],
    ["(?i) (?m) (?s)", "Global Mutators", 7, "Flags at the very start of the pattern apply everywhere.", "(?i)cat", "CAT", "search"],
    ["re.I", "Colour-blind flag", 7, "Upper and lower case tiles count as the same.", "cat", "CAT", "search"],
    ["re.M", "Sub-Belt flag", 4, "^ and $ also work at every line start / line end.", "^b", "a\nb", "search"],
    ["re.S", "Night-pass flag", 1, "The Masked Keeper . also accepts \\n.", "a.b", "a\nb", "search"],
    ["findall", "Sweeper Cart", 8, "Keeps searching after each win and collects every match (or clones).", "\\d+", "a1b22c333", "findall"],
    ["finditer", "Exit Chests", 8, "Like findall but hands back match objects with spans.", "$", "a\n", "finditer"],
    ["split", "Cut Zones", 8, "Every win is cut out; the pieces between are kept. Pods add the cut tiles.", "\\s*,\\s*", "a , b,c", "split"],
    ["sub", "Welding", 8, "Every win is replaced by the template; \\1 and \\g<name> weld clones in.", "(\\w+)@(\\w+)", "me@site", "sub"],
  ];

  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const qText = nd => {
    const many = nd.max === Infinity ? `${nd.min} or more` : nd.min === nd.max ? `exactly ${nd.min}` : `${nd.min} to ${nd.max}`;
    const mode = nd.mode === "lazy" ? "lazy: as few as possible first" : nd.mode === "possessive" ? "possessive: never gives back" : "greedy: as many as possible first";
    return `${many} (${mode})`;
  };
  function describe(nd) {
    switch (nd.t) {
      case "leaf":
        if (nd.kind === "any") return nd.dotall ? "Any single tile, \\n included (night pass)." : "Any single tile except \\n.";
        if (nd.kind === "cls") return `One ${{ d: "digit", D: "non-digit", w: "word", W: "non-word", s: "whitespace", S: "non-whitespace" }[nd.cls]} tile.`;
        if (nd.kind === "set") return nd.neg ? `One tile that is not in ${nd.label.slice(2, -1)}.` : `One tile from ${nd.label.slice(1, -1)}.`;
        return `Exactly the tile ${Engine.pyrepr(nd.ch)}${nd.ci ? " (any case)" : ""}.`;
      case "anchor": return { "^": nd.ml ? "Start of the belt or of any line (re.M)." : "Start of the belt.", "$": nd.ml ? "End of the belt or of any line (re.M)." : "End of the belt, or just before a final \\n.", A: "Very start of the belt only.", Z: "Very end of the belt only.", b: "A word / non-word boundary.", B: "Not a word boundary." }[nd.kind];
      case "rep": return `Repeats ${nd.child.token}: ${qText(nd)}.`;
      case "group": return `Captures group ${nd.idx}${nd.gname ? ` (name '${nd.gname}')` : ""}.`;
      case "nc": return nd.mut ? `Flags ${nd.flagLabel} inside only.` : "Groups without capturing.";
      case "atomic": return "Atomic group: no backtracking into it once exited.";
      case "look": return `${nd.neg ? "Negative" : "Positive"} look${nd.behind ? "behind" : "ahead"}: ${nd.neg ? "must not" : "must"} see ${nd.child.token} ${nd.behind ? "just behind" : "ahead"}; consumes nothing.`;
      case "alt": return `Tries ${plural(nd.lanes.length, "lane")} in order: ${nd.lanes.map(l => l.token || "(empty)").join("  |  ")}.`;
      case "backref": return `An exact copy of group ${nd.idx}'s clone.`;
      case "seq": return "A row of pieces, read left to right.";
    }
    return "";
  }
  function atlasWorldOf(code) { const e = ATLAS.find(a => a[0] === code); return e ? e[2] : 0; }

  return { W, ATLAS, describe, atlasWorldOf };
})();
