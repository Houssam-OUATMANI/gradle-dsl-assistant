import * as path from "node:path";
import * as vscode from "vscode";
import {
  GradleProjectModel,
  GradleVersionCatalog,
  discoverGradleProjectModel,
  findGradleProjectRoot,
} from "./gradleModel";
import {
  detectScriptType,
  getGradleCompletionReplacementStart,
  getGradleCompletions,
  isGradleBuildScript,
  isGradleSettingsScript,
} from "./gradleCompletions";
import {
  getCachedMavenSuggestions,
  parseDependencyQuery,
  searchMavenCentral,
} from "./mavenCentral";
import { GradleHoverProvider } from "./gradleHover";
import { GradleDefinitionProvider } from "./gradleDefinition";
import { GradleStatusBar } from "./statusBar";
import { loadLocalVersionCatalogs } from "./versionCatalogParser";
import { executeAddDependencyCommand } from "./addDependencyCommand";
import { executeAddSpringStarterCommand } from "./addSpringStarterCommand";
import {
  GradleDependencyCodeLensProvider,
  executeUpdateAllDependencies,
  executeUpdateDependencyVersion,
} from "./dependencyUpdateCodeLens";
import {
  getTomlCompletions,
  isVersionCatalogFile,
  parseTomlDependencyQuery,
} from "./versionCatalogIntel";
import { GradleDiagnosticsManager } from "./gradleDiagnostics";
import {
  GradleCodeActionProvider,
  executeExtractToVersionCatalog,
} from "./gradleCodeActions";

let outputChannel: vscode.OutputChannel | undefined;
let statusBar: GradleStatusBar | undefined;
let syncTimer: NodeJS.Timeout | undefined;
let syncInProgress: Promise<void> | undefined;
const projectModels = new Map<string, GradleProjectModel[]>();
const localVersionCatalogs = new Map<string, Record<string, GradleVersionCatalog>>();
const mavenSuggestionTimers = new Map<string, NodeJS.Timeout>();
const mavenRefreshes = new Map<
  string,
  { coordinatePrefix: string; request: Promise<void> }
>();
const MAVEN_SUGGESTION_DEBOUNCE_MS = 250;

