// Part of `npm run cf:build`, after OpenNext: takes out of the Worker what is in it twice or never runs. It changes the finished
// .open-next/server-functions/default/handler.mjs and no library, so an upgrade of Next.js or OpenNext starts from their own files again.
// Each step checks what it relies on. When that is no longer so, the step is left out with a warning and the build goes on: the Worker gets
// bigger, nothing else, and `npm run cf:size` says whether it still fits. See "The size of the Worker" in DEPLOY.md.
import { deepStrictEqual } from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const HANDLER = ".open-next/server-functions/default/handler.mjs";
const NAMES = ".open-next/chunk-names.json";
const NEXT = "node_modules/next/dist/";
const RUNTIME = "server/chunks/[turbopack]_runtime.js", RUNTIME_SSR = "server/chunks/ssr/[turbopack]_runtime.js";

const need = (ok, what) => { if (!ok) throw new Error(`scripts/slim-worker.mjs: ${what}. Next.js or OpenNext has changed: see the top of that file.`); };
const count = (text, part) => text.split(part).length - 1;

/** The bundle with its modules by path. Changes are collected and made at once, so that every step reads the same text. */
export function open(code) {
  const file = ts.createSourceFile("handler.mjs", code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const modules = new Map(), edits = [], shared = [];
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer: call } of statement.declarationList.declarations) {
      // var require_x = __commonJS({ "path"(exports, module) { ... } })
      if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== "__commonJS") continue;
      const fn = call.arguments[0].properties[0];
      modules.set(fn.name.text.replace(/^.*?\.open-next\/server-functions\/default\//, ""), {
        variable: name.text, node: fn, body: fn.body, params: fn.parameters.map((p) => p.name.text), wrapped: code.slice(call.getStart(file), call.end),
      });
    }
  }
  const textOf = (node) => code.slice(node.getStart(file), node.end);
  return {
    code, file, modules, textOf,
    module(path) {
      const found = modules.get(path);
      need(found, `${path} is not in the bundle`);
      return found;
    },
    replace: (node, text) => edits.push([node.getStart(file), node.end, text]),
    /** Goes to the top, after the imports. */
    share: (text) => shared.push(text),
    /** One step, or nothing of it. Gives back the error that stopped it. */
    attempt(step) {
      const had = [edits.length, shared.length];
      try { step(this); return null; } catch (error) { [edits.length, shared.length] = had; return error; }
    },
    done() {
      const first = file.statements.find((s) => !ts.isImportDeclaration(s)).getStart(file);
      let out = "", at = 0;
      for (const [start, end, text] of [...edits, [first, first, shared.map((s) => `${s}\n`).join("")]].sort((a, b) => a[0] - b[0])) {
        need(start >= at, "two steps want to change the same place");
        out += code.slice(at, start) + text;
        at = end;
      }
      return out + code.slice(at);
    },
  };
}

const walk = (node, visit) => { visit(node); ts.forEachChild(node, (child) => walk(child, visit)); };

/**
 * Code that this app never runs, replaced by an error with its name. Each entry says where it is asked for, and that place is checked:
 * asked for in any other way, the build stops.
 */
