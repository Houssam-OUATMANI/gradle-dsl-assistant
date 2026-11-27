import * as vscode from "vscode";
import { isGradleBuildScript, detectScriptType } from "./gradleCompletions";
import { GradleVersionCatalog } from "./gradleModel";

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

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Ignore comment lines
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) {
      continue;
    }

    // 1. Kotlin DSL specific checks
    if (scriptType === "kotlin") {
      // 1.a Single quotes in dependencies or plugin blocks
      // e.g. implementation 'org.example:foo:1.0' or id 'org.springframework.boot'
      const singleQuoteDepMatch =
        /(?:^|[^\w$.])(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor|id)\s*\(?\s*'([^']+)'\s*\)?/.exec(
          line,
        );
      if (singleQuoteDepMatch) {
        const fullMatch = singleQuoteDepMatch[0];
        const quoteContent = singleQuoteDepMatch[2];
        const quoteStart = line.indexOf(`'${quoteContent}'`, singleQuoteDepMatch.index);
        if (quoteStart !== -1) {
          problems.push({
            line: i,
            startChar: quoteStart,
            endChar: quoteStart + quoteContent.length + 2,
            message:
              "Kotlin DSL requires double quotes for strings. Single quotes are reserved for Char literals.",
            code: DIAGNOSTIC_CODES.KOTLIN_SINGLE_QUOTE,
            severity: vscode.DiagnosticSeverity.Warning,
            data: { originalString: quoteContent },
          });
        }
      }

      // 1.b Missing parentheses on configuration calls in Kotlin DSL
      // e.g. implementation "org.example:foo:1.0" (without parens)
      const missingParensMatch =
        /(?:^|[^\w$.])(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor)\s+(['"])([^'"]+)\2(?!\s*\))/.exec(
          line,
        );
      if (missingParensMatch && !line.includes("(")) {
        const configName = missingParensMatch[1];
        const matchStart = line.indexOf(configName);
        problems.push({
          line: i,
          startChar: matchStart,
          endChar: line.length,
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
      const depMatch = new RegExp(`(?:^|[^\\w$.])(${deprecatedConfig})\\s*(?:\\(|\\s+)(['"])`).exec(line);
      if (depMatch) {
        const configName = depMatch[1];
        const startChar = line.indexOf(configName);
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
      while ((m = accessorMatch.exec(line)) !== null) {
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
    if (!isGradleBuildScript(document.uri.fsPath)) {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

    const scriptType = detectScriptType(document.uri.fsPath);
    const problems = lintGradleDocument(
      document.getText(),
      scriptType,
      versionCatalogs,
    );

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
