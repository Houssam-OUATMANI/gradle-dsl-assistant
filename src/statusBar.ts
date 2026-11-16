import * as vscode from "vscode";

export class GradleStatusBar {
  private readonly item: vscode.StatusBarItem;
  private currentProjectCount = 0;
  private isSyncing = false;

  constructor() {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100,
    );
  }

  public show(): void {
    this.item.show();
  }

  public setUntrusted(): void {
    this.isSyncing = false;
    this.item.text = "$(shield) Gradle: Untrusted";
    this.item.tooltip =
      "Workspace is untrusted. Gradle project model sync is disabled.\nClick to manage workspace trust.";
    this.item.command = "workbench.trust.manage";
    this.item.backgroundColor = new vscode.ThemeColor(
      "statusBarItem.warningBackground",
    );
  }

  public setSyncing(): void {
    this.isSyncing = true;
    this.item.text = "$(sync~spin) Gradle: Syncing...";
    this.item.tooltip = "Discovering Gradle project model and dependencies...";
    this.item.command = "gradleDslAssistant.refreshModel";
    this.item.backgroundColor = undefined;
  }

  public setSynced(projectCount: number): void {
    this.isSyncing = false;
    this.currentProjectCount = projectCount;
    this.item.text = `$(check) Gradle: ${projectCount} project${projectCount > 1 ? "s" : ""}`;
    this.item.tooltip = `Gradle DSL Assistant\n${projectCount} project(s) synchronized.\nClick to refresh model.`;
    this.item.command = "gradleDslAssistant.refreshModel";
    this.item.backgroundColor = undefined;
  }

  public setFailed(errorMessage?: string): void {
    this.isSyncing = false;
    this.item.text = "$(error) Gradle: Sync Failed";
    this.item.tooltip = `Gradle model discovery failed.${
      errorMessage ? `\nError: ${errorMessage}` : ""
    }\nClick to retry.`;
    this.item.command = "gradleDslAssistant.refreshModel";
    this.item.backgroundColor = new vscode.ThemeColor(
      "statusBarItem.errorBackground",
    );
  }

  public setSearchingMaven(query: string): void {
    if (this.isSyncing) {
      return;
    }
    this.item.text = `$(cloud-download) Maven: ${query}`;
    this.item.tooltip = `Searching Maven Central for "${query}"...`;
  }

  public clearSearchingMaven(): void {
    if (this.isSyncing) {
      return;
    }
    if (this.currentProjectCount > 0) {
      this.setSynced(this.currentProjectCount);
    } else {
      this.item.text = "$(check) Gradle: Ready";
      this.item.tooltip = "Gradle DSL Assistant is ready.\nClick to refresh model.";
      this.item.command = "gradleDslAssistant.refreshModel";
      this.item.backgroundColor = undefined;
    }
  }

  public dispose(): void {
    this.item.dispose();
  }
}
