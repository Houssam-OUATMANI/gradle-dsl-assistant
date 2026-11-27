import * as path from "node:path";
import * as vscode from "vscode";
import {
  POPULAR_MAVEN_DEPENDENCIES,
  MavenArtifact,
  searchMavenCentral,
} from "./mavenCentral";
import { detectScriptType, isGradleBuildScript } from "./gradleCompletions";

const CONFIGURATION_OPTIONS = [
  {
    label: "implementation",
    description: "Compile and runtime dependency for production sources",
    picked: true,
  },
  {
    label: "api",
    description: "Exported dependency transitively exposed to consumers (java-library)",
  },
  {
    label: "testImplementation",
    description: "Dependency for compiling and running test suites",
  },
  {
    label: "compileOnly",
    description: "Compile-time only dependency (not included at runtime)",
  },
  {
    label: "runtimeOnly",
    description: "Runtime-only dependency (e.g. database drivers, logger backends)",
  },
  {
    label: "testCompileOnly",
    description: "Compile-time only dependency for tests",
  },
  {
    label: "testRuntimeOnly",
    description: "Runtime-only dependency for tests",
  },
  {
    label: "annotationProcessor",
    description: "Annotation processor (e.g. Lombok, MapStruct)",
  },
  {
    label: "testAnnotationProcessor",
    description: "Annotation processor for test sources",
  },
];

export async function executeAddDependencyCommand(
  outputChannel?: vscode.OutputChannel,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isGradleBuildScript(editor.document.uri.fsPath)) {
    vscode.window.showInformationMessage(
      "Open a Gradle build script (build.gradle or build.gradle.kts) before adding dependencies.",
    );
    return;
  }

  const selectedArtifact = await promptForMavenArtifact();
  if (!selectedArtifact) {
    return;
  }

  const selectedConfig = await vscode.window.showQuickPick(
    CONFIGURATION_OPTIONS,
    {
      placeHolder: `Select configuration for ${selectedArtifact.group}:${selectedArtifact.artifact}`,
      title: "Gradle Dependency Configuration",
    },
  );
  if (!selectedConfig) {
    return;
  }

  const scriptType = detectScriptType(editor.document.uri.fsPath);
  const coordinate = `${selectedArtifact.group}:${selectedArtifact.artifact}:${selectedArtifact.latestVersion}`;
  const dependencySnippet =
    scriptType === "kotlin"
      ? `${selectedConfig.label}("${coordinate}")`
      : `${selectedConfig.label} '${coordinate}'`;

  await insertDependency(editor, dependencySnippet);

  vscode.window.showInformationMessage(
    `Added ${coordinate} to ${path.basename(editor.document.fileName)}.`,
  );
  outputChannel?.appendLine(
    `Added dependency: ${dependencySnippet} in ${editor.document.fileName}`,
  );
}

function promptForMavenArtifact(): Promise<MavenArtifact | undefined> {
  return new Promise((resolve) => {
    const quickPick = vscode.window.createQuickPick<
      vscode.QuickPickItem & { artifact?: MavenArtifact }
    >();
    quickPick.title = "Add Dependency from Maven Central";
    quickPick.placeholder =
      "Search dependencies by keyword or group (e.g. spring-boot, guava, jackson)...";
    quickPick.matchOnDescription = true;
    quickPick.matchOnDetail = true;

    const toQuickPickItems = (
      artifacts: MavenArtifact[],
    ): (vscode.QuickPickItem & { artifact: MavenArtifact })[] =>
      artifacts.map((artifact) => ({
        label: `${artifact.group}:${artifact.artifact}`,
        description: artifact.latestVersion,
        detail: `Packaging: ${artifact.packaging}${artifact.versionCount ? ` • ${artifact.versionCount} published versions` : ""} • Maven Central`,
        artifact,
      }));

    quickPick.items = toQuickPickItems(POPULAR_MAVEN_DEPENDENCIES);

    let debounceTimer: NodeJS.Timeout | undefined;

    quickPick.onDidChangeValue((value) => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      const trimmed = value.trim();
      if (trimmed.length < 2) {
        quickPick.items = toQuickPickItems(
          trimmed.length === 0
            ? POPULAR_MAVEN_DEPENDENCIES
            : POPULAR_MAVEN_DEPENDENCIES.filter(
                (d) =>
                  d.artifact.toLowerCase().includes(trimmed.toLowerCase()) ||
                  d.group.toLowerCase().includes(trimmed.toLowerCase()),
              ),
        );
        quickPick.busy = false;
        return;
      }

      quickPick.busy = true;
      debounceTimer = setTimeout(async () => {
        try {
          const results = await searchMavenCentral(
            { coordinatePrefix: trimmed, keyword: trimmed },
            30,
          );
          if (quickPick.value.trim() === trimmed) {
            quickPick.items = toQuickPickItems(results);
          }
        } catch {
          // If search fails, keep existing items
        } finally {
          quickPick.busy = false;
        }
      }, 300);
    });

    quickPick.onDidAccept(() => {
      const selected = quickPick.selectedItems[0];
      quickPick.hide();
      resolve(selected?.artifact);
    });

    quickPick.onDidHide(() => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      quickPick.dispose();
      resolve(undefined);
    });

    quickPick.show();
  });
}

export async function insertDependency(
  editor: vscode.TextEditor,
  dependencyLine: string,
): Promise<void> {
  const document = editor.document;
  const fullText = document.getText();
  const dependenciesBlockRegex = /\bdependencies\s*\{/g;
  let match: RegExpExecArray | null;
  let targetPosition: vscode.Position | undefined;
  let indent = "    ";

  // Check if cursor is already inside dependencies block
  const cursorOffset = document.offsetAt(editor.selection.active);

  while ((match = dependenciesBlockRegex.exec(fullText)) !== null) {
    const blockStart = match.index + match[0].length;
    let depth = 1;
    let closingIndex = -1;
    for (let i = blockStart; i < fullText.length; i += 1) {
      if (fullText[i] === "{") {
        depth += 1;
      } else if (fullText[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closingIndex = i;
          break;
        }
      }
    }

    if (closingIndex !== -1) {
      if (cursorOffset >= blockStart && cursorOffset <= closingIndex) {
        // Cursor is inside this dependencies block!
        const line = document.lineAt(editor.selection.active.line);
        if (line.text.trim().length === 0) {
          // Current line is empty, insert right here
          targetPosition = new vscode.Position(line.lineNumber, 0);
          indent = line.text;
        } else {
          // Insert after current line
          targetPosition = new vscode.Position(line.lineNumber + 1, 0);
          indent = line.text.match(/^(\s*)/)?.[1] ?? "    ";
        }
        break;
      } else if (!targetPosition) {
        // Fallback: end of this dependencies block (just before closing '}')
        const closingPos = document.positionAt(closingIndex);
        targetPosition = new vscode.Position(closingPos.line, 0);
        indent = "    ";
      }
    }
  }

  await editor.edit((editBuilder) => {
    if (targetPosition) {
      editBuilder.insert(targetPosition, `${indent}${dependencyLine}\n`);
    } else {
      // No dependencies block found, append to document
      const lastLine = document.lineAt(document.lineCount - 1);
      const textToAppend = `\ndependencies {\n    ${dependencyLine}\n}\n`;
      editBuilder.insert(lastLine.range.end, textToAppend);
    }
  });
}
