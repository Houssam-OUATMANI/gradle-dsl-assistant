import * as vscode from "vscode";
import {
  DEV_QUERY_ALIASES,
  POPULAR_MAVEN_DEPENDENCIES,
  searchMavenCentral,
} from "./mavenCentral";
import { isGradleBuildScript, detectScriptType } from "./gradleCompletions";
import {
  isVersionCatalogFile,
  parseTomlUpdateTargets,
} from "./versionCatalogIntel";
import { analyzeSpringProjectContext } from "./springInitializr";

export interface ParsedDependency {
  configuration: string;
  group: string;
  artifact: string;
  version: string;
  line: number;
  lineText: string;
  versionStartIndex: number;
  versionEndIndex: number;
  rawCoordinate: string;
}

const knownLatestVersions = new Map<string, string>();

// Seed with popular dependencies
for (const dep of POPULAR_MAVEN_DEPENDENCIES) {
  knownLatestVersions.set(`${dep.group}:${dep.artifact}`, dep.latestVersion);
}
for (const alias of Object.values(DEV_QUERY_ALIASES)) {
  knownLatestVersions.set(`${alias.group}:${alias.artifact}`, alias.defaultVersion);
}

export function parseDeclaredDependencies(
  documentText: string,
  scriptType: "groovy" | "kotlin" = "groovy",
): ParsedDependency[] {
  const lines = documentText.split(/\r?\n/);
  const results: ParsedDependency[] = [];

  // Match: configuration 'group:artifact:version' or configuration("group:artifact:version")
  // also handles "group:artifact:version"
  const depRegex =
    /(?:^|[^\w$.])(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor)\s*(?:\(\s*|\s+)(['"])([^'":\s]+):([^'":\s]+):([^'":\s]+)\2(?:\s*\))?/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = depRegex.exec(line);
    if (!match) {
      continue;
    }
    const config = match[1];
    const quote = match[2];
    const group = match[3];
    const artifact = match[4];
    const version = match[5];

    // Find exact start and end of version in line
    const coordString = `${group}:${artifact}:${version}`;
    const coordIndex = line.indexOf(coordString, match.index);
    if (coordIndex === -1) {
      continue;
    }
    const versionStartIndex = coordIndex + group.length + 1 + artifact.length + 1;
    const versionEndIndex = versionStartIndex + version.length;

    results.push({
      configuration: config,
      group,
      artifact,
      version,
      line: i,
      lineText: line,
      versionStartIndex,
      versionEndIndex,
      rawCoordinate: coordString,
    });
  }

  return results;
}

export function isNewerVersion(current: string, latest: string): boolean {
  if (current === latest) {
    return false;
  }
  const currParts = parseVersionParts(current);
  const latestParts = parseVersionParts(latest);

  const len = Math.max(currParts.length, latestParts.length);
  for (let i = 0; i < len; i++) {
    const c = currParts[i] ?? 0;
    const l = latestParts[i] ?? 0;
    if (typeof c === "number" && typeof l === "number") {
      if (l > c) return true;
      if (l < c) return false;
    } else {
      const cmp = String(l).localeCompare(String(c), undefined, { numeric: true });
      if (cmp > 0) return true;
      if (cmp < 0) return false;
    }
  }
  return false;
}

function parseVersionParts(v: string): (number | string)[] {
  // Strip trailing metadata like .RELEASE, -jre, .Final for pure numeric comparisons when possible
  const cleaned = v.replace(/[-_.](RELEASE|Final)$/i, "");
  const tokens = cleaned.split(/[-_.]/);
  return tokens.map((token) => {
    const num = Number.parseInt(token, 10);
    return Number.isNaN(num) ? token : num;
  });
}

export class GradleDependencyCodeLensProvider
  implements vscode.CodeLensProvider
{
  private _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  public readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;
  private pendingLookups = new Set<string>();
  private refreshTimer: NodeJS.Timeout | undefined;

  public refresh(): void {
    this._onDidChangeCodeLenses.fire();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) {
      return;
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      this._onDidChangeCodeLenses.fire();
    }, 250);
  }

  public async provideCodeLenses(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeLens[]> {
    const isBuildScript = isGradleBuildScript(document.uri.fsPath);
    const isCatalog = isVersionCatalogFile(document.uri.fsPath);
    if (!isBuildScript && !isCatalog) {
      return [];
    }

    const enabled = vscode.workspace
      .getConfiguration("gradleDslAssistant", document.uri)
      .get("enableCodeLens", true);
    if (!enabled) {
      return [];
    }

    const text = document.getText();
    const targets = isCatalog
      ? parseTomlUpdateTargets(text)
      : parseDeclaredDependencies(text, detectScriptType(document.uri.fsPath));
    const lenses: vscode.CodeLens[] = [];
    const batchUpdates: { range: vscode.Range; newVersion: string }[] = [];

    // JetBrains-style non-invasive action lens on `dependencies {`
    if (isBuildScript) {
      const lines = text.split(/\r?\n/);
      const depBlockLine = lines.findIndex((l) => /^\s*dependencies\s*\{/.test(l));
      if (depBlockLine >= 0) {
        const blockRange = new vscode.Range(
          new vscode.Position(depBlockLine, 0),
          new vscode.Position(depBlockLine, lines[depBlockLine].length),
        );
        const springCtx = analyzeSpringProjectContext(text);
        if (springCtx.isSpringBoot) {
          lenses.push(
            new vscode.CodeLens(blockRange, {
              title: "$(sparkle) Add Starter",
              tooltip: "Add smart context-aware Spring Boot starters from start.spring.io",
              command: "gradleDslAssistant.addSpringStarter",
            }),
          );
        }
        lenses.push(
          new vscode.CodeLens(blockRange, {
            title: "$(add) Add Dependency",
            tooltip: "Search and add a dependency from Maven Central",
            command: "gradleDslAssistant.addDependency",
          }),
        );
      }
    }

    for (const dep of targets) {
      if (token.isCancellationRequested) {
        break;
      }
      const key = `${dep.group}:${dep.artifact}`;
      const latest = knownLatestVersions.get(key);

      if (!latest && !this.pendingLookups.has(key)) {
        this.pendingLookups.add(key);
        // Query Maven Central asynchronously in background and batch refresh
        searchMavenCentral(
          {
            coordinatePrefix: key,
            groupPrefix: dep.group,
            artifactPrefix: dep.artifact,
            isVersionQuery: false,
          },
          5,
        )
          .then((artifacts) => {
            const found = artifacts.find(
              (a) => a.group === dep.group && a.artifact === dep.artifact,
            );
            if (found && found.latestVersion) {
              knownLatestVersions.set(key, found.latestVersion);
              this.scheduleRefresh();
            }
          })
          .catch(() => {})
          .finally(() => {
            this.pendingLookups.delete(key);
          });
      }

      if (latest && isNewerVersion(dep.version, latest)) {
        const lineRange = new vscode.Range(
          new vscode.Position(dep.line, 0),
          new vscode.Position(dep.line, dep.lineText.length),
        );
        const versionRange = new vscode.Range(
          new vscode.Position(dep.line, dep.versionStartIndex),
          new vscode.Position(dep.line, dep.versionEndIndex),
        );

        batchUpdates.push({ range: versionRange, newVersion: latest });

        const lens = new vscode.CodeLens(lineRange, {
          title: `▲ ${latest} available (Update)`,
          tooltip: `Update ${dep.group}:${dep.artifact} from ${dep.version} to ${latest}`,
          command: "gradleDslAssistant.updateDependencyVersion",
          arguments: [document.uri, versionRange, latest, dep.group, dep.artifact],
        });
        lenses.push(lens);
      }
    }

    if (batchUpdates.length >= 2) {
      const topRange = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0));
      lenses.unshift(
        new vscode.CodeLens(topRange, {
          title: `▲ Update all ${batchUpdates.length} outdated dependencies`,
          tooltip: `Update all ${batchUpdates.length} outdated dependencies in this file`,
          command: "gradleDslAssistant.updateAllDependencies",
          arguments: [document.uri, batchUpdates],
        }),
      );
    }

    return lenses;
  }
}

export async function executeUpdateAllDependencies(
  uri: vscode.Uri,
  updates: { range: vscode.Range; newVersion: string }[],
): Promise<void> {
  if (!updates || updates.length === 0) {
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  for (const u of updates) {
    edit.replace(uri, u.range, u.newVersion);
  }
  const success = await vscode.workspace.applyEdit(edit);
  if (success) {
    vscode.window.showInformationMessage(
      `Updated ${updates.length} dependencies to their latest versions.`,
    );
  }
}

export async function executeUpdateDependencyVersion(
  uri: vscode.Uri,
  range: vscode.Range,
  newVersion: string,
  group?: string,
  artifact?: string,
): Promise<void> {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(uri, range, newVersion);
  const success = await vscode.workspace.applyEdit(edit);
  if (success) {
    const name = group && artifact ? `${group}:${artifact}` : "dependency";
    vscode.window.showInformationMessage(
      `Updated ${name} to version ${newVersion}.`,
    );
  }
}
