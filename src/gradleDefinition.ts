import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { isGradleBuildScript } from "./gradleCompletions";
import {
  findVersionRefDefinitionLine,
  isVersionCatalogFile,
} from "./versionCatalogIntel";

export class GradleDefinitionProvider implements vscode.DefinitionProvider {
  constructor(
    private readonly getProjectRoot: (
      documentUri: vscode.Uri,
    ) => string | undefined,
  ) {}

  public provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): vscode.ProviderResult<vscode.Definition> {
    if (isVersionCatalogFile(document.uri.fsPath)) {
      const targetLine = findVersionRefDefinitionLine(
        document.getText(),
        document.lineAt(position.line).text,
        position.character,
      );
      if (targetLine !== undefined) {
        return new vscode.Location(document.uri, new vscode.Position(targetLine, 0));
      }
      return undefined;
    }

    if (!isGradleBuildScript(document.uri.fsPath)) {
      return undefined;
    }

    const lineText = document.lineAt(position.line).text;
    const projectRoot = this.getProjectRoot(document.uri);
    if (!projectRoot) {
      return undefined;
    }

    // 1. Version Catalog Accessor navigation: libs.spring.boot.starter or alias(libs.plugins....)
    const catalogAccessorRegex = /\b([A-Za-z]\w*(?:\.[A-Za-z0-9_-]+)+)\b/g;
    let match: RegExpExecArray | null;
    while ((match = catalogAccessorRegex.exec(lineText)) !== null) {
      const accessor = match[1];
      const startChar = match.index;
      const endChar = startChar + accessor.length;
      if (position.character >= startChar && position.character <= endChar) {
        return this.findVersionCatalogDefinition(accessor, projectRoot);
      }
    }

    // 2. Subproject reference navigation: project(':app') or project(":modules:core")
    const projectRefRegex = /project\s*\(\s*['"](:[^'"]+)['"]\s*\)/g;
    while ((match = projectRefRegex.exec(lineText)) !== null) {
      const subprojectPath = match[1];
      const startChar = match.index;
      const endChar = startChar + match[0].length;
      if (position.character >= startChar && position.character <= endChar) {
        return this.findSubprojectDefinition(subprojectPath, projectRoot);
      }
    }

    return undefined;
  }

  private findVersionCatalogDefinition(
    accessor: string,
    projectRoot: string,
  ): vscode.Location | undefined {
    const parts = accessor.split(".");
    const catalogName = parts[0];
    const rest = parts.slice(1);
    // Ignore group keywords if present (e.g. plugins, versions, bundles)
    const filteredRest =
      ["plugins", "versions", "bundles"].includes(rest[0]) ? rest.slice(1) : rest;

    const candidateKeys = [
      rest.join("-"),
      rest.join("_"),
      rest.join("."),
      filteredRest.join("-"),
      filteredRest.join("_"),
      filteredRest.join("."),
    ];

    const catalogFiles = [
      path.join(projectRoot, "gradle", `${catalogName}.versions.toml`),
      path.join(projectRoot, "gradle", "libs.versions.toml"),
    ];

    for (const catalogFile of catalogFiles) {
      if (!fs.existsSync(catalogFile)) {
        continue;
      }
      try {
        const lines = fs.readFileSync(catalogFile, "utf8").split("\n");
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          const trimmed = line.trim();
          for (const key of candidateKeys) {
            if (
              trimmed.startsWith(`${key} =`) ||
              trimmed.startsWith(`"${key}" =`) ||
              trimmed.startsWith(`'${key}' =`)
            ) {
              const charIndex = line.indexOf(key);
              return new vscode.Location(
                vscode.Uri.file(catalogFile),
                new vscode.Position(i, Math.max(0, charIndex)),
              );
            }
          }
        }
      } catch {
        // Ignore read failure
      }
    }

    return undefined;
  }

  private findSubprojectDefinition(
    subprojectPath: string,
    projectRoot: string,
  ): vscode.Location | undefined {
    // Gradle subproject path :app or :modules:core -> relative filesystem path
    const relativeParts = subprojectPath
      .split(":")
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    const subprojectDir = path.join(projectRoot, ...relativeParts);

    const candidates = [
      path.join(subprojectDir, "build.gradle.kts"),
      path.join(subprojectDir, "build.gradle"),
    ];

    for (const file of candidates) {
      if (fs.existsSync(file)) {
        return new vscode.Location(
          vscode.Uri.file(file),
          new vscode.Position(0, 0),
        );
      }
    }

    return undefined;
  }
}

