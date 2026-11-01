import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { GradleProjectModel } from "./gradleModel";
import { isGradleBuildScript } from "./gradleCompletions";

interface DslDoc {
  title: string;
  signatureGroovy: string;
  signatureKotlin: string;
  description: string;
  docUrl?: string;
}

const DSL_DOCS: Record<string, DslDoc> = {
  plugins: {
    title: "plugins { ... }",
    signatureGroovy: "plugins { id 'plugin.id' version '1.0' }",
    signatureKotlin: "plugins { id(\"plugin.id\") version \"1.0\" }",
    description: "Configures plugins applied to this project. Uses the Gradle Plugin Portal or declared plugin repositories.",
    docUrl: "https://docs.gradle.org/current/userguide/plugins.html",
  },
  dependencies: {
    title: "dependencies { ... }",
    signatureGroovy: "dependencies { implementation 'group:artifact:version' }",
    signatureKotlin: "dependencies { implementation(\"group:artifact:version\") }",
    description: "Declares project dependencies across various configurations such as `implementation`, `api`, `runtimeOnly`, and `testImplementation`.",
    docUrl: "https://docs.gradle.org/current/userguide/declaring_dependencies.html",
  },
  repositories: {
    title: "repositories { ... }",
    signatureGroovy: "repositories { mavenCentral(); google() }",
    signatureKotlin: "repositories { mavenCentral(); google() }",
    description: "Declares repositories used by Gradle to resolve dependencies and plugins.",
    docUrl: "https://docs.gradle.org/current/userguide/declaring_repositories.html",
  },
  tasks: {
    title: "tasks { ... }",
    signatureGroovy: "tasks.register('myTask', Copy) { ... }",
    signatureKotlin: "tasks.register<Copy>(\"myTask\") { ... }",
    description: "Container for configuring, querying, and registering tasks in this project.",
    docUrl: "https://docs.gradle.org/current/userguide/more_about_tasks.html",
  },
  java: {
    title: "java { ... }",
    signatureGroovy: "java { toolchain { languageVersion = JavaLanguageVersion.of(21) } }",
    signatureKotlin: "java { toolchain { languageVersion.set(JavaLanguageVersion.of(21)) } }",
    description: "Configures the Java plugin conventions, JVM toolchain, source/target compatibility, and automatic JAR generation.",
    docUrl: "https://docs.gradle.org/current/userguide/java_plugin.html",
  },
  sourceSets: {
    title: "sourceSets { ... }",
    signatureGroovy: "sourceSets { main { java { srcDirs = ['src'] } } }",
    signatureKotlin: "sourceSets { main { java { setSrcDirs(listOf(\"src\")) } } }",
    description: "Configures logical groups of Java/Kotlin source code and associated resources (e.g. `main`, `test`).",
    docUrl: "https://docs.gradle.org/current/userguide/building_java_projects.html#sec:java_source_sets",
  },
  publishing: {
    title: "publishing { ... }",
    signatureGroovy: "publishing { publications { ... }; repositories { ... } }",
    signatureKotlin: "publishing { publications { ... }; repositories { ... } }",
    description: "Configures Maven or Ivy publications and publishing target repositories.",
    docUrl: "https://docs.gradle.org/current/userguide/publishing_maven.html",
  },
  toolchain: {
    title: "toolchain { ... }",
    signatureGroovy: "toolchain { languageVersion = JavaLanguageVersion.of(21) }",
    signatureKotlin: "toolchain { languageVersion.set(JavaLanguageVersion.of(21)) }",
    description: "Configures the JVM toolchain to compile and run tests with a specific JDK version, regardless of the daemon JDK.",
    docUrl: "https://docs.gradle.org/current/userguide/toolchains.html",
  },
  implementation: {
    title: "implementation",
    signatureGroovy: "implementation 'group:artifact:version'",
    signatureKotlin: "implementation(\"group:artifact:version\")",
    description: "Declares a dependency required for compiling and running the project's production sources. Not exposed transitively to consumers.",
  },
  api: {
    title: "api",
    signatureGroovy: "api 'group:artifact:version'",
    signatureKotlin: "api(\"group:artifact:version\")",
    description: "Declares a dependency that is part of the public API of this library and will be exposed transitively to consumers (requires `java-library` plugin).",
  },
  testImplementation: {
    title: "testImplementation",
    signatureGroovy: "testImplementation 'group:artifact:version'",
    signatureKotlin: "testImplementation(\"group:artifact:version\")",
    description: "Declares a dependency used only when compiling and executing test suites (e.g. JUnit, AssertJ, Mockito).",
  },
  runtimeOnly: {
    title: "runtimeOnly",
    signatureGroovy: "runtimeOnly 'group:artifact:version'",
    signatureKotlin: "runtimeOnly(\"group:artifact:version\")",
    description: "Declares a dependency required only at runtime and not at compile time (e.g. JDBC drivers, logging implementations).",
  },
  compileOnly: {
    title: "compileOnly",
    signatureGroovy: "compileOnly 'group:artifact:version'",
    signatureKotlin: "compileOnly(\"group:artifact:version\")",
    description: "Declares a dependency required only at compile time and not packaged or available at runtime (e.g. Lombok, servlet API).",
  },
};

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
    if (!isGradleBuildScript(document.uri.fsPath)) {
      return undefined;
    }

    const wordRange = document.getWordRangeAtPosition(
      position,
      /[A-Za-z0-9_.-]+/,
    );
    if (!wordRange) {
      return undefined;
    }
    const word = document.getText(wordRange);
    const lineText = document.lineAt(position.line).text;
    const project = this.getProjectModel(document.uri);
    const projectRoot = this.getProjectRoot(document.uri);

    // 1. Version Catalog Accessor (e.g. libs.spring.boot.starter)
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

    // 2. Project Task Hover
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

    // 3. DSL Keyword / Block / Method Hover
    const doc = DSL_DOCS[word];
    if (doc) {
      const md = new vscode.MarkdownString();
      md.appendMarkdown(`### ${doc.title}\n\n`);
      md.appendMarkdown(`${doc.description}\n\n`);
      md.appendMarkdown("**Groovy DSL:**\n```groovy\n" + doc.signatureGroovy + "\n```\n");
      md.appendMarkdown("**Kotlin DSL:**\n```kotlin\n" + doc.signatureKotlin + "\n```\n");
      if (doc.docUrl) {
        md.appendMarkdown(`[Gradle User Manual](${doc.docUrl})\n`);
      }
      return new vscode.Hover(md, wordRange);
    }

    // 4. Declared Project Dependency Hover
    if (project) {
      const depMatch = lineText.match(/['"]([^'"]+:[^'"]+)['"]/);
      if (depMatch) {
        const coordinate = depMatch[1];
        const coordIndex = lineText.indexOf(coordinate);
        if (
          position.character >= coordIndex &&
          position.character <= coordIndex + coordinate.length
        ) {
          const isDeclared = project.dependencies.some((d) =>
            d.startsWith(coordinate),
          );
          const md = new vscode.MarkdownString();
          md.appendMarkdown(`### Dependency Coordinate\n\n`);
          md.appendMarkdown(`\`${coordinate}\`\n\n`);
          if (isDeclared) {
            md.appendMarkdown(`*Declared in evaluated project dependencies.*`);
          } else {
            md.appendMarkdown(`*Maven Central dependency.*`);
          }
          return new vscode.Hover(md, wordRange);
        }
      }
    }

    return undefined;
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

