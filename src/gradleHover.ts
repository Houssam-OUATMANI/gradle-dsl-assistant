import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { GradleProjectModel } from "./gradleModel";
import { isGradleBuildScript } from "./gradleCompletions";
import { DslDoc, GRADLE_DSL_DOCS } from "./gradleDocs";
import { getTomlHoverMarkdown, isVersionCatalogFile } from "./versionCatalogIntel";

export class GradleHoverProvider implements vscode.HoverProvider {
  constructor(
    private readonly getProjectModel: (
      documentUri: vscode.Uri,
    ) => GradleProjectModel | undefined,
    private readonly getProjectRoot: (
      documentUri: vscode.Uri,
    ) => string | undefined,
  ) {}

  public provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): vscode.ProviderResult<vscode.Hover> {
    if (isVersionCatalogFile(document.uri.fsPath)) {
      const lineText = document.lineAt(position.line).text;
      const mdText = getTomlHoverMarkdown(
        lineText,
        position.character,
        document.getText(),
      );
      return mdText ? new vscode.Hover(new vscode.MarkdownString(mdText)) : undefined;
    }

    if (!isGradleBuildScript(document.uri.fsPath)) {
      return undefined;
    }

    const lineText = document.lineAt(position.line).text;
    const project = this.getProjectModel(document.uri);
    const projectRoot = this.getProjectRoot(document.uri);

    // 1. Version Catalog Accessor Hover (e.g. libs.spring.boot.starter)
    const catalogMatch = lineText.match(/\b([A-Za-z]\w*(?:\.[A-Za-z0-9_-]+)+)\b/);
    if (catalogMatch && catalogMatch[1].includes(".")) {
      const accessor = catalogMatch[1];
      const matchIndex = lineText.indexOf(accessor);
      if (
        position.character >= matchIndex &&
        position.character <= matchIndex + accessor.length
      ) {
        const hover = this.buildCatalogHover(accessor, project, projectRoot);
        if (hover) {
          return hover;
        }
      }
    }

    // 2. Subproject in include statement: include 'post', 'blog'
    const includeMatch = lineText.match(/\binclude\s*\(?\s*['"]([A-Za-z0-9_:.-]+)['"]/);
    if (includeMatch) {
      const subproject = includeMatch[1];
      const matchIndex = lineText.indexOf(subproject);
      if (
        position.character >= matchIndex &&
        position.character <= matchIndex + subproject.length
      ) {
        const md = new vscode.MarkdownString();
        const formattedPath = subproject.startsWith(":") ? subproject : `:${subproject}`;
        md.appendMarkdown(`### Gradle Subproject: \`${formattedPath}\`\n\n`);
        md.appendMarkdown(`Subproject declared in multi-project build configuration.\n\n`);
        md.appendMarkdown(`- **Project Path:** \`${formattedPath}\`\n`);
        if (projectRoot) {
          const relativeFsPath = subproject.replace(/^:/, "").replace(/:/g, path.sep);
          const subprojectDir = path.join(projectRoot, relativeFsPath);
          md.appendMarkdown(`- **Directory:** \`${subprojectDir}\`\n`);
        }
        return new vscode.Hover(md);
      }
    }

    // 3. Multi-word identifier check (e.g. rootProject.name)
    const compositeRange = document.getWordRangeAtPosition(
      position,
      /[A-Za-z0-9_.-]+/,
    );
    if (compositeRange) {
      const compositeWord = document.getText(compositeRange);
      if (GRADLE_DSL_DOCS[compositeWord]) {
        return new vscode.Hover(
          this.formatDslDoc(GRADLE_DSL_DOCS[compositeWord]),
          compositeRange,
        );
      }
    }

    // 4. Single-word token (e.g. rootProject, name, include, dependencyManagement, test, plugins)
    const wordRange = document.getWordRangeAtPosition(
      position,
      /[A-Za-z0-9_]+/,
    );
    if (!wordRange) {
      return undefined;
    }
    const word = document.getText(wordRange);

    // 5. Evaluated Project Task Hover
    if (project && project.tasks.includes(word)) {
      const type = project.taskTypes[word] ?? "DefaultTask";
      const hierarchy = project.taskTypeHierarchy?.[word];
      const md = new vscode.MarkdownString();
      md.appendMarkdown(`### Gradle Task: \`${word}\`\n\n`);
      md.appendMarkdown(`- **Type:** \`${type}\`\n`);
      if (hierarchy && hierarchy.length > 1) {
        md.appendMarkdown(
          `- **Inheritance:** ${hierarchy.map((h) => `\`${h}\``).join(" → ")}\n`,
        );
      }
      md.appendMarkdown(`- **Project:** \`${project.path}\`\n`);
      return new vscode.Hover(md, wordRange);
    }

    // 6. Plugin ID Hover (inside quotes in plugins block or id calls)
    const pluginStringMatch = lineText.match(/(?:id|alias|plugin)\s*\(?\s*['"]([A-Za-z0-9_.-]+)['"]/);
    if (pluginStringMatch) {
      const pluginId = pluginStringMatch[1];
      const quoteIndex = lineText.indexOf(pluginId);
      if (
        position.character >= quoteIndex &&
        position.character <= quoteIndex + pluginId.length
      ) {
        const doc = GRADLE_DSL_DOCS[pluginId];
        if (doc) {
          return new vscode.Hover(this.formatDslDoc(doc), wordRange);
        }
        const customMd = new vscode.MarkdownString();
        customMd.appendMarkdown(`### Gradle Plugin: \`${pluginId}\`\n\n`);
        customMd.appendMarkdown(`Plugin applied to this project via Gradle Plugin Portal or declared plugin repositories.\n\n`);
        customMd.appendMarkdown(`[Gradle Plugin Portal](https://plugins.gradle.org/plugin/${pluginId})\n`);
        return new vscode.Hover(customMd, wordRange);
      }
    }

    // 7. Exhaustive Gradle DSL Docs (core blocks, keywords, methods, configurations, plugins, lifecycle tasks)
    const dslDoc = GRADLE_DSL_DOCS[word];
    if (dslDoc) {
      return new vscode.Hover(this.formatDslDoc(dslDoc), wordRange);
    }

    // 8. Declared Project Dependency Hover
    const depMatch = lineText.match(/['"]([^'"]+:[^'"]+)['"]/);
    if (depMatch) {
      const coordinate = depMatch[1];
      const coordIndex = lineText.indexOf(coordinate);
      if (
        position.character >= coordIndex &&
        position.character <= coordIndex + coordinate.length
      ) {
        const isDeclared = project?.dependencies.some((d) =>
          d.startsWith(coordinate),
        );
        const md = new vscode.MarkdownString();
        md.appendMarkdown(`### Dependency Coordinate\n\n`);
        md.appendMarkdown(`\`${coordinate}\`\n\n`);
        if (isDeclared) {
          md.appendMarkdown(`*Declared in evaluated project dependencies.*`);
        } else {
          md.appendMarkdown(`*External dependency.*`);
        }
        return new vscode.Hover(md, wordRange);
      }
    }

    return undefined;
  }

  private formatDslDoc(doc: DslDoc): vscode.MarkdownString {
    const md = new vscode.MarkdownString();
    const categoryBadge =
      doc.category === "block"
        ? "*(Core Block)*"
        : doc.category === "plugin"
          ? "*(Plugin)*"
          : doc.category === "configuration"
            ? "*(Configuration)*"
            : doc.category === "task"
              ? "*(Task)*"
              : doc.category === "property"
                ? "*(Property)*"
                : "*(Method)*";

    md.appendMarkdown(`### ${doc.title} ${categoryBadge}\n\n`);
    md.appendMarkdown(`${doc.description}\n\n`);
    md.appendMarkdown("**Groovy DSL:**\n```groovy\n" + doc.signatureGroovy + "\n```\n");
    md.appendMarkdown("**Kotlin DSL:**\n```kotlin\n" + doc.signatureKotlin + "\n```\n");
    if (doc.docUrl) {
      md.appendMarkdown(`\n[📖 Official Documentation](${doc.docUrl})\n`);
    }
    return md;
  }

  private buildCatalogHover(
    accessor: string,
    project?: GradleProjectModel,
    projectRoot?: string,
  ): vscode.Hover | undefined {
    const parts = accessor.split(".");
    const catalogName = parts[0];
    const catalog = project?.versionCatalogs?.[catalogName];
    if (!catalog && catalogName !== "libs") {
      return undefined;
    }

    const alias = parts.slice(1).join("-");
    const dotAlias = parts.slice(1).join(".");

    // Look inside catalog TOML file on disk if available
    let tomlLine: string | undefined;
    if (projectRoot) {
      const candidates = [
        path.join(projectRoot, "gradle", `${catalogName}.versions.toml`),
        path.join(projectRoot, "gradle", "libs.versions.toml"),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          try {
            const content = fs.readFileSync(candidate, "utf8");
            for (const line of content.split("\n")) {
              const trimmed = line.trim();
              if (
                trimmed.startsWith(`${alias} =`) ||
                trimmed.startsWith(`"${alias}" =`) ||
                trimmed.startsWith(`'${alias}' =`) ||
                trimmed.startsWith(`${dotAlias} =`)
              ) {
                tomlLine = trimmed;
                break;
              }
            }
          } catch {
            // Ignore disk read error
          }
        }
        if (tomlLine) {
          break;
        }
      }
    }

    const md = new vscode.MarkdownString();
    md.appendMarkdown(`### Version Catalog: \`${accessor}\`\n\n`);
    md.appendMarkdown(`- **Catalog:** \`${catalogName}\`\n`);
    md.appendMarkdown(`- **Alias:** \`${alias}\`\n\n`);
    if (tomlLine) {
      md.appendMarkdown(`**Declaration:**\n\`\`\`toml\n${tomlLine}\n\`\`\`\n`);
    }
    return new vscode.Hover(md);
  }
}