export function unused(b) {
  const { code } = b;
  const leaveOut = (path, uses) => {
    const { variable, body } = b.module(path);
    need(count(code, `${variable}()`) === uses, `${path} is used in another place than before`);
    b.replace(body, `{throw new Error(${JSON.stringify(`${path} is left out of the Worker: scripts/slim-worker.mjs`)})}`);
  };
  // Reads the signed data of the old Preview Mode, once a visitor's cookie has shown the secret of this build, which nothing hands out.
  // The page and the route runtime each ask for it inside try, and treat an error as "no preview".
  const jwt = "next/dist/compiled/fast-jwt";
  leaveOut("node_modules/next/dist/compiled/fast-jwt/index.js", count(code, `"${jwt}"(`));
  need(count(code, `"${jwt}"`) === count(code, `"${jwt}"(`) + [...code.matchAll(/try\s*\{\s*let\s*\{\s*createVerifier:\s*\w+\s*\}\s*=\s*\w+\("next\/dist\/compiled\/fast-jwt"\)/g)].length, "fast-jwt is used for more than Preview Mode");
  // `next dev --experimental-test-proxy`: every place that asks for it looks at that switch first.
  const TEST = `${NEXT}experimental/testmode/`, proxy = b.module(`${TEST}server.js`).variable;
  const switched = [...code.matchAll(new RegExp(`\\.experimentalTestProxy\\)\\s*\\{[^{}]*\\{[^{}]*\\}\\s*=\\s*${proxy}\\(\\)`, "g"))].length;
  need(switched > 0, "the test proxy is switched on in another way");
  leaveOut(`${TEST}server.js`, switched);
  leaveOut(`${TEST}httpget.js`, 1);
  leaveOut(`${NEXT}compiled/@mswjs/interceptors/ClientRequest/index.js`, 1);
}

/** Every token of a node, as [kind, text]. */
function tokens(b, node) {
  const list = [];
  walk(node, (n) => { if (n.getChildCount?.(b.file) === 0 || ts.isLiteralExpression(n) || ts.isIdentifier(n)) list.push(n); else list.push(n.kind); });
  return list;
}

/** Turbopack's loader is there for pages and once more for route handlers. The code is one; each still runs it for itself, with its own modules. */
export function runtime(b) {
  const one = b.module(`.next/${RUNTIME}`), two = b.module(`.next/${RUNTIME_SSR}`);
  const a = tokens(b, one.body), z = tokens(b, two.body);
  need(a.length === z.length, "the two loaders differ");
  const values = [], names = new Map(), back = new Map();
  a.forEach((x, i) => {
    const y = z[i];
    if (typeof x === "number" || typeof y === "number") return need(x === y, "the two loaders differ");
    need(x.kind === y.kind, "the two loaders differ");
    if (ts.isIdentifier(x)) {
      // esbuild numbers a name when it is taken: the same name for the same thing, all the way through.
      need((names.get(x.text) ?? y.text) === y.text && (back.get(y.text) ?? x.text) === x.text, "the two loaders differ");
      names.set(x.text, y.text); back.set(y.text, x.text);
    } else if (b.textOf(x) !== b.textOf(y)) {
      need(ts.isStringLiteral(x) && ts.isStringLiteral(y), "the two loaders differ");
      values.push([x, y]);
    }
  });
  const own = (module) => { const set = new Set(module.params); walk(module.body, (n) => { if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isFunctionDeclaration(n) || ts.isBindingElement(n) || ts.isClassDeclaration(n) || ts.isFunctionExpression(n)) && n.name && ts.isIdentifier(n.name)) set.add(n.name.text); }); return set; };
  const ownA = own(one), ownZ = own(two);
  for (const [x, y] of names) need(x === y || (ownA.has(x) && ownZ.has(y)), "the two loaders use different things");
  need(one.params.join() === two.params.join() && one.params.length > 0, "the loaders start in another way");
  need(values.length > 0 && values.length < 6, `the two loaders differ in ${values.length} texts`);
  let body = "", at = one.body.getStart(b.file);
  values.forEach(([x], i) => { body += b.code.slice(at, x.getStart(b.file)) + `$own${i}`; at = x.end; });
  body += b.code.slice(at, one.body.end);
  b.share(`function $loader(${[...one.params, ...values.map((_, i) => `$own${i}`)].join()})${body}`);
  [one, two].forEach((m, i) => b.replace(m.body, `{$loader(${[...m.params, ...values.map((v) => b.textOf(v[i]))].join()})}`));
}

/** Whether this code names `module`, `exports` or `arguments` of the function around it. */
function reaches(node, inside = false) {
  if (ts.isIdentifier(node)) return node.text === "module" || node.text === "exports" || (node.text === "arguments" && !inside);
  if (ts.isPropertyAccessExpression(node)) return reaches(node.expression, inside);
  if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) return reaches(node.initializer, inside);
  const own = inside || (ts.isFunctionLike(node) && !ts.isArrowFunction(node));
  return Boolean(ts.forEachChild(node, (child) => reaches(child, own) || undefined));
}

