// Differential tests: the engine against CPython.
//   node tests/run_tests.js            (levels + cases.json)
const fs = require("fs"), path = require("path");
const Engine = require("../js/engine.js");
const root = path.join(__dirname, "..");
let pass = 0, failN = 0; const fails = [];
const check = (label, got, want) => { if (got === want) pass++; else { failN++; if (fails.length < 40) fails.push(`${label}\n   want ${want}\n   got  ${got}`); } };

// 1. every level answer and option/palette claim
const L = JSON.parse(fs.readFileSync(path.join(root, "data/levels.json"), "utf8"));
for (const r of L.rounds) {
  const opts = { flags: r.flags, repl: r.repl, trace: false };
  if (r.belt_mode === "fixed") {
    const res = Engine.run(r.pattern, r.string, r.call, opts);
    check(`level ${r.id} ${r.pattern} on ${JSON.stringify(r.string)}`, res.error ? "error: " + res.error.message : Engine.viewRepr(res, r.view, r.view_arg), r.answer);
  } else if (r.belt_mode === "options") {
    for (const o of r.belt_options) {
      const res = Engine.run(r.pattern, o.belt, r.call, opts);
      const got = ["search", "match", "fullmatch"].includes(r.call) ? Engine.viewRepr(res, "result") : Engine.viewRepr(res, "result");
      check(`level ${r.id} option ${JSON.stringify(o.belt)}`, got, o.result);
    }
  }
}
for (const b of L.build_levels) {
  const opts = { flags: b.flags || [], trace: false };
  if (b.accept) {
    for (const s of b.accept) check(`build ${b.id} accepts ${s}`, Engine.run(b.reference, s, b.call, opts).value ? "match" : "none", "match");
    for (const s of b.reject) check(`build ${b.id} rejects ${s}`, Engine.run(b.reference, s, b.call, opts).value ? "match" : "none", "none");
  } else check(`build ${b.id} target`, Engine.viewRepr(Engine.run(b.reference, b.string, b.call, opts), "result"), b.target);
}
const levelPass = pass, levelFail = failN;

// 2. random differential cases from tests/make_cases.py
for (const file of ["cases.json", "cases_extra.json"]) {
  const casesFile = path.join(__dirname, file);
  if (!fs.existsSync(casesFile)) continue;
  const cases = JSON.parse(fs.readFileSync(casesFile, "utf8"));
  for (const c of cases) {
    const res = Engine.run(c.pattern, c.string, c.call, { flags: c.flags, repl: c.repl, trace: false });
    const got = res.error ? "error" : Engine.caseRepr(res);
    check(`case ${c.call}(${JSON.stringify(c.pattern)}, ${JSON.stringify(c.string)}, ${c.flags.join("|") || 0})`, got, c.expected);
  }
  // 3. the same cases again with tracing on, to make sure the animator path agrees
  for (const c of cases.slice(0, 1500)) {
    const res = Engine.run(c.pattern, c.string, c.call, { flags: c.flags, repl: c.repl });
    const got = res.error ? "error" : Engine.caseRepr(res);
    check(`traced ${c.call}(${JSON.stringify(c.pattern)}, ${JSON.stringify(c.string)})`, got, c.expected);
  }
}
console.log(`levels: ${levelPass} passed, ${levelFail} failed`);
console.log(`total:  ${pass} passed, ${failN} failed`);
if (fails.length) console.log("\n" + fails.join("\n"));
process.exit(failN ? 1 : 0);
