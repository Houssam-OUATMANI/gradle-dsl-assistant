import * as fs from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { spawn } from "node:child_process";

const GRADLE_INIT_SCRIPT = `gradle.projectsEvaluated {
    def warnings = []
    def projects = []

    gradle.rootProject.allprojects.each { project ->
        def dependencies = new LinkedHashSet<String>()
        def versionCatalogs = [:]
        def catalogExtension = project.extensions.findByName('versionCatalogs')
        if (catalogExtension) {
            catalogExtension.catalogNames.each { catalogName ->
                def catalog = catalogExtension.named(catalogName)
                versionCatalogs[catalogName] = [
                    libraries: catalog.libraryAliases.sort(),
                    plugins: catalog.pluginAliases.sort(),
                    bundles: catalog.bundleAliases.sort(),
                    versions: catalog.versionAliases.sort()
                ]
            }
        }
        project.configurations.each { configuration ->
            configuration.dependencies.each { dependency ->
                if (dependency.group && dependency.name) {
                    def coordinate = "\${dependency.group}:\${dependency.name}"
                    if (dependency.version) {
                        coordinate += ":\${dependency.version}"
                    }
                    dependencies.add(coordinate)
                }
            }
        }
        projects.add([
            path: project.path,
            name: project.name,
            tasks: project.tasks.names.sort(),
            taskTypes: project.tasks.collectEntries { task ->
                def taskType = task.class
                while (taskType.simpleName.endsWith('_Decorated') && taskType.superclass) {
                    taskType = taskType.superclass
                }
                [(task.name): taskType.simpleName]
            },
            taskTypeHierarchy: project.tasks.collectEntries { task ->
                def taskType = task.class
                while (taskType.simpleName.endsWith('_Decorated') && taskType.superclass) {
                    taskType = taskType.superclass
                }
                def hierarchy = []
                while (taskType && taskType != Object) {
                    hierarchy.add(taskType.simpleName)
                    taskType = taskType.superclass
                }
                [(task.name): hierarchy]
            },
            configurations: project.configurations.names.sort(),
            dependencies: dependencies.sort(),
            versionCatalogs: versionCatalogs,
            extensions: project.extensions.extensionsSchema.elements.collect { it.name }.sort()
        ])
    }

    def output = new File(System.getProperty('gradleDslAssistant.modelOutput'))
    output.parentFile.mkdirs()
    output.setText(new groovy.json.JsonBuilder([
        warnings: warnings,
        projects: projects
    ]).toString(), 'UTF-8')
}
`;

export interface GradleProjectModel {
  path: string;
  name: string;
  tasks: string[];
  taskTypes: Record<string, string>;
  taskTypeHierarchy?: Record<string, string[]>;
  configurations: string[];
  dependencies: string[];
  versionCatalogs?: Record<string, GradleVersionCatalog>;
  extensions: string[];
}

export interface GradleVersionCatalog {
  libraries: string[];
  plugins: string[];
  bundles: string[];
  versions: string[];
}

export interface GradleProjectModelResult {
  warnings: string[];
  projects: GradleProjectModel[];
}

export function findGradleProjectRoot(
  startPath: string,
  workspacePath: string,
): string | undefined {
  const workspaceRoot = path.resolve(workspacePath);
  let current = path.resolve(startPath);
  let nearestBuildFileRoot: string | undefined;

  while (isWithin(workspaceRoot, current)) {
    if (["settings.gradle", "settings.gradle.kts"].some((fileName) =>
      fileExists(path.join(current, fileName)),
    )) {
      return current;
    }
    if (
      !nearestBuildFileRoot &&
      ["build.gradle", "build.gradle.kts"].some((fileName) =>
        fileExists(path.join(current, fileName)),
      )
    ) {
      nearestBuildFileRoot = current;
    }
    if (current === workspaceRoot) {
      break;
    }
    current = path.dirname(current);
  }
  return nearestBuildFileRoot;
}

export function parseGradleProjectModelResult(
  content: string,
): GradleProjectModelResult {
  const parsed: unknown = JSON.parse(content);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("warnings" in parsed) ||
    !Array.isArray(parsed.warnings) ||
    !parsed.warnings.every((warning) => typeof warning === "string") ||
    !("projects" in parsed) ||
    !Array.isArray(parsed.projects) ||
    !parsed.projects.every(isGradleProjectModel)
  ) {
    throw new Error("Gradle returned an invalid project model.");
  }
  return {
    warnings: parsed.warnings,
    projects: parsed.projects,
  };
}

