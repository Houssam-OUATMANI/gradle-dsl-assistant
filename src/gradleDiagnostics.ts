import * as vscode from "vscode";
import { isGradleBuildScript, detectScriptType } from "./gradleCompletions";
import { GradleVersionCatalog } from "./gradleModel";
import { isVersionCatalogFile, lintVersionCatalog } from "./versionCatalogIntel";

export const DIAGNOSTIC_SOURCE = "Gradle DSL Assistant";

export const DIAGNOSTIC_CODES = {
  KOTLIN_SINGLE_QUOTE: "gradle-dsl.kotlin-single-quote",
  KOTLIN_MISSING_PARENS: "gradle-dsl.kotlin-missing-parentheses",
  DEPRECATED_CONFIGURATION: "gradle-dsl.deprecated-configuration",
  UNRESOLVED_CATALOG_ACCESSOR: "gradle-dsl.unresolved-catalog-accessor",
} as const;

export interface LintProblem {
  line: number;
  startChar: number;
  endChar: number;
  message: string;
  code: string;
  severity: vscode.DiagnosticSeverity;
  data?: Record<string, unknown>;
}

const DEPRECATED_CONFIGS: Record<string, string> = {
  compile: "implementation",
  testCompile: "testImplementation",
  runtime: "runtimeOnly",
};

export function lintGradleDocument(
  text: string,
  scriptType: "groovy" | "kotlin",
  versionCatalogs?: GradleVersionCatalog[],
): LintProblem[] {
  const lines = text.split(/\r?\n/);
  const problems: LintProblem[] = [];

  // Known catalog accessors
  const validCatalogAccessors = new Set<string>();
  if (versionCatalogs && versionCatalogs.length > 0) {
    for (const catalog of versionCatalogs) {
      for (const lib of catalog.libraries) {
        validCatalogAccessors.add(`libs.${lib.replace(/[-_]+/g, ".")}`);
      }
      for (const plugin of catalog.plugins) {
        validCatalogAccessors.add(`libs.plugins.${plugin.replace(/[-_]+/g, ".")}`);
        validCatalogAccessors.add(`libs.${plugin.replace(/[-_]+/g, ".")}`);
      }
      for (const bundle of catalog.bundles) {
        validCatalogAccessors.add(`libs.bundles.${bundle.replace(/[-_]+/g, ".")}`);
        validCatalogAccessors.add(`libs.${bundle.replace(/[-_]+/g, ".")}`);
      }
    }
  }

  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inBlockComment) {
      if (trimmed.includes("*/")) {
        inBlockComment = false;
      }
      continue;
    }

    if (trimmed.startsWith("/*")) {
      if (!trimmed.includes("*/", 2)) {
        inBlockComment = true;
      }
      continue;
    }

    // Ignore line comments
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) {
      continue;
    }

    // Strip trailing // comment outside quotes for safer matching
    const codePart = stripTrailingLineComment(line);

    // 1. Kotlin DSL specific checks
    if (scriptType === "kotlin") {
      // 1.a Multi-character single-quoted strings in Kotlin DSL (Char literals only allow 1 char)
      const singleQuoteRegex = /'([^'\\]|\\.){2,}'/g;
      // Only check outside double-quoted strings
      let sqMatch: RegExpExecArray | null;
      while ((sqMatch = singleQuoteRegex.exec(codePart)) !== null) {
        if (isInsideDoubleQuotes(codePart, sqMatch.index)) {
          continue;
        }
        const rawLiteral = sqMatch[0];
        const quoteContent = rawLiteral.slice(1, -1);
        problems.push({
          line: i,
          startChar: sqMatch.index,
          endChar: sqMatch.index + rawLiteral.length,
          message:
            "Kotlin DSL requires double quotes for strings. Single quotes are reserved for Char literals.",
          code: DIAGNOSTIC_CODES.KOTLIN_SINGLE_QUOTE,
          severity: vscode.DiagnosticSeverity.Warning,
          data: { originalString: quoteContent },
        });
      }

      // 1.b Missing parentheses on configuration calls in Kotlin DSL
      // e.g. implementation "org.example:foo:1.0" (without parens)
      const missingParensMatch =
        /(?:^|[^\w$.])(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor)\s+(['"])([^'"]+)\2(?!\s*\))/.exec(
          codePart,
        );
      if (missingParensMatch && !codePart.includes("(")) {
        const configName = missingParensMatch[1];
        const matchStart = codePart.indexOf(configName);
        problems.push({
          line: i,
          startChar: matchStart,
          endChar: codePart.length,
          message: `In Kotlin DSL, configurations are function calls: ${configName}("${missingParensMatch[3]}").`,
          code: DIAGNOSTIC_CODES.KOTLIN_MISSING_PARENS,
          severity: vscode.DiagnosticSeverity.Warning,
          data: {
            configuration: configName,
            coordinate: missingParensMatch[3],
          },
        });
      }
    }

    // 2. Deprecated Gradle configurations (both Groovy & Kotlin)
    for (const [deprecatedConfig, modernConfig] of Object.entries(DEPRECATED_CONFIGS)) {
      const depMatch = new RegExp(`(?:^|[^\\w$.])(${deprecatedConfig})\\s*(?:\\(|\\s+)(['"])`).exec(codePart);
      if (depMatch) {
        const configName = depMatch[1];
        const startChar = codePart.indexOf(configName);
        problems.push({
          line: i,
          startChar,
          endChar: startChar + configName.length,
          message: `The '${deprecatedConfig}' configuration was removed in Gradle 7. Use '${modernConfig}' or 'api'.`,
          code: DIAGNOSTIC_CODES.DEPRECATED_CONFIGURATION,
          severity: vscode.DiagnosticSeverity.Warning,
          data: {
            deprecated: deprecatedConfig,
            replacement: modernConfig,
          },
        });
      }
    }

    // 3. Unresolved Version Catalog accessors
    if (validCatalogAccessors.size > 0) {
      const accessorMatch = /\blibs\.([a-zA-Z0-9_.]+)\b/g;
      let m: RegExpExecArray | null;
      while ((m = accessorMatch.exec(codePart)) !== null) {
        if (isInsideQuotes(codePart, m.index)) {
          continue;
        }
        const fullAccessor = `libs.${m[1]}`;
        if (!validCatalogAccessors.has(fullAccessor)) {
          // Find closest suggestion
          const suggestion = findClosestMatch(fullAccessor, Array.from(validCatalogAccessors));
          problems.push({
            line: i,
            startChar: m.index,
            endChar: m.index + fullAccessor.length,
            message: `Unresolved version catalog reference '${fullAccessor}'.${suggestion ? ` Did you mean '${suggestion}'?` : ""}`,
            code: DIAGNOSTIC_CODES.UNRESOLVED_CATALOG_ACCESSOR,
            severity: vscode.DiagnosticSeverity.Warning,
            data: {
              unresolved: fullAccessor,
              suggestion,
            },
          });
        }
      }
    }
  }

  return problems;
}

