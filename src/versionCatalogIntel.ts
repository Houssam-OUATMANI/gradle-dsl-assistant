import * as vscode from "vscode";
import { GradleCompletion } from "./gradleCompletions";
import { LintProblem, findClosestMatch } from "./gradleDiagnostics";
import { DependencyQuery, MavenArtifact } from "./mavenCentral";

export const TOML_DIAGNOSTIC_CODES = {
  UNRESOLVED_VERSION_REF: "gradle-dsl.unresolved-version-ref",
} as const;

export interface TomlVersionEntry {
  key: string;
  value: string;
  line: number;
  valueStartIndex: number;
  valueEndIndex: number;
}

export interface TomlLibraryEntry {
  alias: string;
  line: number;
  group?: string;
  artifact?: string;
  version?: string;
  versionRef?: string;
  versionStartIndex?: number;
  versionEndIndex?: number;
}

export interface TomlUpdateTarget {
  group: string;
  artifact: string;
  version: string;
  line: number;
  lineText: string;
  versionStartIndex: number;
  versionEndIndex: number;
  label: string;
}

export interface ParsedVersionCatalog {
  versions: Map<string, TomlVersionEntry>;
  libraries: TomlLibraryEntry[];
  versionRefsInDocument: {
    refName: string;
    line: number;
    startChar: number;
    endChar: number;
  }[];
}

export function isVersionCatalogFile(filePath: string): boolean {
  return /\.versions\.toml$/i.test(filePath);
}

