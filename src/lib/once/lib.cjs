/* eslint-disable @typescript-eslint/no-require-imports -- only module.exports can hand on names that are not written out */
// What the pages and route handlers get for the modules in ./shared.ts: everything these export, from the copy that cf-worker.ts brought.
module.exports = require("./take").take("lib");