export function activate(context: vscode.ExtensionContext): void {
  outputChannel = vscode.window.createOutputChannel("Gradle DSL Assistant");
  statusBar = new GradleStatusBar();
  statusBar.show();
  context.subscriptions.push(outputChannel, statusBar);

  if (!vscode.workspace.isTrusted) {
    statusBar.setUntrusted();
  }

  const languageFilters: vscode.DocumentFilter[] = [
    { scheme: "file", language: "groovy" },
    { scheme: "file", language: "gradle" },
    { scheme: "file", language: "kotlin" },
    { scheme: "file", language: "kotlin-script" },
    { scheme: "file", pattern: "**/*.gradle" },
    { scheme: "file", pattern: "**/*.gradle.kts" },
    { scheme: "file", pattern: "**/*.versions.toml" },
  ];

  const completionProvider = vscode.languages.registerCompletionItemProvider(
    languageFilters,
    {
      async provideCompletionItems(document, position, token) {
        const isCatalog = isVersionCatalogFile(document.uri.fsPath);
        if (!isGradleBuildScript(document.uri.fsPath) && !isCatalog) {
          return [];
        }

        const textBeforeCursor = document.getText(
          new vscode.Range(new vscode.Position(0, 0), position),
        );

        if (isCatalog) {
          const tomlQuery = parseTomlDependencyQuery(textBeforeCursor);
          let tomlArtifacts = tomlQuery
            ? getCachedMavenSuggestions(
                tomlQuery,
                vscode.workspace
                  .getConfiguration("gradleDslAssistant", document.uri)
                  .get("mavenSearchLimit", 30),
              )
            : [];
          if (
            tomlQuery &&
            tomlArtifacts.length === 0 &&
            vscode.workspace
              .getConfiguration("gradleDslAssistant", document.uri)
              .get("mavenSearch", true) &&
            (Boolean(tomlQuery.groupPrefix) ||
              Boolean(tomlQuery.keyword && tomlQuery.keyword.trim().length >= 2))
          ) {
            try {
              tomlArtifacts = await searchMavenCentral(
                tomlQuery,
                vscode.workspace
                  .getConfiguration("gradleDslAssistant", document.uri)
                  .get("mavenSearchLimit", 30),
              );
            } catch {
              // Ignore fetch errors in TOML completion
            }
          }
          const currentLine = textBeforeCursor.slice(
            textBeforeCursor.lastIndexOf("\n") + 1,
          );
          const quoteStart = currentLine.lastIndexOf('"') + 1;
          const sqStart = currentLine.lastIndexOf("'") + 1;
          const startCharacter = Math.max(quoteStart, sqStart);
          const range = new vscode.Range(
            position.line,
            startCharacter,
            position.line,
            position.character,
          );
          return getTomlCompletions(
            textBeforeCursor,
            document.getText(),
            tomlArtifacts,
          ).map((c) => {
            const item = new vscode.CompletionItem(c.label, completionKind(c.kind));
            item.detail = c.detail;
            if (c.filterText) item.filterText = c.filterText;
            item.insertText = c.insertText;
            item.range = range;
            item.sortText = c.sortText;
            return item;
          });
        }
        const projectRoot = getProjectRoot(document.uri);
        const project = projectRoot
          ? getProjectModel(projectRoot, path.dirname(document.uri.fsPath))
          : undefined;
        const dependencyQuery = parseDependencyQuery(textBeforeCursor);
        if (token.isCancellationRequested) {
          return [];
        }
        let mavenArtifacts = dependencyQuery
          ? getCachedMavenSuggestions(
              dependencyQuery,
              vscode.workspace
                .getConfiguration("gradleDslAssistant", document.uri)
                .get("mavenSearchLimit", 30),
            )
          : [];

        if (
          dependencyQuery &&
          mavenArtifacts.length === 0 &&
          vscode.workspace
            .getConfiguration("gradleDslAssistant", document.uri)
            .get("mavenSearch", true) &&
          (dependencyQuery.isVersionQuery ||
            Boolean(dependencyQuery.groupPrefix) ||
            Boolean(dependencyQuery.keyword && dependencyQuery.keyword.trim().length >= 2))
        ) {
          try {
            statusBar?.setSearchingMaven(
              dependencyQuery.keyword ?? dependencyQuery.groupPrefix ?? "Maven",
            );
            mavenArtifacts = await searchMavenCentral(
              dependencyQuery,
              vscode.workspace
                .getConfiguration("gradleDslAssistant", document.uri)
                .get("mavenSearchLimit", 30),
            );
          } catch {
            // Ignore fetch error in completions
          } finally {
            statusBar?.clearSearchingMaven();
          }
        } else if (dependencyQuery) {
          loadMavenSuggestions(dependencyQuery, document.uri);
        }

        if (token.isCancellationRequested) {
          return [];
        }

        const currentLine = textBeforeCursor.slice(
          textBeforeCursor.lastIndexOf("\n") + 1,
        );
        const startCharacter = getGradleCompletionReplacementStart(
          currentLine,
          dependencyQuery?.coordinatePrefix,
        );
        const range = new vscode.Range(
          position.line,
          startCharacter,
          position.line,
          position.character,
        );

        const scriptType = detectScriptType(document.uri.fsPath);
        const scriptRole = isGradleSettingsScript(document.uri.fsPath)
          ? "settings"
          : "build";
        return getGradleCompletions(
          textBeforeCursor,
          project,
          mavenArtifacts,
          scriptType,
          scriptRole,
        ).map((completion) => {
          const item = new vscode.CompletionItem(
            completion.label,
            completionKind(completion.kind),
          );
          item.detail = completion.detail;
          if (completion.filterText) {
            item.filterText = completion.filterText;
          }
          item.insertText =
            completion.insertTextFormat === "snippet"
              ? new vscode.SnippetString(completion.insertText)
              : completion.insertText;
          item.range = range;
          item.sortText = completion.sortText;
          return item;
        });
      },
    },
    ".",
    ":",
    "'",
    '"',
  );

  const hoverProvider = vscode.languages.registerHoverProvider(
    languageFilters,
    new GradleHoverProvider(
      (uri) => {
        const root = getProjectRoot(uri);
        return root ? getProjectModel(root, path.dirname(uri.fsPath)) : undefined;
      },
      (uri) => getProjectRoot(uri),
    ),
  );

  const definitionProvider = vscode.languages.registerDefinitionProvider(
    languageFilters,
    new GradleDefinitionProvider((uri) => getProjectRoot(uri)),
  );

  const refreshCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.refreshModel",
    async () =>
      refreshGradleModel(
        vscode.window.activeTextEditor?.document.uri,
        true,
      ),
  );
  const addDependencyCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.addDependency",
    async () => executeAddDependencyCommand(outputChannel),
  );
  const addSpringStarterCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.addSpringStarter",
    async () => executeAddSpringStarterCommand(outputChannel),
  );
  const diagnosticsManager = new GradleDiagnosticsManager();
  const codeLensProvider = new GradleDependencyCodeLensProvider();

  const runLint = (doc: vscode.TextDocument): void => {
    if (!isGradleBuildScript(doc.uri.fsPath) && !isVersionCatalogFile(doc.uri.fsPath)) {
      return;
    }
    const enabled = vscode.workspace
      .getConfiguration("gradleDslAssistant", doc.uri)
      .get("enableLinting", true);
    if (!enabled) {
      diagnosticsManager.clear(doc.uri);
      return;
    }
    const root = getProjectRoot(doc.uri);
    const catalogMap = root ? localVersionCatalogs.get(normalizePath(root)) : undefined;
    const catalogs = catalogMap ? Object.values(catalogMap) : undefined;
    diagnosticsManager.updateDiagnostics(doc, catalogs);
  };

  const configurationListener = vscode.workspace.onDidChangeConfiguration(
    (event) => {
      if (
        event.affectsConfiguration("gradleDslAssistant.autoSync") ||
        event.affectsConfiguration("gradleDslAssistant.syncTimeout")
      ) {
        if (isAutoSyncEnabled()) {
          scheduleGradleRefresh();
        }
      }
      if (event.affectsConfiguration("gradleDslAssistant.enableLinting")) {
        vscode.workspace.textDocuments.forEach(runLint);
      }
      if (event.affectsConfiguration("gradleDslAssistant.enableCodeLens")) {
        codeLensProvider.refresh();
      }
    },
  );
  const buildFileWatcher = vscode.workspace.createFileSystemWatcher(
    "**/{build.gradle,build.gradle.kts,settings.gradle,settings.gradle.kts,gradle.properties,gradle-wrapper.properties,*.versions.toml}",
  );
  const onFileChanged = (uri: vscode.Uri): void => {
    const root = getProjectRoot(uri);
    if (root) {
      localVersionCatalogs.set(
        normalizePath(root),
        loadLocalVersionCatalogs(root),
      );
    }
    vscode.workspace.textDocuments.forEach(runLint);
    scheduleGradleRefresh(uri);
  };
  const fileListeners = [
    buildFileWatcher.onDidChange(onFileChanged),
    buildFileWatcher.onDidCreate(onFileChanged),
    buildFileWatcher.onDidDelete(onFileChanged),
  ];
  const trustListener = vscode.workspace.onDidGrantWorkspaceTrust(() =>
    scheduleGradleRefresh(),
  );
  const mavenSuggestionListener = vscode.workspace.onDidChangeTextDocument(
    ({ document, contentChanges }) => {
      if (
        contentChanges.length !== 1 ||
        contentChanges[0].text.length !== 1 ||
        contentChanges[0].rangeLength !== 0 ||
        !isGradleBuildScript(document.uri.fsPath)
      ) {
        return;
      }

      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.uri.toString() !== document.uri.toString()) {
        return;
      }
      const key = document.uri.toString();
      const previousTimer = mavenSuggestionTimers.get(key);
      if (previousTimer) {
        clearTimeout(previousTimer);
        mavenSuggestionTimers.delete(key);
      }

      const position = editor.selection.active;
      const textBeforeCursor = document.getText(
        new vscode.Range(new vscode.Position(0, 0), position),
      );
      if (
        !vscode.workspace
          .getConfiguration("gradleDslAssistant", document.uri)
          .get("mavenSearch", true) ||
        !parseDependencyQuery(textBeforeCursor)
      ) {
        return;
      }

      const timer = setTimeout(() => {
        mavenSuggestionTimers.delete(key);
        const activeEditor = vscode.window.activeTextEditor;
        if (activeEditor?.document.uri.toString() !== key) {
          return;
        }

        const query = parseDependencyQuery(
          activeEditor.document.getText(
            new vscode.Range(
              new vscode.Position(0, 0),
              activeEditor.selection.active,
            ),
          ),
        );
        if (!query) {
          return;
        }

        loadMavenSuggestions(query, activeEditor.document.uri);
        void vscode.commands
          .executeCommand("editor.action.triggerSuggest")
          .then(undefined, (error: unknown) => {
            outputChannel?.appendLine(
              `Could not show Maven suggestions: ${
                error instanceof Error ? error.message : "Unknown error"
              }`,
            );
          });
      }, MAVEN_SUGGESTION_DEBOUNCE_MS);
      mavenSuggestionTimers.set(key, timer);
    },
  );

  const codeLensRegistration = vscode.languages.registerCodeLensProvider(
    languageFilters,
    codeLensProvider,
  );

  const codeActionProvider = new GradleCodeActionProvider();
  const codeActionRegistration = vscode.languages.registerCodeActionsProvider(
    languageFilters,
    codeActionProvider,
    {
      providedCodeActionKinds: GradleCodeActionProvider.providedCodeActionKinds,
    },
  );

  const lintOpenListener = vscode.workspace.onDidOpenTextDocument(runLint);
  const lintChangeListener = vscode.workspace.onDidChangeTextDocument(({ document }) =>
    runLint(document),
  );
  const lintCloseListener = vscode.workspace.onDidCloseTextDocument((doc) =>
    diagnosticsManager.clear(doc.uri),
  );

  // Lint currently open documents
  vscode.workspace.textDocuments.forEach(runLint);

  const updateDependencyCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.updateDependencyVersion",
    async (
      uri: vscode.Uri,
      range: vscode.Range,
      newVersion: string,
      group?: string,
      artifact?: string,
    ) => {
      await executeUpdateDependencyVersion(uri, range, newVersion, group, artifact);
    },
  );

  const updateAllDependenciesCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.updateAllDependencies",
    async (
      uri: vscode.Uri,
      updates: { range: vscode.Range; newVersion: string }[],
    ) => {
      await executeUpdateAllDependencies(uri, updates);
    },
  );

  const extractCatalogCommand = vscode.commands.registerCommand(
    "gradleDslAssistant.extractToVersionCatalog",
    async (
      buildDocUri: vscode.Uri,
      coordRange: vscode.Range,
      group: string,
      artifact: string,
      version: string,
      tomlAlias: string,
      catalogAccessor: string,
      useVersionRef?: boolean,
    ) => {
      await executeExtractToVersionCatalog(
        buildDocUri,
        coordRange,
        group,
        artifact,
        version,
        tomlAlias,
        catalogAccessor,
        useVersionRef,
      );
    },
  );

  context.subscriptions.push(
    completionProvider,
    hoverProvider,
    definitionProvider,
    codeLensRegistration,
    codeActionRegistration,
    diagnosticsManager,
    refreshCommand,
    addDependencyCommand,
    addSpringStarterCommand,
    updateDependencyCommand,
    updateAllDependenciesCommand,
    extractCatalogCommand,
    configurationListener,
    buildFileWatcher,
    ...fileListeners,
    trustListener,
    mavenSuggestionListener,
    lintOpenListener,
    lintChangeListener,
    lintCloseListener,
  );

  if (isAutoSyncEnabled()) {
    scheduleGradleRefresh();
  }
}

