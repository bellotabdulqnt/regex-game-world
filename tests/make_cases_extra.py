"""Harder differential cases: quantified groups, backreferences, named pods, scoped flags,
sub templates and error patterns. Run with CPython 3.11+:
    python make_cases_extra.py 6000 > cases_extra.json"""
import json, random, re, sys

assert sys.version_info >= (3, 11)
random.seed(7)
ATOMS = ["a", "b", ".", "\\n", "[ab]", "[^a]", "\\w", "\\W", "\\d", "\\s", "[a-c]", "\\.", "A"]
ZERO = ["^", "$", "\\A", "\\Z", "\\b", "\\B"]
QUANT = ["*", "+", "?", "*?", "+?", "??", "*+", "++", "?+", "{2}", "{1,2}", "{0,2}?", "{,2}", "{2,}", "{1,2}+"]
gcount = 0

def piece(depth):
    global gcount
    r = random.random()
    if depth < 3 and r < 0.30:
        inner = pattern(depth + 1)
        kind = random.choice(["(%s)", "(?:%s)", "(?>%s)", "(?=%s)", "(?!%s)", "(%s|%s)", "(?:%s|%s)", "(?P<n%d>%s)", "(?i:%s)", "(?s:%s)", "(?-i:%s)"])
        if kind.startswith("(?P<"):
            gcount += 1
            body = kind % (gcount, inner)
        else:
            body = kind % ((inner, pattern(depth + 1)) if kind.count("%s") == 2 else inner)
        if random.random() < 0.45:
            body += random.choice(QUANT)
        return body
    if r < 0.36:
        return random.choice(["(?<=a)", "(?<!b)", "(?<=\\w)", "(?<!\\n)", "(?<=ab)", "(?<=a|b)", "(?<!(a))"])
    if r < 0.42:
        return random.choice(["\\1", "\\2", "(?P=n1)"])
    if r < 0.50:
        return random.choice(ZERO)
    atom = random.choice(ATOMS)
    return atom + (random.choice(QUANT) if random.random() < 0.4 else "")

def pattern(depth=0):
    p = "".join(piece(depth) for _ in range(random.randint(1, 3)))
    return p + "|" + pattern(depth + 1) if depth == 0 and random.random() < 0.2 else p

def string():
    return "".join(random.choice("abAB\n1 .") for _ in range(random.randint(0, 7)))

FLAGS = [0, re.M, re.S, re.I, re.M | re.S, re.I | re.M]
REPLS = ["-", "<\\g<0>>", "[\\1]", "\\n", "x\\\\y"]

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
n = int(sys.argv[1]) if len(sys.argv) > 1 else 6000
while len(cases) < n:
    gcount = 0
    prefix = random.choice(["", "", "", "(?i)", "(?m)"])
    p, s, fl = prefix + pattern(), string(), random.choice(FLAGS)
    call = random.choice(["search", "match", "fullmatch", "findall", "finditer", "sub", "split"])
    repl = random.choice(REPLS) if call == "sub" else None
    try:
        expected = run(call, p, s, fl, repl)
    except re.error:
        expected = "error"
    except RecursionError:
        continue
    flag_names = [name for name, v in (("re.M", re.M), ("re.S", re.S), ("re.I", re.I)) if fl & v]
    cases.append(dict(call=call, pattern=p, string=s, flags=flag_names, repl=repl, expected=expected))
json.dump(cases, sys.stdout, indent=0, ensure_ascii=False)