/**
 * A file that pages, components on the server and route handlers all use is in the bundle of each, with other numbers for the modules it
 * imports. Here it is once: as it is, or as a function of those numbers.
 */
export function twice(b) {
  const groups = new Map();
  const take = (factory) => {
    if (factory.end - factory.pos < 200 || reaches(factory)) return;
    const numbers = [];
    walk(factory, (n) => { if (ts.isCallExpression(n)) for (const arg of n.arguments) if (ts.isNumericLiteral(arg)) numbers.push(arg); });
    numbers.sort((x, y) => x.pos - y.pos);
    let key = "", at = factory.getStart(b.file);
    for (const n of numbers) { key += `${b.code.slice(at, n.getStart(b.file))}#`; at = n.end; }
    key += b.code.slice(at, factory.end);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ factory, numbers });
  };
  // [number, (a, b, c) => { ... }, number, ...], and among them groups of the same kind: (() => { "use strict"; return [ ... ] })()
  const list = (array) => {
    for (const item of array.elements) {
      if (ts.isArrowFunction(item)) { take(item); continue; }
      const group = ts.isCallExpression(item) && ts.isParenthesizedExpression(item.expression) && item.expression.expression;
      if (!group || !ts.isArrowFunction(group) || !ts.isBlock(group.body)) continue;
      const [last, ...before] = [...group.body.statements].reverse();
      if (ts.isReturnStatement(last) && last.expression && ts.isArrayLiteralExpression(last.expression) && before.every((s) => ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression))) list(last.expression);
    }
  };
  for (const [path, { body }] of b.modules) {
    if (!path.startsWith(".next/server/chunks/")) continue;
    for (const statement of body.statements) {
      const exported = ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) && statement.expression.right;
      if (exported && ts.isArrayLiteralExpression(exported)) list(exported);
    }
  }
  let made = 0;
  for (const same of groups.values()) {
    if (same.length < 2) continue;
    const texts = same.map(({ numbers }) => numbers.map((n) => b.textOf(n)));
    const other = texts[0].map((_, i) => texts.some((t) => t[i] !== texts[0][i]));
    const params = [...new Set(other.flatMap((is, i) => is ? [texts.map((t) => t[i]).join()] : []))]; // the same pair of numbers is one parameter
    const { factory, numbers } = same[0];
    let text = "", at = factory.getStart(b.file);
    numbers.forEach((n, i) => {
      if (!other[i]) return;
      text += `${b.code.slice(at, n.getStart(b.file))}$${params.indexOf(texts.map((t) => t[i]).join())}`;
      at = n.end;
    });
    text += b.code.slice(at, factory.end);
    walk(factory, (n) => need(!ts.isIdentifier(n) || !/^\$(same)?\d+$/.test(n.text), "a name of ours is taken"));
    const name = `$same${made++}`;
    b.share(`var ${name}=${params.length ? `(${params.map((_, i) => `$${i}`).join()})=>` : ""}${text};`);
    same.forEach((copy, i) => b.replace(copy.factory, params.length ? `${name}(${params.map((p) => p.split(",")[i]).join()})` : name));
  }
  need(made > 0, "no module is there twice: has the shape of the chunks changed?");
  return made;
}

/** Runs one module of the bundle by itself. `extra`: what it finds around it. */
function run(wrapped, extra) {
  const exports = {};
  const names = Object.keys(extra);
  const [start] = Object.values(new Function("__commonJS", "require", ...names, `return ${wrapped}`)((m) => m, createRequire(import.meta.url), ...names.map((n) => extra[n])));
  start(exports, { exports });
  return exports;
}

const MAPS = ["clientModules", "ssrModuleMapping", "rscModuleMapping"];
const PARTS = ["moduleLoading", ...MAPS, "edgeSSRModuleMapping", "edgeRscModuleMapping", "entryCSSFiles", "entryJSFiles"];

