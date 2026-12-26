import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface Bundle { done(): string; attempt(step: (b: Bundle) => unknown): Error | null }
interface Slim {
  open(code: string): Bundle;
  unused(b: Bundle): void; runtime(b: Bundle): void; twice(b: Bundle): number; manifests(b: Bundle): number;
  names(code: string): { code: string; names: Record<string, string> };
  named(code: string): string;
}
const load = async () => (await import(pathToFileURL("scripts/slim-worker.mjs").href)) as Slim;

const AT = ".open-next/server-functions/default/";
const HEAD = `import {setTimeout} from "node:timers";\nvar __commonJS=(cb,mod)=>function(){return mod||(0,cb[Object.keys(cb)[0]])((mod={exports:{}}).exports,mod),mod.exports};`;
const file = (name: string, path: string, params: string, body: string) => `var ${name}=__commonJS({"${AT}${path}"(${params}){${body}}});`;
/** What the bundle's `say` is, run as it stands. */
const run = (code: string) => new Function(`${code.replace(/^import.*\n/, "")};return say`)() as unknown;
const long = "x".repeat(220);

describe("scripts/slim-worker.mjs", () => {
  const loader = (name: string, folder: string, local: string) =>
    file(name, `.next/server/${folder}[turbopack]_runtime.js`, "exports,module", `var ME="server/${folder}[turbopack]_runtime.js",${local}=new Map;exports.look=k=>[ME,${local}.has(k),${local}.set(k,1).size];`);

  it("the two loaders share their code, not what they remember", async () => {
    const { open, runtime } = await load();
    const code = `${HEAD}${loader("require_a", "chunks/", "seen")}${loader("require_b", "chunks/ssr/", "seen2")}var a=require_a(),b=require_b();var say=[a.look("k"),a.look("k"),b.look("k")];`;
    const b = open(code); runtime(b);
    const slim = b.done();
    expect(slim.split("new Map").length).toBe(2);
    expect(run(slim)).toEqual(run(code));
    expect(run(slim)).toEqual([["server/chunks/[turbopack]_runtime.js", false, 1], ["server/chunks/[turbopack]_runtime.js", true, 1], ["server/chunks/ssr/[turbopack]_runtime.js", false, 1]]);
  });

  it("stops when the loaders do different things", async () => {
    const { open, runtime } = await load();
    const other = loader("require_b", "chunks/ssr/", "seen").replace("new Map", "new Set");
    expect(() => runtime(open(`${HEAD}${loader("require_a", "chunks/", "seen")}${other}`))).toThrow(/loaders/);
  });

  it("a step that finds something else than it knows is left out whole, and the others still count", async () => {
    const { open, runtime } = await load();
    const code = `${HEAD}${loader("require_a", "chunks/", "seen")}${loader("require_b", "chunks/ssr/", "seen2")}var say=[require_a().look("k"),require_b().look("k")];`;
    const only = open(code); runtime(only);
    const b = open(code);
    expect(b.attempt((x) => { runtime(x); throw new Error("no longer so"); })?.message).toBe("no longer so");
    expect(b.done().trim()).toContain("new Map;exports.look");
    expect(b.done().split("new Map").length).toBe(3);
    expect(b.attempt(runtime)).toBeNull();
    expect(b.done()).toBe(only.done());
  });

  it("the same file in several chunks is there once, each with the numbers of its own imports", async () => {
    const { open, twice } = await load();
    const factory = (n: number) => `(a,b,c)=>{b.exports=[a.i(${n}),a.i(7),"${long}".length,a.i(${n})]}`;
    const outside = (n: number) => `(a,b,c)=>{b.exports=[a.i(${n}),module.exports.length,"${long}"]}`;
    const chunk = (name: string, n: number) => file(name, `.next/server/chunks/${name}.js`, "exports,module", `"use strict";module.exports=[(()=>{"use strict";return[${n + 1},${factory(n)}]})(),${n + 2},${outside(n)}]`);
    const use = `var out=[require_a(),require_b()].map(([[id,f],id2,g])=>[f,g].map(h=>{var m={};h({i:x=>x*2},m);return[id,id2,m.exports]}));var say=out;`;
    const code = `${HEAD}${chunk("require_a", 100)}${chunk("require_b", 200)}${use}`;
    const b = open(code);
    expect(twice(b)).toBe(1);
    const slim = b.done();
    expect(slim.split(long).length - 1).toBe(3); // one shared, and the two that read the file around them
    expect(run(slim)).toEqual(run(code));
  });

  it("the pages' manifests come back the same, and an unknown path is answered as before", async () => {
    const { open, manifests } = await load();
    const manifest = (n: number) => JSON.stringify({
      moduleLoading: { prefix: "" },
      clientModules: { "[project]/a.js": { id: 5, name: "*", chunks: ["/_next/static/chunks/a.js", `/_next/static/chunks/${n}.js`], async: false } },
      ssrModuleMapping: { 5: { "*": { id: 6, name: "*", chunks: ["server/chunks/ssr/a.js"], async: false } } }, edgeSSRModuleMapping: {},
      rscModuleMapping: { 5: { "*": { id: 7, name: "*", chunks: [], async: false } } }, edgeRscModuleMapping: {},
      entryCSSFiles: { "[project]/src/app/page": [{ path: "static/chunks/a.css", inlined: false }] }, entryJSFiles: { "[project]/src/app/page": ["static/chunks/a.js"] },
    });
    const at = (page: string, n: number, first = "") => `if(${first}p.endsWith("server/app${page}_client-reference-manifest.js"))return{__RSC_MANIFEST:{"${page}":${manifest(n)}}};`;
    const code = (second = at("/page", 2)) => `${HEAD}var require_deep_freeze=()=>({deepFreeze:x=>x});${file("require_m", "node_modules/next/dist/server/load-manifest.external.js", "exports", `exports.evalManifest=evalManifest;var f=require_deep_freeze();function evalManifest(p){${at("/x/page", 1, 'p=p.replaceAll("\\\\","/"),')}${second}return"none"}`)}var m=require_m();var say=["/r/.next/server/app/x/page","\\\\r\\\\server\\\\app\\\\page","/r/other"].map(p=>m.evalManifest(p+"_client-reference-manifest.js"));`;
    const b = open(code());
    expect(manifests(b)).toBe(2);
    expect(run(b.done())).toEqual(run(code()));
    expect((run(b.done()) as unknown[])[2]).toBe("none");
    // Something new in a manifest must not get lost.
    expect(() => manifests(open(code(at("/page", 2).replace('"async":false', '"async":true'))))).toThrow();
    expect(() => manifests(open(code(at("/page", 2).replace('"edgeRscModuleMapping"', '"somethingNew":1,"edgeRscModuleMapping"'))))).toThrow(/another shape/);
  });

  it("gives the server's files short names everywhere, and no name that the loader does not know", async () => {
    const { names } = await load();
    const code = `switch(p){case"server/chunks/ssr/src_[slug]_a_0x._.js":return 1}R.c("server/chunks/ssr/src_[slug]_a_0x._.js");q="server/chunks/[turbopack]_runtime.js";s="static/chunks/a.js"`;
    expect(names(code)).toEqual({
      code: `switch(p){case"server/chunks/0.js":return 1}R.c("server/chunks/0.js");q="server/chunks/[turbopack]_runtime.js";s="static/chunks/a.js"`,
      names: { "server/chunks/0.js": "server/chunks/ssr/src_[slug]_a_0x._.js" },
    });
    expect(() => names(`${code};R.c("server/chunks/b.b.js")`)).toThrow(/no place in the loader/);
  });

  it("leaves out only what is asked for where it was", async () => {
    const { open, unused } = await load();
    const N = "node_modules/next/dist/", jwt = "next/dist/compiled/fast-jwt";
    const code = (jwtUse: string, proxyUse: string) => `${HEAD}
${file("require_fast_jwt", `${N}compiled/fast-jwt/index.js`, "exports,module", "module.exports=1")}${file("require_cr", `${N}compiled/@mswjs/interceptors/ClientRequest/index.js`, "exports", "exports.a=1")}
${file("require_httpget", `${N}experimental/testmode/httpget.js`, "exports", "var a=require_cr()")}${file("require_server", `${N}experimental/testmode/server.js`, "exports", "var a=require_httpget()")}
var map={"${jwt}"(e){e.exports=require_fast_jwt()}};function f(r,k){${jwtUse}}function g(){${proxyUse}}
var say=0,ask=require_fast_jwt;try{ask()}catch(e){say=e.message}`;
    const jwtUse = `try{let{createVerifier:e4}=r("${jwt}");return e4}catch{return!1}`, proxyUse = "if(this.o.experimentalTestProxy){let{i}=require_server();i()}";
    const b = open(code(jwtUse, proxyUse)); unused(b);
    expect(run(b.done())).toMatch(/fast-jwt.*left out of the Worker/);
    expect(() => unused(open(code(`let{createSigner:s}=r("${jwt}")`, proxyUse)))).toThrow(/Preview Mode/);
    expect(() => unused(open(code(jwtUse, `${proxyUse}require_server()`)))).toThrow(/another place/);
  });

  it("the error that OpenNext knows by its class's name keeps it under a short one, or the build stops", async () => {
    const { named } = await load();
    const short = named('var NoFallbackError=class extends Error{constructor(){super()}};var say=new NoFallbackError().constructor.name;').replaceAll("NoFallbackError=", "n=").replace("new NoFallbackError", "new n");
    expect(run(`import x\n${short}`)).toBe("NoFallbackError");
    expect(() => named("var Other=class extends Error{}")).toThrow(/keep_names/);
  });
});
