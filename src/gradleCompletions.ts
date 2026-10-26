import { GradleProjectModel } from "./gradleModel";
import { MavenArtifact } from "./mavenCentral";

export interface GradleCompletion {
  label: string;
  detail: string;
  insertText?: string;
  kind: "class" | "method" | "property" | "value" | "module";
  sortText: string;
}

export function isGradleBuildScript(filePath: string): boolean {
  return /\.gradle(?:\.kts)?$/i.test(filePath);
}

const PLUGIN_IDS = [
  "java",
  "java-library",
  "application",
  "org.springframework.boot",
  "io.spring.dependency-management",
  "org.jetbrains.kotlin.jvm",
  "com.gradleup.shadow",
  "maven-publish",
  "war",
];

const COMMON_CONFIGURATIONS = [
  "implementation",
  "api",
  "compileOnly",
  "compileOnlyApi",
  "runtimeOnly",
  "testImplementation",
  "testCompileOnly",
  "testRuntimeOnly",
  "testAnnotationProcessor",
  "annotationProcessor",
  "developmentOnly",
];

const COMMON_MAVEN_GROUPS = [
  "org.apache",
  "org.apache.commons",
  "org.hibernate.orm",
  "org.junit.jupiter",
  "org.junit.platform",
  "org.projectlombok",
  "org.slf4j",
  "org.springframework",
  "org.springframework.boot",
  "org.yaml",
];

const TASK_METHODS: GradleCompletion[] = [
  {
    label: "register",
    detail: "Register a new Gradle task lazily.",
    insertText: "register",
    kind: "method",
    sortText: "0-register",
  },
  {
    label: "named",
    detail: "Configure an existing Gradle task by name.",
    insertText: "named",
    kind: "method",
    sortText: "0-named",
  },
  {
    label: "withType",
    detail: "Configure tasks of a given type.",
    insertText: "withType",
    kind: "method",
    sortText: "0-withType",
  },
  {
    label: "configureEach",
    detail: "Lazily configure every matching task.",
    insertText: "configureEach",
    kind: "method",
    sortText: "0-configureEach",
  },
  {
    label: "create",
    detail: "Create a task eagerly.",
    insertText: "create",
    kind: "method",
    sortText: "0-create",
  },
];

const TASK_PROPERTIES: GradleCompletion[] = [
  ["dependsOn", "Add task dependencies."],
  ["doFirst", "Add an action that runs before the task actions."],
  ["doLast", "Add an action that runs after the task actions."],
  ["enabled", "Enable or disable this task."],
  ["group", "Set the task group shown by Gradle."],
  ["description", "Set the task description."],
  ["inputs", "Configure task inputs."],
  ["outputs", "Configure task outputs."],
].map(([label, detail]) => ({
  label,
  detail,
  insertText: label,
  kind: "property",
  sortText: `1-${label}`,
}));

