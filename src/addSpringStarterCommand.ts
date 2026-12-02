import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { detectScriptType, isGradleBuildScript } from "./gradleCompletions";
import { findGradleProjectRoot } from "./gradleModel";
import {
  RankedSpringStarter,
  SpringProjectContext,
  analyzeSpringProjectContext,
  fetchSpringStarters,
  mapScopeToGradleConfiguration,
  resolveInitializrDependenciesForStack,
  scoreAndSortStarters,
} from "./springInitializr";

export async function executeAddSpringStarterCommand(
  outputChannel?: vscode.OutputChannel,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isGradleBuildScript(editor.document.uri.fsPath)) {
    vscode.window.showInformationMessage(
      "Open a Gradle build script (build.gradle or build.gradle.kts) before adding Spring Boot starters.",
    );
    return;
  }

  const buildText = editor.document.getText();
  const catalogText = readLocalLibsToml(editor.document.uri);
  const context = analyzeSpringProjectContext(buildText, catalogText);

  let fetched: { bootVersion: string; starters: ReturnType<typeof scoreAndSortStarters> };
  try {
    fetched = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Loading Spring Boot starters${context.bootVersion ? ` (Boot ${context.bootVersion})` : ""}...`,
        cancellable: true,
      },
      async () => {
        const res = await fetchSpringStarters(context.bootVersion);
        return {
          bootVersion: res.bootVersion,
          starters: scoreAndSortStarters(res.starters, context),
        };
      },
    );
  } catch (error) {
    vscode.window.showErrorMessage(
      `Could not load Spring Boot starters from start.spring.io: ${
        error instanceof Error ? error.message : "Unknown error"
      }`,
    );
    return;
  }

  const selected = await promptForSpringStarters(fetched.starters, fetched.bootVersion, context);
  if (!selected || selected.length === 0) {
    return;
  }

  const scriptType = detectScriptType(editor.document.uri.fsPath);
  const selectedIds = selected.map((s) => s.starter.id);

  // Ask start.spring.io to resolve stack-adapted coordinates (e.g. webmvc/webflux variants + BOMs),
  // falling back to local adaptStarterForContext if offline or unavailable.
  const resolved = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Resolving stack-compatible Spring starter coordinates...",
      cancellable: false,
    },
    async () =>
      resolveInitializrDependenciesForStack(
        fetched.bootVersion,
        selectedIds,
        context,
      ),
  );

  const snippets = resolved
    ? formatResolvedSnippets(resolved, scriptType)
    : buildStarterSnippets(selected, context, scriptType);

  if (snippets.length === 0) {
    return;
  }

  await insertSnippetsIntoDependencies(editor, snippets);

  const names = selected.map((s) => s.starter.name).join(", ");
  vscode.window.showInformationMessage(
    `Added Spring Boot starter(s): ${names}`,
  );
  outputChannel?.appendLine(
    `Added Spring Boot starter(s) in ${editor.document.fileName}: ${snippets.join(" | ")}`,
  );
}

export function formatResolvedSnippets(
  resolved: {
    dependencies: { configuration: string; groupId: string; artifactId: string }[];
    boms: { groupId: string; artifactId: string; version: string }[];
  },
  scriptType: "groovy" | "kotlin",
): string[] {
  const lines: string[] = [];
  for (const bom of resolved.boms) {
    const fullBom = `${bom.groupId}:${bom.artifactId}:${bom.version}`;
    lines.push(
      scriptType === "kotlin"
        ? `implementation(platform("${fullBom}"))`
        : `implementation platform('${fullBom}')`,
    );
  }
  for (const dep of resolved.dependencies) {
    const coord = `${dep.groupId}:${dep.artifactId}`;
    lines.push(
      scriptType === "kotlin"
        ? `${dep.configuration}("${coord}")`
        : `${dep.configuration} '${coord}'`,
    );
  }
  return lines;
}

export function buildStarterSnippets(
  selected: RankedSpringStarter[],
  context: SpringProjectContext,
  scriptType: "groovy" | "kotlin",
): string[] {
  const lines: string[] = [];
  const addedBoms = new Set<string>(context.declaredBoms);

  for (const item of selected) {
    const { starter } = item;
    if (starter.bom) {
      const bomCoord = `${starter.bom.groupId}:${starter.bom.artifactId}`;
      const alreadyDeclared = Array.from(addedBoms).some((b) => b.startsWith(bomCoord));
      if (!alreadyDeclared) {
        addedBoms.add(bomCoord);
        const fullBom = `${bomCoord}:${starter.bom.version}`;
        lines.push(
          scriptType === "kotlin"
            ? `implementation(platform("${fullBom}"))`
            : `implementation platform('${fullBom}')`,
        );
      }
    }

    const config = mapScopeToGradleConfiguration(starter.scope);
    const coord = `${starter.groupId}:${starter.artifactId}`;
    lines.push(
      scriptType === "kotlin" ? `${config}("${coord}")` : `${config} '${coord}'`,
    );
  }

  return lines;
}

async function promptForSpringStarters(
  ranked: RankedSpringStarter[],
  bootVersion: string,
  context: SpringProjectContext,
): Promise<RankedSpringStarter[] | undefined> {
  const stackHints: string[] = [];
  if (context.hasWebMvc) stackHints.push("Spring Web");
  if (context.hasWebFlux) stackHints.push("WebFlux");
  if (context.hasDataJpa) stackHints.push("Data JPA");
  const stackLabel = stackHints.length > 0 ? ` • Detected: ${stackHints.join(", ")}` : "";

  const items: (vscode.QuickPickItem & { ranked: RankedSpringStarter })[] = ranked.map(
    (entry) => {
      const { starter, installed, recommendedReason, warningReason } = entry;
      const prefix = installed
        ? "$(check) "
        : recommendedReason
          ? "$(sparkle) "
          : "";
      const detailParts: string[] = [];
      if (installed) detailParts.push("Already installed");
      if (recommendedReason) detailParts.push(`★ ${recommendedReason}`);
      if (warningReason) detailParts.push(`⚠ ${warningReason}`);
      if (starter.bom) detailParts.push(`BOM: ${starter.bom.artifactId}:${starter.bom.version}`);
      if (starter.description) detailParts.push(starter.description);

      return {
        label: `${prefix}${starter.name}`,
        description: `${starter.groupId}:${starter.artifactId} • ${starter.groupName}`,
        detail: detailParts.join(" — "),
        ranked: entry,
      };
    },
  );

  const picks = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    matchOnDescription: true,
    matchOnDetail: true,
    title: `Add Spring Boot Starters (Boot ${bootVersion}${stackLabel})`,
    placeHolder:
      "Search starters by name, technology or keyword (e.g. mcp, web, security, postgres, actuator)...",
  });

  return picks?.map((p) => p.ranked);
}

function readLocalLibsToml(buildDocUri: vscode.Uri): string {
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(buildDocUri);
  if (!workspaceFolder) {
    return "";
  }
  const root =
    findGradleProjectRoot(path.dirname(buildDocUri.fsPath), workspaceFolder.uri.fsPath) ??
    workspaceFolder.uri.fsPath;
  const tomlPath = path.join(root, "gradle", "libs.versions.toml");
  try {
    return fs.existsSync(tomlPath) ? fs.readFileSync(tomlPath, "utf8") : "";
  } catch {
    return "";
  }
}

async function insertSnippetsIntoDependencies(
  editor: vscode.TextEditor,
  snippets: string[],
): Promise<void> {
  const doc = editor.document;
  const text = doc.getText();
  const blockMatch = /\bdependencies\s*\{/.exec(text);

  if (blockMatch) {
    const startOffset = blockMatch.index + blockMatch[0].length;
    let depth = 1;
    let closeOffset = -1;
    for (let i = startOffset; i < text.length; i++) {
      if (text[i] === "{") depth += 1;
      else if (text[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closeOffset = i;
          break;
        }
      }
    }

    if (closeOffset >= 0) {
      const closePos = doc.positionAt(closeOffset);
      const lineText = doc.lineAt(closePos.line).text;
      const baseIndent = lineText.match(/^(\s*)/)?.[1] ?? "";
      const innerIndent = `${baseIndent}    `;
      const blockBody = text.slice(startOffset, closeOffset);
      const insertBlock = snippets.map((s) => `${innerIndent}${s}`).join("\n");

      await editor.edit((editBuilder) => {
        if (blockBody.trim().length === 0) {
          editBuilder.replace(
            new vscode.Range(doc.positionAt(startOffset), closePos),
            `\n${insertBlock}\n${baseIndent}`,
          );
        } else {
          const lineBeforeClose = doc.lineAt(closePos.line).text.slice(0, closePos.character);
          if (lineBeforeClose.trim().length === 0) {
            const insertPos = new vscode.Position(closePos.line, 0);
            editBuilder.insert(insertPos, `${insertBlock}\n`);
          } else {
            editBuilder.insert(closePos, `\n${insertBlock}\n${baseIndent}`);
          }
        }
      });
      return;
    }
  }

  // Fallback: append a dependencies block
  const lastLine = doc.lineAt(doc.lineCount - 1);
  const endPos = lastLine.range.end;
  const insertBlock = snippets.map((s) => `    ${s}`).join("\n");
  await editor.edit((editBuilder) => {
    editBuilder.insert(endPos, `\ndependencies {\n${insertBlock}\n}\n`);
  });
}