/** Every page's manifest in one table: names of files, lists of them, the client modules [path, number, number for HTML, number on the server]. */
export function pack(manifests) {
  const index = () => { const seen = new Map(); return { list: () => [...seen.keys()], of: (x) => { if (!seen.has(x)) seen.set(x, seen.size); return seen.get(x); } }; };
  const files = index(), lists = index(), modules = index();
  const list = (names) => lists.of(JSON.stringify(names.map(files.of)));
  const pages = manifests.map(([path, page, m]) => [path, page,
    Object.entries(m.clientModules).flatMap(([file, c]) => {
      const html = m.ssrModuleMapping[c.id]["*"];
      return [modules.of(JSON.stringify([file, c.id, html.id, m.rscModuleMapping[c.id]["*"].id])), list(c.chunks), list(html.chunks)];
    }),
    Object.entries(m.entryCSSFiles).flatMap(([entry, css]) => [entry, css.map((f) => files.of(f.path))]),
    Object.entries(m.entryJSFiles).flatMap(([entry, js]) => [entry, list(js)])]);
  return { files: files.list(), lists: lists.list().map((l) => JSON.parse(l)), modules: modules.list().map((m) => JSON.parse(m)), pages };
}

/** Goes into the Worker as it is: the manifest of a page out of the table, new each time, as OpenNext makes it. */
export function unpack(table, [, , modules, css, js]) {
  const list = (i) => table.lists[i].map((f) => table.files[f]), one = (id, chunks) => ({ id, name: "*", chunks, async: false });
  const m = { moduleLoading: { prefix: "" }, clientModules: {}, ssrModuleMapping: {}, edgeSSRModuleMapping: {}, rscModuleMapping: {}, edgeRscModuleMapping: {}, entryCSSFiles: {}, entryJSFiles: {} };
  const lists = new Map(), kept = (i) => { if (!lists.has(i)) lists.set(i, list(i)); return lists.get(i); };
  for (let i = 0; i < modules.length; i += 3) {
    const [file, id, html, server] = table.modules[modules[i]];
    m.clientModules[file] = one(id, kept(modules[i + 1]));
    m.ssrModuleMapping[id] = { "*": one(html, kept(modules[i + 2])) };
    m.rscModuleMapping[id] = { "*": one(server, []) };
  }
  for (let i = 0; i < css.length; i += 2) m.entryCSSFiles[css[i]] = css[i + 1].map((f) => ({ path: table.files[f], inlined: false }));
  for (let i = 0; i < js.length; i += 2) m.entryJSFiles[js[i]] = kept(js[i + 1]);
  return m;
}

/** Each page has a list of the app's client modules and their files. They are nearly the same, so here they are one table. */
export function manifests(b) {
  const loader = b.module(`${NEXT}server/load-manifest.external.js`);
  const evaluate = loader.body.statements.find((s) => ts.isFunctionDeclaration(s) && s.name.text === "evalManifest");
  need(evaluate, "the manifests are read in another way");
  const pathsIn = (node) => {
    const paths = [];
    walk(node, (n) => { if (ts.isStringLiteral(n) && /^server\/app\/.+_client-reference-manifest\.js$/.test(n.text)) paths.push(n.text); });
    return paths;
  };
  // if (path.endsWith("server/app/.../page_client-reference-manifest.js")) return { __RSC_MANIFEST: { "/...": ... } };
  const asked = evaluate.parameters[0].name.text;
  const branches = evaluate.body.statements.flatMap((s) => {
    if (!ts.isIfStatement(s)) return [];
    const paths = pathsIn(s.expression), comma = ts.isBinaryExpression(s.expression) && s.expression.operatorToken.kind === ts.SyntaxKind.CommaToken;
    // esbuild puts what stands before the first `if` into it: (path = path.replaceAll(...), path.endsWith(...))
    return paths.length ? [{ s, paths, first: comma ? `${b.textOf(s.expression.left)};` : "" }] : [];
  });
  need(branches.length > 1 && branches.every(({ s }) => !s.elseStatement), "the manifests are not where they were");
  need(pathsIn(evaluate).length === branches.flatMap(({ paths }) => paths).length && branches.every(({ first }, i) => !i || !first), "some manifests are read in another way");
  const around = { require_deep_freeze: () => ({ deepFreeze: (x) => x }) };
  const before = run(loader.wrapped, around);
  const read = (from, path) => {
    const { __RSC_MANIFEST: found, ...rest } = from.evalManifest(`/x/.next/${path}`);
    need(Object.keys(rest).length === 0 && Object.keys(found).length === 1, `the manifest of ${path} has another shape`);
    return Object.entries(found)[0];
  };
  const all = branches.flatMap(({ paths }) => paths).map((path) => {
    const [page, m] = read(before, path);
    need(MAPS.every((k) => m[k]) && Object.keys(m).every((k) => PARTS.includes(k)), `the manifest of ${path} has another shape`);
    return [path, page, m];
  });
  const table = JSON.parse(JSON.stringify(pack(all)));
  for (const [i, [path, , m]] of all.entries()) deepStrictEqual(unpack(table, table.pages[i]), m, `scripts/slim-worker.mjs: the manifest of ${path} does not come back the same`);
  // The branches stand in the order in which OpenNext asks: the first that fits.
  b.share(`var $table;const $unpack=${unpack.toString()};
function $manifest(path){$table??=JSON.parse(${JSON.stringify(JSON.stringify(table))});const page=$table.pages.find((p)=>path.endsWith(p[0]));return page&&{__RSC_MANIFEST:{[page[1]]:(globalThis.__RSC_MANIFEST??={})[page[1]]=$unpack($table,page)}}}`);
  branches.forEach(({ s, first }, i) => b.replace(s, i ? "" : `{${first}const found=$manifest(${asked});if(found)return found}`));
  return all.length;
}