function isGradleProjectModel(value: unknown): value is GradleProjectModel {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const project = value as Record<string, unknown>;
  return (
    typeof project.path === "string" &&
    typeof project.name === "string" &&
    isStringArray(project.tasks) &&
    isStringRecord(project.taskTypes) &&
    (project.taskTypeHierarchy === undefined ||
      isStringArrayRecord(project.taskTypeHierarchy)) &&
    isStringArray(project.configurations) &&
    isStringArray(project.dependencies) &&
    (project.versionCatalogs === undefined ||
      isVersionCatalogRecord(project.versionCatalogs)) &&
    isStringArray(project.extensions)
  );
}

function isVersionCatalogRecord(
  value: unknown,
): value is Record<string, GradleVersionCatalog> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (catalog) =>
        typeof catalog === "object" &&
        catalog !== null &&
        "libraries" in catalog &&
        isStringArray(catalog.libraries) &&
        "plugins" in catalog &&
        isStringArray(catalog.plugins) &&
        "bundles" in catalog &&
        isStringArray(catalog.bundles) &&
        "versions" in catalog &&
        isStringArray(catalog.versions),
    )
  );
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === "string")
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isStringArrayRecord(value: unknown): value is Record<string, string[]> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isStringArray)
  );
}

export async function discoverGradleProjectModel(
  projectRoot: string,
  timeoutMs: number,
): Promise<GradleProjectModelResult> {
  const wrapperJar = path.join(
    projectRoot,
    "gradle",
    "wrapper",
    "gradle-wrapper.jar",
  );
  const wrapperName =
    process.platform === "win32" ? "gradlew.bat" : "gradlew";
  const wrapperScript = path.join(projectRoot, wrapperName);
  const useWrapper =
    (await pathExists(wrapperJar)) && (await pathExists(wrapperScript));
  const tempDirectory = await fsPromises.mkdtemp(
    path.join(os.tmpdir(), "gradle-dsl-assistant-"),
  );
  const initScriptPath = path.join(tempDirectory, "gradle-model.init.gradle");
  const outputPath = path.join(tempDirectory, "gradle-model.json");

  try {
    await fsPromises.writeFile(initScriptPath, GRADLE_INIT_SCRIPT, "utf8");
    const args = useWrapper
      ? [
          "-classpath",
          wrapperJar,
          "org.gradle.wrapper.GradleWrapperMain",
          "--no-daemon",
          "--console=plain",
          "--init-script",
          initScriptPath,
          `-DgradleDslAssistant.modelOutput=${outputPath}`,
          "help",
        ]
      : [
          "--no-daemon",
          "--console=plain",
          "--init-script",
          initScriptPath,
          `-DgradleDslAssistant.modelOutput=${outputPath}`,
          "help",
        ];
    const command = useWrapper ? "java" : findSystemGradle();
    await runGradle(command, args, projectRoot, timeoutMs, false);
    return parseGradleProjectModelResult(
      await fsPromises.readFile(outputPath, "utf8"),
    );
  } finally {
    await fsPromises.rm(tempDirectory, { recursive: true, force: true });
  }
}

function findSystemGradle(): string {
  if (process.platform !== "win32") {
    return "gradle";
  }
  const directories = (process.env.PATH ?? "")
    .split(path.delimiter)
    .filter((directory) => directory.length > 0);
  for (const extension of [".exe", ".com", ".bat", ".cmd"]) {
    for (const directory of directories) {
      const candidate = path.join(directory, `gradle${extension}`);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return "gradle.bat";
}

function runGradle(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  useShell: boolean,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const processHandle = spawn(command, args, {
      cwd,
      shell: useShell,
      windowsHide: true,
    });
    let output = "";
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      processHandle.kill();
    }, timeoutMs);

    const appendOutput = (chunk: Buffer): void => {
      output = `${output}${chunk.toString("utf8")}`.slice(-8000);
    };
    processHandle.stdout.on("data", appendOutput);
    processHandle.stderr.on("data", appendOutput);
    processHandle.on("error", (error) => {
      clearTimeout(timeout);
      reject(new Error(`Could not start Gradle: ${error.message}`));
    });
    processHandle.on("close", (code) => {
      clearTimeout(timeout);
      if (timedOut) {
        reject(
          new Error(
            `Gradle model discovery timed out after ${timeoutMs} ms.`,
          ),
        );
      } else if (code !== 0) {
        reject(
          new Error(
            `Gradle model discovery failed (exit code ${code}).\n${output.trim()}`,
          ),
        );
      } else {
        resolve();
      }
    });
  });
}

function isWithin(parentPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(parentPath, candidatePath);
  return (
    relativePath === "" ||
    (!relativePath.startsWith(`..${path.sep}`) &&
      relativePath !== ".." &&
      !path.isAbsolute(relativePath))
  );
}

function fileExists(filePath: string): boolean {
  return fs.existsSync(filePath);
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fsPromises.access(filePath);
    return true;
  } catch {
    return false;
  }
}
