// Test helper (not used by the app): finds every exported function of the data layer that writes to the database, itself or through
// anything it calls. standing.test.ts goes through the list, so that a new feature cannot forget people whose account is paused.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export interface Writer {
  name: string;
  file: string;
  /** Names of its parameters. */
  params: string[];
  /** The first thing it does is assertActive(<its first parameter>), or that under a condition on one other parameter ("if (on) ..."). */
  guarded: boolean;
  /** That parameter. */
  only?: string;
}
interface Fn { file: string; name: string; exported: boolean; params: string[]; guarded: boolean; only?: string; writes: boolean; uses: Set<string> }

const WRITES = /\b(INSERT\s+(OR\s+\w+\s+)?INTO|DELETE\s+FROM|REPLACE\s+INTO|UPDATE\s+(OR\s+\w+\s+)?[\w$}{]+\s+SET)\b/i;

/** `ignore`: files whose writes nobody sees, such as the site's own random keys. */
export function exportedWriters(dir: string, ignore: readonly string[] = []): Writer[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !["testkit.ts", "write-walk.ts"].includes(f));
  const fns = new Map<string, Fn>();
  for (const f of files) {
    const file = f.slice(0, -3);
    const src = ts.createSourceFile(f, readFileSync(join(dir, f), "utf8"), ts.ScriptTarget.Latest, true);
    // What a name in this file stands for: "<file>:<name>".
    const names = new Map<string, string>();
    const own: [string, ts.Node, ts.SignatureDeclaration | undefined, boolean][] = [];
    for (const s of src.statements) {
      const exported = ts.canHaveModifiers(s) && Boolean(ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
      if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier)) {
        const from = /^(?:\.|@\/lib\/data)\/([\w-]+)$/.exec(s.moduleSpecifier.text)?.[1];
        const list = s.importClause?.namedBindings;
        if (from && list && ts.isNamedImports(list)) for (const e of list.elements) names.set(e.name.text, `${from}:${(e.propertyName ?? e.name).text}`);
      } else if (ts.isFunctionDeclaration(s) && s.name) {
        own.push([s.name.text, s, s, exported]);
      } else if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations) {
          if (!ts.isIdentifier(d.name) || !d.initializer) continue;
          const fn = ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer) ? d.initializer : undefined;
          own.push([d.name.text, d.initializer, fn, exported]);
        }
      } else if (ts.isClassDeclaration(s) && s.name) own.push([s.name.text, s, undefined, exported]);
    }
    for (const [name] of own) names.set(name, `${file}:${name}`);
    for (const [name, node, fn, exported] of own) {
      const uses = new Set<string>();
      let writes = false;
      const visit = (n: ts.Node) => {
        if (ts.isIdentifier(n)) {
          // A property ("row.name") is not the function of that name.
          const property = (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) || (ts.isPropertyAssignment(n.parent) && n.parent.name === n);
          const to = names.get(n.text);
          if (to && !property && n.text !== name) uses.add(to);
        }
        if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) && WRITES.test(n.getText())) writes = true;
        ts.forEachChild(n, visit);
      };
      visit(node);
      const params = fn?.parameters.map((p) => p.name.getText()) ?? [];
      const body = fn && "body" in fn ? (fn.body as ts.Node | undefined) : undefined;
      const first = body && ts.isBlock(body) ? body.statements[0]?.getText() : undefined;
      const check = `assertActive(${params[0]});`;
      const only = params.slice(1).find((p) => first === `if (${p}) ${check}`);
      fns.set(`${file}:${name}`, {
        file, name, exported: exported && fn !== undefined, params, uses, guarded: params.length > 0 && (first === check || only !== undefined), only,
        writes: writes && !ignore.includes(file),
      });
    }
  }
  for (let again = true; again; ) {
    again = false;
    for (const f of fns.values()) {
      if (!f.writes && !ignore.includes(f.file) && [...f.uses].some((u) => fns.get(u)?.writes)) { f.writes = true; again = true; }
    }
  }
  return [...fns.values()].filter((f) => f.exported && f.writes).map(({ name, file, params, guarded, only }) => ({ name, file, params, guarded, only }));
}