function stripTrailingLineComment(line: string): string {
  let quote: string | undefined;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
      } else if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "/" && line[i + 1] === "/") {
      return line.slice(0, i);
    }
  }
  return line;
}

function isInsideDoubleQuotes(line: string, targetIndex: number): boolean {
  let inDouble = false;
  for (let i = 0; i < targetIndex; i++) {
    if (line[i] === "\\") {
      i += 1;
      continue;
    }
    if (line[i] === '"') {
      inDouble = !inDouble;
    }
  }
  return inDouble;
}

function isInsideQuotes(line: string, targetIndex: number): boolean {
  let quote: string | undefined;
  for (let i = 0; i < targetIndex; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
      } else if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    }
  }
  return quote !== undefined;
}

export function findClosestMatch(target: string, candidates: string[]): string | undefined {
  if (candidates.length === 0) return undefined;
  let bestCandidate = candidates[0];
  let bestScore = -1;

  for (const candidate of candidates) {
    const score = similarityScore(target.toLowerCase(), candidate.toLowerCase());
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  return bestScore > 0.4 ? bestCandidate : undefined;
}

function similarityScore(s1: string, s2: string): number {
  let matches = 0;
  const shorter = s1.length < s2.length ? s1 : s2;
  const longer = s1.length >= s2.length ? s1 : s2;
  if (longer.length === 0) return 1.0;

  for (let i = 0; i < shorter.length; i++) {
    if (longer.includes(shorter[i])) {
      matches += 1;
    }
  }
  return matches / longer.length;
}

export class GradleDiagnosticsManager {
  private diagnosticCollection: vscode.DiagnosticCollection;

  constructor() {
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection("gradle-dsl");
  }

  public updateDiagnostics(
    document: vscode.TextDocument,
    versionCatalogs?: GradleVersionCatalog[],
  ): void {
    let problems: LintProblem[];
    if (isVersionCatalogFile(document.uri.fsPath)) {
      problems = lintVersionCatalog(document.getText());
    } else if (isGradleBuildScript(document.uri.fsPath)) {
      const scriptType = detectScriptType(document.uri.fsPath);
      problems = lintGradleDocument(
        document.getText(),
        scriptType,
        versionCatalogs,
      );
    } else {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

    const diagnostics: vscode.Diagnostic[] = problems.map((problem) => {
      const range = new vscode.Range(
        new vscode.Position(problem.line, problem.startChar),
        new vscode.Position(problem.line, problem.endChar),
      );
      const diagnostic = new vscode.Diagnostic(
        range,
        problem.message,
        problem.severity,
      );
      diagnostic.source = DIAGNOSTIC_SOURCE;
      diagnostic.code = problem.code;
      return diagnostic;
    });

    this.diagnosticCollection.set(document.uri, diagnostics);
  }

  public clear(uri: vscode.Uri): void {
    this.diagnosticCollection.delete(uri);
  }

  public dispose(): void {
    this.diagnosticCollection.dispose();
  }
}
