/* eslint-disable @typescript-eslint/no-require-imports -- only module.exports can hand on names that are not written out */
// The same for the data layer. That one also gives the searches in its own bundle the foreign names and the real words
// (src/lib/data/util.ts), so this does too. Components do without them, on the server as in the browser, so ./lib.cjs does not.
require("../search/all");
module.exports = require("./take").take("lib");
