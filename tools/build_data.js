// Regenerates data/levels.js from data/levels.json so the game also works when index.html
// is opened straight from disk (file:// pages cannot fetch JSON).   node tools/build_data.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const json = fs.readFileSync(path.join(root, "data/levels.json"), "utf8");
JSON.parse(json);
fs.writeFileSync(path.join(root, "data/levels.js"), "// Generated from data/levels.json by tools/build_data.js — edit the JSON, not this file.\nwindow.LEVEL_DATA = " + json.trim() + ";\n");
console.log("data/levels.js written");