export function parseVersionCatalogEntries(text: string): ParsedVersionCatalog {
  const lines = text.split(/\r?\n/);
  const versions = new Map<string, TomlVersionEntry>();
  const libraries: TomlLibraryEntry[] = [];
  const versionRefsInDocument: ParsedVersionCatalog["versionRefsInDocument"] = [];

  let currentSection: "versions" | "libraries" | "bundles" | "plugins" | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const commentIndex = findTomlCommentIndex(line);
    const codePart = commentIndex >= 0 ? line.slice(0, commentIndex) : line;
    const trimmed = codePart.trim();
    if (!trimmed) {
      continue;
    }

    const sectionMatch = trimmed.match(/^\[([A-Za-z0-9_-]+)\]$/);
    if (sectionMatch) {
      const name = sectionMatch[1].toLowerCase();
      if (
        name === "versions" ||
        name === "libraries" ||
        name === "bundles" ||
        name === "plugins"
      ) {
        currentSection = name;
      } else {
        currentSection = undefined;
      }
      continue;
    }

    if (currentSection === "versions") {
      const verMatch = codePart.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*(['"])([^'"]*)\2/);
      if (verMatch) {
        const key = verMatch[1];
        const value = verMatch[3];
        const quoteChar = verMatch[2];
        const eqIdx = codePart.indexOf("=");
        const valQuoteStart = codePart.indexOf(quoteChar, eqIdx + 1);
        const valueStartIndex = valQuoteStart + 1;
        const valueEndIndex = valueStartIndex + value.length;
        versions.set(key, {
          key,
          value,
          line: i,
          valueStartIndex,
          valueEndIndex,
        });
      }
    } else if (currentSection === "libraries") {
      const eqMatch = codePart.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*(.+)$/);
      if (!eqMatch) {
        continue;
      }
      const alias = eqMatch[1];
      const rhs = eqMatch[2].trim();

      // Case 1: shorthand string "group:artifact:version"
      const shortMatch = rhs.match(/^(['"])([^'":\s]+):([^'":\s]+):([^'":\s]+)\1$/);
      if (shortMatch) {
        const group = shortMatch[2];
        const artifact = shortMatch[3];
        const version = shortMatch[4];
        const coord = `${group}:${artifact}:${version}`;
        const coordStart = line.indexOf(coord);
        const versionStartIndex = coordStart + group.length + 1 + artifact.length + 1;
        libraries.push({
          alias,
          line: i,
          group,
          artifact,
          version,
          versionStartIndex,
          versionEndIndex: versionStartIndex + version.length,
        });
        continue;
      }

      // Case 2: inline table { module = "g:a", version = "1.0" } or { group = "g", name = "a", version.ref = "..." }
      const moduleMatch = codePart.match(/\bmodule\s*=\s*(['"])([^'":\s]+):([^'":\s]+)\1/);
      const groupMatch = codePart.match(/\bgroup\s*=\s*(['"])([^'"]+)\1/);
      const nameMatch = codePart.match(/\bname\s*=\s*(['"])([^'"]+)\1/);
      const versionMatch = codePart.match(/(?:^|[,{\s])version\s*=\s*(['"])([^'"]+)\1/);
      const versionRefMatch = codePart.match(/\bversion\.ref\s*=\s*(['"])([^'"]+)\1/);

      const group = moduleMatch?.[2] ?? groupMatch?.[2];
      const artifact = moduleMatch?.[3] ?? nameMatch?.[2];
      let versionStartIndex: number | undefined;
      let versionEndIndex: number | undefined;

      if (versionMatch) {
        const q = versionMatch[1];
        const verVal = versionMatch[2];
        const verKeyIdx = codePart.indexOf(versionMatch[0]);
        const valStart = codePart.indexOf(`${q}${verVal}${q}`, verKeyIdx) + 1;
        versionStartIndex = valStart;
        versionEndIndex = valStart + verVal.length;
      }

      if (versionRefMatch) {
        const refName = versionRefMatch[2];
        const refStart = codePart.indexOf(versionRefMatch[0]) + versionRefMatch[0].indexOf(refName);
        versionRefsInDocument.push({
          refName,
          line: i,
          startChar: refStart,
          endChar: refStart + refName.length,
        });
      }

      libraries.push({
        alias,
        line: i,
        group,
        artifact,
        version: versionMatch?.[2],
        versionRef: versionRefMatch?.[2],
        versionStartIndex,
        versionEndIndex,
      });
    } else if (currentSection === "plugins") {
      const versionRefMatch = codePart.match(/\bversion\.ref\s*=\s*(['"])([^'"]+)\1/);
      if (versionRefMatch) {
        const refName = versionRefMatch[2];
        const refStart = codePart.indexOf(versionRefMatch[0]) + versionRefMatch[0].indexOf(refName);
        versionRefsInDocument.push({
          refName,
          line: i,
          startChar: refStart,
          endChar: refStart + refName.length,
        });
      }
    }
  }

  return { versions, libraries, versionRefsInDocument };
}

export function parseTomlDependencyQuery(
  textBeforeCursor: string,
): DependencyQuery | undefined {
  const currentLine = textBeforeCursor.slice(
    textBeforeCursor.lastIndexOf("\n") + 1,
  );
  // Match inside `module = "prefix` in [libraries]
  const moduleMatch = currentLine.match(/\bmodule\s*=\s*['"]([^'"]*)$/);
  if (!moduleMatch) {
    return undefined;
  }
  const coordinate = moduleMatch[1];
  const colons = coordinate.split(":");
  if (colons.length >= 2) {
    return {
      coordinatePrefix: coordinate,
      groupPrefix: colons[0],
      ...(colons[1].length > 0 ? { artifactPrefix: colons[1] } : {}),
    };
  }
  return {
    coordinatePrefix: coordinate,
    keyword: coordinate,
  };
}

export function getTomlCompletions(
  textBeforeCursor: string,
  fullText: string,
  mavenArtifacts: MavenArtifact[] = [],
): GradleCompletion[] {
  const currentLine = textBeforeCursor.slice(
    textBeforeCursor.lastIndexOf("\n") + 1,
  );
  const parsed = parseVersionCatalogEntries(fullText);

  // 1. version.ref = "..."
  if (/\bversion\.ref\s*=\s*['"][^'"]*$/.test(currentLine)) {
    const results: GradleCompletion[] = [];
    for (const [key, entry] of parsed.versions.entries()) {
      results.push({
        label: key,
        detail: `Version catalog [versions]: "${entry.value}"`,
        insertText: key,
        insertTextFormat: "plain",
        kind: "value",
        sortText: `0-${key}`,
      });
    }
    return results;
  }

  // 2. module = "..." -> Maven Central suggestions
  if (/\bmodule\s*=\s*['"][^'"]*$/.test(currentLine)) {
    return mavenArtifacts.map((artifact) => ({
      label: `${artifact.group}:${artifact.artifact}`,
      detail: `Maven Central • latest: ${artifact.latestVersion} • ${artifact.packaging}`,
      insertText: `${artifact.group}:${artifact.artifact}`,
      insertTextFormat: "plain",
      kind: "value",
      sortText: `1-${artifact.artifact}`,
      filterText: `${artifact.artifact} ${artifact.group} ${artifact.group}:${artifact.artifact}`,
    }));
  }

  return [];
}

export function lintVersionCatalog(text: string): LintProblem[] {
  const parsed = parseVersionCatalogEntries(text);
  const problems: LintProblem[] = [];
  const validVersionKeys = Array.from(parsed.versions.keys());

  for (const ref of parsed.versionRefsInDocument) {
    if (!parsed.versions.has(ref.refName)) {
      const suggestion = findClosestMatch(ref.refName, validVersionKeys);
      problems.push({
        line: ref.line,
        startChar: ref.startChar,
        endChar: ref.endChar,
        message: `Unresolved version.ref '${ref.refName}' in [versions].${suggestion ? ` Did you mean '${suggestion}'?` : ""}`,
        code: TOML_DIAGNOSTIC_CODES.UNRESOLVED_VERSION_REF,
        severity: vscode.DiagnosticSeverity.Warning,
        data: {
          unresolved: ref.refName,
          suggestion,
        },
      });
    }
  }

  return problems;
}

export function findVersionRefDefinitionLine(
  fullText: string,
  lineText: string,
  character: number,
): number | undefined {
  const refMatch = lineText.match(/\bversion\.ref\s*=\s*(['"])([^'"]+)\1/);
  if (!refMatch) {
    return undefined;
  }
  const refName = refMatch[2];
  const refStart = lineText.indexOf(refMatch[0]) + refMatch[0].indexOf(refName);
  const refEnd = refStart + refName.length;
  if (character < refStart || character > refEnd) {
    return undefined;
  }
  const parsed = parseVersionCatalogEntries(fullText);
  return parsed.versions.get(refName)?.line;
}

export function getTomlHoverMarkdown(
  lineText: string,
  character: number,
  fullText: string,
): string | undefined {
  const refMatch = lineText.match(/\bversion\.ref\s*=\s*(['"])([^'"]+)\1/);
  if (refMatch) {
    const refName = refMatch[2];
    const refStart = lineText.indexOf(refMatch[0]) + refMatch[0].indexOf(refName);
    const refEnd = refStart + refName.length;
    if (character >= refStart && character <= refEnd) {
      const parsed = parseVersionCatalogEntries(fullText);
      const entry = parsed.versions.get(refName);
      if (entry) {
        return `### Version Reference: \`${refName}\`\n\nResolved version from \`[versions]\`: **\`${entry.value}\`** (line ${entry.line + 1})`;
      }
      return `### Unresolved Version Reference: \`${refName}\`\n\nNot found in \`[versions]\`.`;
    }
  }
  return undefined;
}

export function parseTomlUpdateTargets(text: string): TomlUpdateTarget[] {
  const lines = text.split(/\r?\n/);
  const parsed = parseVersionCatalogEntries(text);
  const targets: TomlUpdateTarget[] = [];
  const seenLines = new Set<number>();

  for (const lib of parsed.libraries) {
    if (!lib.group || !lib.artifact) {
      continue;
    }

    if (
      lib.version &&
      lib.versionStartIndex !== undefined &&
      lib.versionEndIndex !== undefined &&
      !seenLines.has(lib.line)
    ) {
      seenLines.add(lib.line);
      targets.push({
        group: lib.group,
        artifact: lib.artifact,
        version: lib.version,
        line: lib.line,
        lineText: lines[lib.line],
        versionStartIndex: lib.versionStartIndex,
        versionEndIndex: lib.versionEndIndex,
        label: lib.alias,
      });
    } else if (lib.versionRef) {
      const verEntry = parsed.versions.get(lib.versionRef);
      if (verEntry && !seenLines.has(verEntry.line)) {
        seenLines.add(verEntry.line);
        targets.push({
          group: lib.group,
          artifact: lib.artifact,
          version: verEntry.value,
          line: verEntry.line,
          lineText: lines[verEntry.line],
          versionStartIndex: verEntry.valueStartIndex,
          versionEndIndex: verEntry.valueEndIndex,
          label: lib.versionRef,
        });
      }
    }
  }

  return targets;
}

function findTomlCommentIndex(line: string): number {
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
    } else if (ch === "#") {
      return i;
    }
  }
  return -1;
}
