"""Generate differential test cases for the Regex Game World engine.
Run with CPython 3.11+:  python make_cases.py 5000 > cases.json
Each case: call, pattern, string, flags, repl (sub only), expected (Python repr, or "error")."""
import json, random, re, sys

assert sys.version_info >= (3, 11), "needs Python 3.11+ for atomic groups and possessive quantifiers"
random.seed(2026)
ATOMS = ["a", "b", ".", "\\n", "[ab]", "[^a]", "\\w", "\\W", "\\d", "\\s"]
ZERO = ["^", "$", "\\A", "\\Z", "\\b", "\\B"]
QUANT = ["*", "+", "?", "*?", "+?", "??", "*+", "++", "?+", "{2}", "{1,2}", "{0,2}?"]

def piece(depth):
    r = random.random()
    if depth < 2 and r < 0.25:
        inner = pattern(depth + 1)
        kind = random.choice(["(%s)", "(?:%s)", "(?>%s)", "(?=%s)", "(?!%s)", "(%s|%s)"])
        return kind % ((inner, pattern(depth + 1)) if kind.count("%s") == 2 else inner)
    if depth < 2 and r < 0.32:
        return random.choice(["(?<=a)", "(?<!b)", "(?<=\\w)", "(?<!\\n)"])
    if r < 0.42:
        return random.choice(ZERO)
    atom = random.choice(ATOMS)
    return atom + (random.choice(QUANT) if random.random() < 0.4 else "")

def pattern(depth=0):
    p = "".join(piece(depth) for _ in range(random.randint(1, 3)))
    return p + "|" + pattern(depth + 1) if depth == 0 and random.random() < 0.2 else p

def string():
    return "".join(random.choice("ab\n1 ") for _ in range(random.randint(0, 6)))

FLAGS = [0, re.M, re.S, re.I, re.M | re.S]
def run(call, p, s, fl, repl):
    f = getattr(re, call)
    if call == "sub":
        return repr(f(p, repl, s, flags=fl))
    if call == "split":
        return repr(f(p, s, flags=fl))
    if call == "finditer":
        return repr([(m.span(), m.groups()) for m in f(p, s, fl)])
    if call in ("search", "match", "fullmatch"):
        m = f(p, s, fl)
        return repr(None if m is None else (m.span(), m.groups()))
    return repr(f(p, s, fl))

cases = []
n = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
while len(cases) < n:
    p, s, fl = pattern(), string(), random.choice(FLAGS)
    call = random.choice(["search", "match", "fullmatch", "findall", "finditer", "sub", "split"])
    repl = "-" if call == "sub" else None
    try:
        expected = run(call, p, s, fl, repl)
    except re.error:
        expected = "error"
    flag_names = [name for name, v in (("re.M", re.M), ("re.S", re.S), ("re.I", re.I)) if fl & v]
    cases.append(dict(call=call, pattern=p, string=s, flags=flag_names, repl=repl, expected=expected))
json.dump(cases, sys.stdout, indent=0, ensure_ascii=False)