export async function deactivate(): Promise<void> {
  if (syncTimer) {
    clearTimeout(syncTimer);
  }
  for (const timer of mavenSuggestionTimers.values()) {
    clearTimeout(timer);
  }
  mavenSuggestionTimers.clear();
  mavenRefreshes.clear();
  localVersionCatalogs.clear();
  statusBar?.dispose();
  await syncInProgress;
}

function loadMavenSuggestions(
  query: NonNullable<ReturnType<typeof parseDependencyQuery>>,
  documentUri: vscode.Uri,
): void {
  const configuration = vscode.workspace.getConfiguration(
    "gradleDslAssistant",
    documentUri,
  );
  if (!configuration.get("mavenSearch", true)) {
    return;
  }

  // Only perform network request if query has at least 2 chars, or is a version query, or has group
  const shouldFetchRemote =
    query.isVersionQuery ||
    Boolean(query.groupPrefix) ||
    Boolean(query.keyword && query.keyword.trim().length >= 2);

  if (!shouldFetchRemote) {
    return;
  }

  const documentKey = documentUri.toString();
  const previous = mavenRefreshes.get(documentKey);
  if (previous?.coordinatePrefix === query.coordinatePrefix) {
    return;
  }

  const searchIndicator = query.isVersionQuery
    ? `${query.groupPrefix}:${query.artifactPrefix}`
    : (query.keyword ?? query.groupPrefix ?? "dependencies");
  statusBar?.setSearchingMaven(searchIndicator);

  const request = searchMavenCentral(
    query,
    configuration.get("mavenSearchLimit", 30),
  )
    .then((artifacts) => {
      const searchDesc = query.isVersionQuery
        ? `versions for ${query.groupPrefix}:${query.artifactPrefix}`
        : `${query.groupPrefix ?? query.keyword ?? ""}:${query.artifactPrefix ?? ""}`;
      outputChannel?.appendLine(
        `Maven Central: ${artifacts.length} results for ${searchDesc}`,
      );
      const activeEditor = vscode.window.activeTextEditor;
      if (
        mavenRefreshes.get(documentKey)?.request === request &&
        isActiveMavenQuery(activeEditor, documentKey, query.coordinatePrefix)
      ) {
        void refreshMavenCompletion(documentKey, query.coordinatePrefix).catch(
          (error: unknown) => {
            outputChannel?.appendLine(
              `Could not refresh Maven suggestions: ${
                error instanceof Error ? error.message : "Unknown error"
              }`,
            );
          },
        );
      }
    })
    .catch((error: unknown) => {
      outputChannel?.appendLine(
        `Maven Central search failed: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    })
    .finally(() => {
      statusBar?.clearSearchingMaven();
      if (mavenRefreshes.get(documentKey)?.request === request) {
        mavenRefreshes.delete(documentKey);
      }
    });
  mavenRefreshes.set(documentKey, {
    coordinatePrefix: query.coordinatePrefix,
    request,
  });
}

async function refreshMavenCompletion(
  documentKey: string,
  coordinatePrefix: string,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!isActiveMavenQuery(editor, documentKey, coordinatePrefix)) {
    return;
  }

  await vscode.commands.executeCommand("editor.action.hideSuggestWidget");
  const currentEditor = vscode.window.activeTextEditor;
  if (isActiveMavenQuery(currentEditor, documentKey, coordinatePrefix)) {
    await vscode.commands.executeCommand("editor.action.triggerSuggest");
  }
}

function isActiveMavenQuery(
  editor: vscode.TextEditor | undefined,
  documentKey: string,
  coordinatePrefix: string,
): editor is vscode.TextEditor {
  return (
    editor?.document.uri.toString() === documentKey &&
    parseDependencyQuery(
      editor.document.getText(
        new vscode.Range(
          new vscode.Position(0, 0),
          editor.selection.active,
        ),
      ),
    )?.coordinatePrefix === coordinatePrefix
  );
}

function scheduleGradleRefresh(sourceUri?: vscode.Uri): void {
  if (!vscode.workspace.isTrusted || !isAutoSyncEnabled()) {
    return;
  }
  if (syncTimer) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(() => {
    syncTimer = undefined;
    void refreshGradleModel(sourceUri);
  }, 1000);
}

async function refreshGradleModel(
  sourceUri?: vscode.Uri,
  notifyUser = false,
): Promise<void> {
  if (syncInProgress) {
    await syncInProgress;
    return;
  }
  if (!vscode.workspace.isTrusted) {
    statusBar?.setUntrusted();
    const trustAction = "Manage Workspace Trust";
    const selected = await vscode.window.showWarningMessage(
      "Gradle DSL completion runs Gradle project configuration code. Trust this workspace before continuing.",
      trustAction,
    );
    if (selected === trustAction) {
      await vscode.commands.executeCommand("workbench.trust.manage");
    }
    return;
  }

  const workspaceFolder =
    (sourceUri && vscode.workspace.getWorkspaceFolder(sourceUri)) ??
    vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    if (notifyUser) {
      vscode.window.showInformationMessage(
        "Open a Gradle workspace before refreshing the Gradle DSL model.",
      );
    }
    return;
  }
  const sourcePath = sourceUri
    ? path.dirname(sourceUri.fsPath)
    : workspaceFolder.uri.fsPath;
  const projectRoot = findGradleProjectRoot(
    sourcePath,
    workspaceFolder.uri.fsPath,
  );
  if (!projectRoot) {
    if (notifyUser) {
      vscode.window.showInformationMessage(
        "No Gradle project was found in this workspace folder.",
      );
    }
    return;
  }

  // Pre-load local version catalogs immediately
  const rootKey = normalizePath(projectRoot);
  localVersionCatalogs.set(rootKey, loadLocalVersionCatalogs(projectRoot));

  const timeoutMs = vscode.workspace
    .getConfiguration("gradleDslAssistant", workspaceFolder.uri)
    .get<number>("syncTimeout", 120000);
  const refresh = async (): Promise<void> => {
    statusBar?.setSyncing();
    try {
      const result = await discoverGradleProjectModel(
        projectRoot,
        timeoutMs,
      );
      projectModels.set(rootKey, result.projects);
      for (const warning of result.warnings) {
        outputChannel?.appendLine(`Gradle warning: ${warning}`);
      }
      outputChannel?.appendLine(
        `Gradle DSL model loaded: ${result.projects.length} projects at ${projectRoot}`,
      );
      statusBar?.setSynced(result.projects.length);
      if (notifyUser) {
        vscode.window.showInformationMessage(
          `Gradle DSL model refreshed for ${result.projects.length} project(s).`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown Gradle error";
      outputChannel?.appendLine(message);
      statusBar?.setFailed(message);
      if (notifyUser) {
        vscode.window.showErrorMessage(
          "Could not refresh the Gradle DSL model. See the Gradle DSL output for details.",
        );
      }
    }
  };
  const task = notifyUser
    ? vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Window,
          title: "Refreshing Gradle DSL model",
          cancellable: false,
        },
        refresh,
      )
    : refresh();
  syncInProgress = Promise.resolve(task).finally(() => {
    syncInProgress = undefined;
  });
  await syncInProgress;
}

function getProjectRoot(documentUri: vscode.Uri): string | undefined {
  const directory = path.dirname(documentUri.fsPath);
  return findGradleProjectRoot(
    directory,
    vscode.workspace.getWorkspaceFolder(documentUri)?.uri.fsPath ?? directory,
  );
}

function getProjectModel(
  projectRoot: string,
  documentDirectory: string,
): GradleProjectModel | undefined {
  const rootKey = normalizePath(projectRoot);
  let localCatalogs = localVersionCatalogs.get(rootKey);
  if (!localCatalogs) {
    localCatalogs = loadLocalVersionCatalogs(projectRoot);
    localVersionCatalogs.set(rootKey, localCatalogs);
  }

  const projects = projectModels.get(rootKey);
  const relativePath = path.relative(projectRoot, documentDirectory);
  const projectPath =
    relativePath === ""
      ? ":"
      : `:${relativePath.split(path.sep).filter(Boolean).join(":")}`;
  const project = projects?.find((p) => p.path === projectPath);

  if (!project) {
    // If evaluated model is not yet ready, return a synthetic model with local catalogs
    if (Object.keys(localCatalogs).length > 0) {
      return {
        path: projectPath,
        name: path.basename(projectRoot),
        tasks: [],
        taskTypes: {},
        configurations: [],
        dependencies: [],
        versionCatalogs: localCatalogs,
        extensions: [],
      };
    }
    return undefined;
  }

  // Merge local catalogs (latest from disk) with evaluated catalogs
  return {
    ...project,
    versionCatalogs: {
      ...project.versionCatalogs,
      ...localCatalogs,
    },
  };
}

function normalizePath(filePath: string): string {
  const normalized = path.resolve(filePath);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function isAutoSyncEnabled(): boolean {
  return vscode.workspace
    .getConfiguration("gradleDslAssistant")
    .get("autoSync", true);
}

function completionKind(
  kind: "class" | "method" | "property" | "value" | "module",
): vscode.CompletionItemKind {
  switch (kind) {
    case "class":
      return vscode.CompletionItemKind.Class;
    case "method":
      return vscode.CompletionItemKind.Method;
    case "property":
      return vscode.CompletionItemKind.Property;
    case "value":
      return vscode.CompletionItemKind.Value;
    case "module":
      return vscode.CompletionItemKind.Module;
  }
}
