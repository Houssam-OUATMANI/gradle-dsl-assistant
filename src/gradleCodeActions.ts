import * as path from "node:path";
import * as vscode from "vscode";
import { DIAGNOSTIC_CODES } from "./gradleDiagnostics";
import { isGradleBuildScript, detectScriptType } from "./gradleCompletions";
import { findGradleProjectRoot } from "./gradleModel";

export class GradleCodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [
    vscode.CodeActionKind.QuickFix,
    vscode.CodeActionKind.RefactorExtract,
    vscode.CodeActionKind.RefactorRewrite,
  ];

  public async provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeAction[]> {
    if (!isGradleBuildScript(document.uri.fsPath)) {
      return [];
    }

    const actions: vscode.CodeAction[] = [];

    // 1. Diagnostics QuickFixes
    for (const diagnostic of context.diagnostics) {
      if (diagnostic.code === DIAGNOSTIC_CODES.KOTLIN_SINGLE_QUOTE) {
        const text = document.getText(diagnostic.range);
        if (text.startsWith("'") && text.endsWith("'")) {
          const inner = text.slice(1, -1);
          const fix = new vscode.CodeAction(
            'Replace single quotes with double quotes ("...")',
            vscode.CodeActionKind.QuickFix,
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diagnostic.range, `"${inner}"`);
          fix.diagnostics = [diagnostic];
          fix.isPreferred = true;
          actions.push(fix);
        }
      } else if (diagnostic.code === DIAGNOSTIC_CODES.KOTLIN_MISSING_PARENS) {
        const line = document.lineAt(diagnostic.range.start.line).text;
        const match = /(?:^|\s+)(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor)\s+(['"])([^'"]+)\2/.exec(line);
        if (match) {
          const config = match[1];
          const coord = match[3];
          const fullMatch = match[0];
          const matchStart = line.indexOf(fullMatch);
          const replaceRange = new vscode.Range(
            diagnostic.range.start.line,
            matchStart + (fullMatch.startsWith(" ") ? 1 : 0),
            diagnostic.range.start.line,
            matchStart + fullMatch.length,
          );
          const fix = new vscode.CodeAction(
            `Wrap in parentheses: ${config}("${coord}")`,
            vscode.CodeActionKind.QuickFix,
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, replaceRange, `${config}("${coord}")`);
          fix.diagnostics = [diagnostic];
          fix.isPreferred = true;
          actions.push(fix);
        }
      } else if (diagnostic.code === DIAGNOSTIC_CODES.DEPRECATED_CONFIGURATION) {
        const deprecatedName = document.getText(diagnostic.range);
        const replacement =
          deprecatedName === "compile"
            ? "implementation"
            : deprecatedName === "testCompile"
              ? "testImplementation"
              : deprecatedName === "runtime"
                ? "runtimeOnly"
                : "implementation";

        const fix = new vscode.CodeAction(
          `Migrate '${deprecatedName}' to modern '${replacement}'`,
          vscode.CodeActionKind.QuickFix,
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.replace(document.uri, diagnostic.range, replacement);
        fix.diagnostics = [diagnostic];
        fix.isPreferred = true;
        actions.push(fix);
      } else if (diagnostic.code === DIAGNOSTIC_CODES.UNRESOLVED_CATALOG_ACCESSOR) {
        const msg = diagnostic.message;
        const suggestionMatch = /Did you mean '([^']+)'\?/.exec(msg);
        if (suggestionMatch) {
          const suggestion = suggestionMatch[1];
          const fix = new vscode.CodeAction(
            `Change to '${suggestion}'`,
            vscode.CodeActionKind.QuickFix,
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diagnostic.range, suggestion);
          fix.diagnostics = [diagnostic];
          fix.isPreferred = true;
          actions.push(fix);
        }
      }
    }

    // 2. Refactorings
    const lineText = document.lineAt(range.start.line).text;
    const depMatch =
      /(?:^|[^\w$.])(implementation|api|testImplementation|compileOnly|runtimeOnly|testCompileOnly|testRuntimeOnly|annotationProcessor)\s*(?:\(\s*|\s+)(['"])([^'":\s]+):([^'":\s]+):([^'":\s]+)\2(?:\s*\))?/.exec(
        lineText,
      );

    if (depMatch) {
      const config = depMatch[1];
      const quote = depMatch[2];
      const group = depMatch[3];
      const artifact = depMatch[4];
      const version = depMatch[5];
      const fullMatch = depMatch[0];
      const coordinate = `${group}:${artifact}:${version}`;

      const coordIndex = lineText.indexOf(coordinate);
      if (coordIndex !== -1) {
        const coordRange = new vscode.Range(
          range.start.line,
          coordIndex - 1, // include quote
          range.start.line,
          coordIndex + coordinate.length + 1, // include quote
        );

        // 2.a Extract to libs.versions.toml (inline version)
        const tomlAlias = computeTomlAlias(artifact, group);
        const catalogAccessor = tomlAlias.replace(/[-_.]+/g, ".");
        const extractAction = new vscode.CodeAction(
          `Extract dependency to gradle/libs.versions.toml (libs.${catalogAccessor})`,
          vscode.CodeActionKind.RefactorExtract,
        );

        extractAction.command = {
          title: "Extract to Version Catalog",
          command: "gradleDslAssistant.extractToVersionCatalog",
          arguments: [
            document.uri,
            coordRange,
            group,
            artifact,
            version,
            tomlAlias,
            catalogAccessor,
            false,
          ],
        };
        actions.push(extractAction);

        // 2.a-bis Extract with [versions] + version.ref
        const extractWithRefAction = new vscode.CodeAction(
          `Extract to Version Catalog with [versions] ref (libs.${catalogAccessor})`,
          vscode.CodeActionKind.RefactorExtract,
        );

        extractWithRefAction.command = {
          title: "Extract to Version Catalog with [versions] ref",
          command: "gradleDslAssistant.extractToVersionCatalog",
          arguments: [
            document.uri,
            coordRange,
            group,
            artifact,
            version,
            tomlAlias,
            catalogAccessor,
            true,
          ],
        };
        actions.push(extractWithRefAction);

        // 2.b Syntax Conversion (Groovy <-> Kotlin)
        const scriptType = detectScriptType(document.uri.fsPath);
        if (scriptType === "groovy") {
          const convertAction = new vscode.CodeAction(
            `Convert to Kotlin DSL syntax: ${config}("${coordinate}")`,
            vscode.CodeActionKind.RefactorRewrite,
          );
          convertAction.edit = new vscode.WorkspaceEdit();
          const lineRange = new vscode.Range(
            range.start.line,
            lineText.indexOf(fullMatch.trim()),
            range.start.line,
            lineText.length,
          );
          convertAction.edit.replace(
            document.uri,
            lineRange,
            `${config}("${coordinate}")`,
          );
          actions.push(convertAction);
        } else {
          const convertAction = new vscode.CodeAction(
            `Convert to Groovy DSL syntax: ${config} '${coordinate}'`,
            vscode.CodeActionKind.RefactorRewrite,
          );
          convertAction.edit = new vscode.WorkspaceEdit();
          const lineRange = new vscode.Range(
            range.start.line,
            lineText.indexOf(fullMatch.trim()),
            range.start.line,
            lineText.length,
          );
          convertAction.edit.replace(
            document.uri,
            lineRange,
            `${config} '${coordinate}'`,
          );
          actions.push(convertAction);
        }
      }
    }

    return actions;
  }
}

export function computeTomlAlias(artifact: string, group: string): string {
  // Normalize artifact to clean alias
  let alias = artifact.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  if (alias.startsWith("spring-boot-starter-")) {
    alias = alias.replace(/^spring-boot-starter-/, "spring-boot-");
  }
  return alias;
}

export async function executeExtractToVersionCatalog(
  buildDocUri: vscode.Uri,
  coordRange: vscode.Range,
  group: string,
  artifact: string,
  version: string,
  tomlAlias: string,
  catalogAccessor: string,
  useVersionRef = false,
): Promise<void> {
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(buildDocUri);
  const gradleRoot = workspaceFolder
    ? (findGradleProjectRoot(
        path.dirname(buildDocUri.fsPath),
        workspaceFolder.uri.fsPath,
      ) ?? workspaceFolder.uri.fsPath)
    : undefined;
  if (!gradleRoot) {
    vscode.window.showErrorMessage(
      "Cannot extract to version catalog: No Gradle project root or workspace folder found.",
    );
    return;
  }

  const gradleDir = path.join(gradleRoot, "gradle");
  const catalogUri = vscode.Uri.file(path.join(gradleDir, "libs.versions.toml"));

  let existingToml = "";
  try {
    const raw = await vscode.workspace.fs.readFile(catalogUri);
    existingToml = Buffer.from(raw).toString("utf8");
  } catch {
    // File doesn't exist yet, ensure directory exists and initialize standard headers
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(gradleDir));
    existingToml = "[versions]\n\n[libraries]\n\n[plugins]\n";
  }

  const moduleCoord = `${group}:${artifact}`;
  const aliasPattern = new RegExp(`^\\s*${tomlAlias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=`, "m");
  let finalAlias = tomlAlias;
  let finalAccessor = catalogAccessor;
  let shouldInsertEntry = true;

  if (aliasPattern.test(existingToml)) {
    if (existingToml.includes(`"${moduleCoord}"`)) {
      // Same module already defined under this alias; reuse it
      shouldInsertEntry = false;
    } else {
      // Collision with a different module: prefix with last segment of groupId
      const groupTail = group.split(".").at(-1)?.toLowerCase().replace(/[^a-z0-9_-]/g, "-") || "lib";
      finalAlias = `${groupTail}-${tomlAlias}`;
      finalAccessor = finalAlias.replace(/[-_.]+/g, ".");
    }
  }

  if (shouldInsertEntry) {
    let updatedToml = existingToml;
    let tomlEntry: string;

    if (useVersionRef) {
      const verKey = finalAlias;
      const verPattern = new RegExp(`^\\s*${verKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=`, "m");
      if (!verPattern.test(updatedToml)) {
        const verLine = `${verKey} = "${version}"`;
        if (updatedToml.includes("[versions]")) {
          updatedToml = updatedToml.replace(
            /(\[versions\][^\r\n]*)/,
            `$1\n${verLine}`,
          );
        } else {
          updatedToml = `[versions]\n${verLine}\n\n${updatedToml.trim()}\n`;
        }
      }
      tomlEntry = `${finalAlias} = { module = "${moduleCoord}", version.ref = "${verKey}" }`;
    } else {
      tomlEntry = `${finalAlias} = { module = "${moduleCoord}", version = "${version}" }`;
    }

    if (updatedToml.includes("[libraries]")) {
      updatedToml = updatedToml.replace(
        /(\[libraries\][^\r\n]*)/,
        `$1\n${tomlEntry}`,
      );
    } else {
      updatedToml = `${updatedToml.trim()}\n\n[libraries]\n${tomlEntry}\n`;
    }

    await vscode.workspace.fs.writeFile(
      catalogUri,
      Buffer.from(updatedToml, "utf8"),
    );
  }

  // Replace coordinate in build script with libs.<accessor>
  const edit = new vscode.WorkspaceEdit();
  edit.replace(buildDocUri, coordRange, `libs.${finalAccessor}`);
  await vscode.workspace.applyEdit(edit);

  vscode.window.showInformationMessage(
    `Extracted ${moduleCoord}:${version} to libs.${finalAccessor} in gradle/libs.versions.toml.`,
  );
}