export function getGradleCompletions(
  textBeforeCursor: string,
  project?: GradleProjectModel,
  mavenArtifacts: MavenArtifact[] = [],
): GradleCompletion[] {
  const currentLine = textBeforeCursor.slice(
    textBeforeCursor.lastIndexOf("\n") + 1,
  );
  const results: GradleCompletion[] = [];

  if (isInsideBlock(textBeforeCursor, "plugins")) {
    if (/^\s*id\s*\(?\s*['"][^'"]*$/.test(currentLine)) {
      results.push(
        ...PLUGIN_IDS.map((id) => ({
          label: id,
          detail: "Gradle plugin ID",
          insertText: id,
          kind: "class" as const,
          sortText: `0-${id}`,
        })),
      );
    }
  }

  if (isInsideBlock(textBeforeCursor, "dependencies")) {
    if (/^\s*[A-Za-z][\w-]*\s*\(?\s*$/.test(currentLine)) {
      const configurations = new Set([
        ...COMMON_CONFIGURATIONS,
        ...(project?.configurations ?? []),
      ]);
      results.push(
        ...[...configurations].map((configuration) => ({
          label: configuration,
          detail: project?.configurations.includes(configuration)
            ? "Configuration in this Gradle project"
            : "Gradle dependency configuration",
          insertText: configuration,
          kind: "property" as const,
          sortText: `0-${configuration}`,
        })),
      );
    }

    if (/^\s*[A-Za-z][\w-]*\s*\(?\s*['"][^'"]*$/.test(currentLine)) {
      const coordinatePrefix = currentLine.match(/['"]([^'"]*)$/)?.[1] ?? "";
      if (!coordinatePrefix.includes(":")) {
        const groups = new Set([
          ...COMMON_MAVEN_GROUPS.filter((group) =>
            group.startsWith(coordinatePrefix),
          ),
          ...mavenArtifacts
            .map((artifact) => artifact.group)
            .filter((group) => group.startsWith(coordinatePrefix)),
        ]);
        results.push(
          ...[...groups].map((group) => ({
            label: `${group}:`,
            detail: "Maven Central group — continue with an artifact name",
            insertText: `${group}:`,
            kind: "module" as const,
            sortText: `0-${group}`,
          })),
        );
      }
      results.push(
        ...(project?.dependencies ?? []).map((dependency) => ({
          label: dependency,
          detail: "Dependency declared in this Gradle project",
          insertText: dependency,
          kind: "value" as const,
          sortText: `1-${dependency}`,
        })),
        ...mavenArtifacts.map((dependency) => ({
          label: `${dependency.group}:${dependency.artifact}`,
          detail: `Maven Central • latest: ${dependency.latestVersion} • ${dependency.packaging}`,
          insertText: `${dependency.group}:${dependency.artifact}`,
          kind: "value" as const,
          sortText: `2-${dependency.group}:${dependency.artifact}`,
        })),
      );
    }
  }

  if (/tasks\.\s*[\w]*$/.test(currentLine)) {
    results.push(...TASK_METHODS);
  }

  const taskNamePrefix =
    /tasks\.(?:named|register|getByName)(?:<[^>]+>)?\s*\(\s*['"][^'"]*$/.test(
      currentLine,
    );
  if (taskNamePrefix) {
    results.push(
      ...(project?.tasks ?? []).map((task) => ({
        label: task,
        detail: "Task in this Gradle project",
        insertText: task,
        kind: "value" as const,
        sortText: `0-${task}`,
      })),
    );
  }

  if (isInsideTaskConfiguration(textBeforeCursor)) {
    const typedPrefix = currentLine.trim();
    results.push(
      ...TASK_PROPERTIES.filter((property) =>
        property.label.startsWith(typedPrefix),
      ),
    );
  }

  const unique = new Map<string, GradleCompletion>();
  for (const result of results) {
    unique.set(`${result.label}\0${result.detail}`, result);
  }
  return [...unique.values()];
}

export function getGradleCompletionReplacementStart(
  currentLine: string,
  coordinatePrefix?: string,
): number {
  if (coordinatePrefix) {
    const coordinateStart = currentLine.lastIndexOf(coordinatePrefix);
    if (coordinateStart >= 0) {
      return coordinateStart;
    }
  }

  const wordPattern = /\btasks\.\s*[\w]*$/.test(currentLine)
    ? /[\w]*$/
    : /[\w.-]+$/;
  const wordPrefix = currentLine.match(wordPattern)?.[0] ?? "";
  return Math.max(0, currentLine.length - wordPrefix.length);
}

function isInsideBlock(text: string, blockName: string): boolean {
  const expression = new RegExp(`\\b${blockName}\\s*\\{`, "g");
  let match: RegExpExecArray | null;
  let openIndex = -1;
  while ((match = expression.exec(text)) !== null) {
    if (braceDepth(text.slice(match.index + match[0].length)) >= 0) {
      openIndex = match.index;
    }
  }
  return openIndex >= 0;
}

function isInsideTaskConfiguration(text: string): boolean {
  const expression = /\btasks\.(?:named|register)\s*\([^)]*\)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(text)) !== null) {
    if (braceDepth(text.slice(match.index + match[0].length)) >= 0) {
      return true;
    }
  }
  return false;
}

function braceDepth(text: string): number {
  let depth = 0;
  for (const character of text) {
    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
    }
  }
  return depth;
}