/**
 * The files of the server's code are only names in here, and long ones, thousands of times: "server/chunks/ssr/src_lib_x_0abc._.js" becomes
 * "server/chunks/x7.js". Works on the text after the other steps. `names`: which is which, for whoever reads an error.
 */
export function names(code) {
  const short = new Map(), chunk = /(server\/chunks\/(?:ssr\/)?)([^"'`\\/\n]+)\.js(?=["'`\\])/g;
  const out = code.replace(chunk, (whole, _, name) => {
    if (name === "[turbopack]_runtime") return whole; // it finds its folder by its own path
    if (!short.has(whole)) short.set(whole, `server/chunks/${short.size.toString(36)}.js`);
    return short.get(whole);
  });
  need(short.size > 0, "the chunks have other names");
  // The loader finds a chunk by its name: each must be there.
  const placed = new Set([...out.matchAll(/case\s*"(server\/chunks\/[^"]+)"/g)].map((m) => m[1]));
  for (const [long, name] of short) need(placed.has(name), `${long} has no place in the loader`);
  need(!/["'`]server\/chunks\/[0-9a-z]+\.js["'`]/.test(code), "the chunks have short names already");
  return { code: out, names: Object.fromEntries([...short].map(([long, s]) => [s, long])) };
}

/**
 * wrangler.jsonc has `"keep_names": false`, which gives classes short names. OpenNext knows this one error by its class's name, and answers "not
 * found" to it instead of "something went wrong", so it gets its name written into it. Not about size: without this the build stops.
 */
export function named(code) {
  const start = "NoFallbackError=class extends Error{";
  need(count(code, start) === 1, 'the class NoFallbackError is written differently (or set "keep_names" to true in wrangler.jsonc: 90 KB)');
  return code.replace(start, `${start}static name="NoFallbackError";`);
}

const STEPS = [unused, runtime, twice, manifests];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = open(readFileSync(HANDLER, "utf8"));
  const leftOut = (what, error) => console.warn(`WARNING: "${what}" is left out, so the Worker is bigger than it could be. It works all the same. ${error.message}`);
  for (const step of STEPS) { const error = bundle.attempt(step); if (error) leftOut(step.name, error); }
  let code = named(bundle.done());
  try {
    const short = names(code);
    writeFileSync(NAMES, JSON.stringify(short.names, null, 1));
    code = short.code;
  } catch (error) { leftOut("names", error); }
  writeFileSync(HANDLER, code);
  console.log(`Slimmer Worker: ${Math.round((bundle.code.length - code.length) / 1024).toLocaleString("en")} KB of code taken out.`);
}
