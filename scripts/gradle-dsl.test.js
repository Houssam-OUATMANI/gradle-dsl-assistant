const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const Module = require("node:module");

// VSCode mock for lightweight Node unit test runner
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "vscode") {
    return {
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
      Diagnostic: class Diagnostic {
        constructor(range, message, severity) {
          this.range = range;
          this.message = message;
          this.severity = severity;
        }
      },
      Range: class Range {
        constructor(startLine, startCharacter, endLine, endCharacter) {
          this.start = { line: startLine, character: startCharacter };
          this.end = { line: endLine, character: endCharacter };
        }
      },
      Position: class Position {
        constructor(line, character) {
          this.line = line;
          this.character = character;
        }
      },
      CodeActionKind: {
        QuickFix: "quickfix",
        RefactorExtract: "refactor.extract",
        RefactorRewrite: "refactor.rewrite",
      },
      CodeAction: class CodeAction {
        constructor(title, kind) {
          this.title = title;
          this.kind = kind;
        }
      },
      CodeLens: class CodeLens {
        constructor(range, command) {
          this.range = range;
          this.command = command;
        }
      },
      WorkspaceEdit: class WorkspaceEdit {
        constructor() {
          this.edits = [];
        }
        replace(uri, range, newText) {
          this.edits.push({ uri, range, newText });
        }
      },
      languages: {
        createDiagnosticCollection: () => ({
          set() {},
          delete() {},
          dispose() {},
        }),
      },
      EventEmitter: class EventEmitter {
        constructor() {
          this.event = () => {};
        }
        fire() {}
      },
    };
  }
  return originalRequire.apply(this, arguments);
};
const manifest = require("../package.json");
const {
  findGradleProjectRoot,
  parseGradleProjectModelResult,
} = require("../out/gradleModel.js");
const {
  getGradleCompletionReplacementStart,
  getGradleCompletions,
  isGradleBuildScript,
  isGradleSettingsScript,
} = require("../out/gradleCompletions.js");
const {
  getCachedMavenSuggestions,
  parseDependencyQuery,
  searchMavenCentral,
  rankMavenArtifacts,
  DEV_QUERY_ALIASES,
} = require("../out/mavenCentral.js");
const {
  parseDeclaredDependencies,
  isNewerVersion,
} = require("../out/dependencyUpdateCodeLens.js");
const {
  lintGradleDocument,
  DIAGNOSTIC_CODES,
} = require("../out/gradleDiagnostics.js");
const {
  computeTomlAlias,
} = require("../out/gradleCodeActions.js");
const {
  isVersionCatalogFile,
  parseVersionCatalogEntries,
  parseTomlDependencyQuery,
  getTomlCompletions,
  lintVersionCatalog,
  findVersionRefDefinitionLine,
  getTomlHoverMarkdown,
  parseTomlUpdateTargets,
  TOML_DIAGNOSTIC_CODES,
} = require("../out/versionCatalogIntel.js");
const {
  analyzeSpringProjectContext,
  scoreAndSortStarters,
  fetchSpringStarters,
  resolveInitializrDependenciesForStack,
} = require("../out/springInitializr.js");
const { buildStarterSnippets } = require("../out/addSpringStarterCommand.js");
const {
  parseVersionCatalogToml,
  loadLocalVersionCatalogs,
} = require("../out/versionCatalogParser.js");
const { GRADLE_DSL_DOCS } = require("../out/gradleDocs.js");

test("does not claim the Groovy language or contribute a Groovy server", () => {
  assert.equal(manifest.contributes.languages, undefined);
  assert.equal(
    manifest.contributes.configuration.properties["groovy.java.home"],
    undefined,
  );
  assert.equal(
    manifest.contributes.configuration.properties["groovy.classpath"],
    undefined,
  );
  assert.equal(manifest.dependencies?.["vscode-languageclient"], undefined);
  assert.ok(
    manifest.contributes.configuration.properties[
      "gradleDslAssistant.mavenSearch"
    ],
  );
  assert.ok(manifest.activationEvents.includes("onLanguage:kotlin"));
  assert.ok(manifest.activationEvents.includes("onLanguage:kotlin-script"));
});

test("declares the extension icon and includes a valid PNG asset", async () => {
  assert.equal(manifest.icon, "icon.png");
  const icon = await fs.readFile(path.join(__dirname, "..", manifest.icon));
  assert.deepEqual(icon.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(icon.readUInt32BE(16), 500);
  assert.equal(icon.readUInt32BE(20), 500);
});

test("accepts both Gradle Groovy and Kotlin build script filenames", () => {
  assert.equal(isGradleBuildScript("D:\\project\\build.gradle"), true);
  assert.equal(isGradleBuildScript("D:\\project\\build.gradle.kts"), true);
  assert.equal(isGradleBuildScript("D:\\project\\settings.gradle.kts"), true);
  assert.equal(isGradleBuildScript("D:\\project\\settings.gradle.kts.txt"), false);
});

test("finds the settings root above a subproject build file", async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "gradle-root-"));
  try {
    const subproject = path.join(workspace, "modules", "app");
    await fs.mkdir(subproject, { recursive: true });
    await fs.writeFile(path.join(workspace, "settings.gradle"), "", "utf8");
    await fs.writeFile(path.join(subproject, "build.gradle"), "", "utf8");

    assert.equal(findGradleProjectRoot(subproject, workspace), workspace);
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test("uses the nearest build file when there is no settings file", async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "gradle-root-"));
  try {
    const project = path.join(workspace, "module");
    await fs.mkdir(project);
    await fs.writeFile(path.join(project, "build.gradle"), "", "utf8");

    assert.equal(findGradleProjectRoot(project, workspace), project);
    assert.equal(
      findGradleProjectRoot(path.dirname(workspace), workspace),
      undefined,
    );
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test("validates the Gradle DSL project model response", () => {
  assert.deepEqual(
    parseGradleProjectModelResult(
      JSON.stringify({
        warnings: [],
        projects: [
          {
            path: ":",
            name: "sample",
            tasks: ["build", "bootJar"],
            taskTypes: { build: "DefaultTask", bootJar: "BootJar" },
            taskTypeHierarchy: {
              build: ["DefaultTask", "Task"],
              bootJar: ["BootJar", "Jar", "AbstractArchiveTask", "DefaultTask", "Task"],
            },
            configurations: ["implementation", "runtimeOnly"],
            dependencies: ["org.springframework.boot:spring-boot-starter-web:4.1.1"],
            versionCatalogs: {
              libs: {
                libraries: ["spring-boot-starter"],
                plugins: ["spring-boot"],
                bundles: ["testing"],
                versions: ["spring-boot"],
              },
            },
            extensions: ["java", "application"],
          },
        ],
      }),
    ),
    {
      warnings: [],
      projects: [
        {
          path: ":",
          name: "sample",
          tasks: ["build", "bootJar"],
          taskTypes: { build: "DefaultTask", bootJar: "BootJar" },
          taskTypeHierarchy: {
            build: ["DefaultTask", "Task"],
            bootJar: ["BootJar", "Jar", "AbstractArchiveTask", "DefaultTask", "Task"],
          },
          configurations: ["implementation", "runtimeOnly"],
          dependencies: ["org.springframework.boot:spring-boot-starter-web:4.1.1"],
          versionCatalogs: {
            libs: {
              libraries: ["spring-boot-starter"],
              plugins: ["spring-boot"],
              bundles: ["testing"],
              versions: ["spring-boot"],
            },
          },
          extensions: ["java", "application"],
        },
      ],
    },
  );
  assert.throws(
    () =>
      parseGradleProjectModelResult(
        '{"warnings":[],"projects":[{}]}',
      ),
    /invalid project model/,
  );
});

test("searches dependencies only for coordinates in a dependencies block", () => {
  assert.deepEqual(
    parseDependencyQuery(
      "dependencies {\n    implementation 'org.springframework.boot",
    ),
    {
      coordinatePrefix: "org.springframework.boot",
      keyword: "org.springframework.boot",
    },
  );
  assert.deepEqual(
    parseDependencyQuery(
      "dependencies {\n    implementation 'org.springframework.boot:spring",
    ),
    {
      groupPrefix: "org.springframework.boot",
      artifactPrefix: "spring",
      coordinatePrefix: "org.springframework.boot:spring",
    },
  );
  assert.deepEqual(
    parseDependencyQuery(
      "dependencies {\n    implementation 'org.swisspush.gateleen:",
    ),
    {
      groupPrefix: "org.swisspush.gateleen",
      coordinatePrefix: "org.swisspush.gateleen:",
    },
  );
  assert.deepEqual(
    parseDependencyQuery(
      "dependencies {\n    implementation 'org.springframework.boot:spring-boot",
    ),
    {
      groupPrefix: "org.springframework.boot",
      artifactPrefix: "spring-boot",
      coordinatePrefix: "org.springframework.boot:spring-boot",
    },
  );
  assert.equal(
    parseDependencyQuery("group = 'org.springframework.boot'"),
    undefined,
  );
});

test("deduplicates Maven requests and caches results for non-blocking completions", async () => {
  const originalFetch = global.fetch;
  let fetchCount = 0;
  let requestedQuery;
  global.fetch = async (url) => {
    fetchCount += 1;
    requestedQuery = new URL(url).searchParams.get("q");
    return {
      ok: true,
      json: async () => ({
        response: {
          docs: [
            {
              g: "org.example",
              a: "sample-library",
              latestVersion: "1.2.3",
              p: "jar",
            },
          ],
        },
      }),
    };
  };
  const query = { groupPrefix: "org.example", artifactPrefix: "sample" };
  try {
    assert.deepEqual(getCachedMavenSuggestions(query, 30), []);
    const firstSearch = searchMavenCentral(query, 30);
    const secondSearch = searchMavenCentral(query, 30);
    assert.equal(fetchCount, 1);
    const expected = [
      {
        group: "org.example",
        artifact: "sample-library",
        latestVersion: "1.2.3",
        packaging: "jar",
      },
    ];
    assert.deepEqual(await firstSearch, expected);
    assert.deepEqual(await secondSearch, expected);
    assert.deepEqual(getCachedMavenSuggestions(query, 30), expected);
    assert.equal(requestedQuery, "g:org.example AND a:sample*");
  } finally {
    global.fetch = originalFetch;
  }
});

test("suggests Maven artifacts immediately after an exact group coordinate", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: [],
    taskTypes: {},
    configurations: ["runtimeClasspath", "testCompileClasspath"],
    dependencies: [],
    extensions: [],
  };
  const query = parseDependencyQuery(
    "dependencies {\n    implementation 'org.swisspush.gateleen:",
  );
  assert.ok(query);
  const suggestions = getGradleCompletions(
    "dependencies {\n    implementation 'org.swisspush.gateleen:",
    project,
    [
      {
        group: "org.swisspush.gateleen",
        artifact: "gateleen-core",
        latestVersion: "1.0.0",
        packaging: "jar",
      },
    ],
  );
  assert.ok(
    suggestions.some((item) => item.label === "org.swisspush.gateleen:gateleen-core"),
  );
  assert.ok(
    suggestions.every(
      (item) =>
        item.label !== "runtimeClasspath" &&
        item.label !== "testCompileClasspath",
    ),
  );
});

test("suggests installed plugin IDs in the plugins block", () => {
  const items = getGradleCompletions(
    "plugins {\n    id 'org.springframework",
  );
  assert.ok(items.some((item) => item.label === "org.springframework.boot"));
});

test("suggests the standard top-level Gradle DSL blocks and properties", () => {
  const blocks = getGradleCompletions("sou");
  const properties = getGradleCompletions("ver");
  for (const name of [
    "plugins",
    "dependencies",
    "repositories",
    "tasks",
    "java",
    "publishing",
    "sourceSets",
  ]) {
    assert.ok(blocks.some((item) => item.label === name), name);
  }
  assert.ok(properties.some((item) => item.label === "version"));
});

test("suggests core repository and Java toolchain DSL entries by block", () => {
  const repositories = getGradleCompletions("repositories {\n    mavenC");
  const toolchain = getGradleCompletions(
    "java {\n    toolchain {\n        languageV",
  );
  assert.ok(repositories.some((item) => item.label === "mavenCentral"));
  assert.ok(toolchain.some((item) => item.label === "languageVersion"));
});

test("ignores braces inside comments and strings when determining DSL context", () => {
  const dependencies = getGradleCompletions(
    'dependencies {\n    // } not the end of this block\n    implementation("org.example:lib")\n    implementation("org.example:lib2")\n    implementation("org.',
  );
  assert.ok(
    dependencies.some((item) => item.label === "org.springframework.boot:"),
  );
});

test("supports Kotlin Gradle plugin and dependency call syntax", () => {
  const plugins = getGradleCompletions(
    'plugins {\n    id("org.jetbrains.kotlin',
  );
  const dependencies = getGradleCompletions(
    'dependencies {\n    implementation("org.springframework.boot',
  );
  assert.ok(plugins.some((item) => item.label === "org.jetbrains.kotlin.jvm"));
  assert.ok(
    dependencies.some((item) => item.label === "org.springframework.boot:"),
  );
  assert.ok(
    parseDependencyQuery(
      'dependencies {\n    implementation("org.springframework.boot:spring-boot',
    ),
  );
});

test("suggests project configurations and declared dependencies", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: [],
    configurations: ["implementation", "developmentOnly"],
    dependencies: ["org.springframework.boot:spring-boot-starter-web:4.1.1"],
  };
  const configurations = getGradleCompletions(
    "dependencies {\n    develop",
    project,
  );
  const dependencies = getGradleCompletions(
    "dependencies {\n    implementation 'org.springframework",
    project,
    [
      {
        group: "org.springframework.boot",
        artifact: "spring-boot-starter-data-jpa",
        latestVersion: "4.1.1",
        packaging: "jar",
      },
    ],
  );
  assert.ok(configurations.some((item) => item.label === "developmentOnly"));
  assert.ok(
    dependencies.some(
      (item) =>
        item.label ===
        "org.springframework.boot:spring-boot-starter-web:4.1.1",
    ),
  );
  assert.ok(
    dependencies.some(
      (item) =>
        item.label ===
        "org.springframework.boot:spring-boot-starter-data-jpa",
    ),
  );
});

test("offers Maven group IDs for a short org prefix", () => {
  const suggestions = getGradleCompletions(
    "dependencies {\n    implementation 'org.",
  );
  assert.ok(
    suggestions.some(
      (item) => item.label === "org.springframework.boot:",
    ),
  );
});

test("suggests existing tasks and task configuration methods", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: ["buildAssets", "bootJar", "processResources"],
    taskTypes: {
      buildAssets: "Exec",
      bootJar: "BootJar",
      processResources: "ProcessResources",
    },
    configurations: [],
    dependencies: [],
    extensions: ["java"],
  };
  const taskNames = getGradleCompletions("tasks.named('boot", project);
  const taskMethods = getGradleCompletions("tasks.re");
  const taskActions = getGradleCompletions(
    "tasks.named('bootJar') {\n    dep",
    project,
  );
  assert.ok(taskNames.some((item) => item.label === "bootJar"));
  assert.ok(taskMethods.some((item) => item.label === "register"));
  assert.ok(taskActions.some((item) => item.label === "dependsOn"));
});

test("suggests task-type-specific APIs for Kotlin and Groovy registrations", () => {
  const kotlinCopy = getGradleCompletions(
    'tasks.register<Copy>("copyAssets") {\n    fr',
  );
  const groovyJar = getGradleCompletions(
    "tasks.register('archive', Jar) {\n    archive",
  );
  const kotlinTest = getGradleCompletions(
    'tasks.named<Test>("test") {\n    useJUnit',
  );
  assert.ok(kotlinCopy.some((item) => item.label === "from"));
  assert.ok(kotlinCopy.some((item) => item.label === "into"));
  assert.ok(groovyJar.some((item) => item.label === "archiveBaseName"));
  assert.ok(kotlinTest.some((item) => item.label === "useJUnitPlatform"));
});

test("uses the Gradle model for applied extensions and existing task types", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: ["copyAssets"],
    taskTypes: { copyAssets: "Copy" },
    configurations: [],
    dependencies: [],
    extensions: ["java", "application", "publishing"],
  };
  const extensions = getGradleCompletions(
    'extensions.configure("ja',
    project,
  );
  const taskActions = getGradleCompletions(
    "tasks.named('copyAssets') {\n    fr",
    project,
  );
  assert.ok(extensions.some((item) => item.label === "java"));
  assert.ok(taskActions.some((item) => item.label === "from"));
});

test("suggests project task names in task dependencies and ordering rules", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: ["compileJava", "verify"],
    taskTypes: { compileJava: "JavaCompile", verify: "DefaultTask" },
    configurations: [],
    dependencies: [],
    extensions: [],
  };
  for (const expression of [
    "dependsOn 'comp",
    "mustRunAfter('comp",
    "shouldRunAfter 'comp",
    "finalizedBy('comp",
  ]) {
    const suggestions = getGradleCompletions(
      `tasks.named('verify') {\n    ${expression}`,
      project,
    );
    assert.ok(
      suggestions.some((item) => item.label === "compileJava"),
      expression,
    );
  }
});

test("inherits task API completions from known Gradle superclasses", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: ["bootJar"],
    taskTypes: { bootJar: "BootJar" },
    taskTypeHierarchy: {
      bootJar: ["BootJar", "Jar", "AbstractArchiveTask", "DefaultTask", "Task"],
    },
    configurations: [],
    dependencies: [],
    extensions: [],
  };
  const suggestions = getGradleCompletions(
    "tasks.named('bootJar') {\n    preserveFile",
    project,
  );
  assert.ok(suggestions.some((item) => item.label === "preserveFileTimestamps"));
  assert.ok(suggestions.some((item) => item.label === "archiveFile"));
});

test("uses registered custom task names to find their inherited Gradle APIs", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: ["customArchive"],
    taskTypes: { customArchive: "CustomArchive" },
    taskTypeHierarchy: {
      customArchive: [
        "CustomArchive",
        "Jar",
        "AbstractArchiveTask",
        "AbstractCopyTask",
        "ConventionTask",
        "DefaultTask",
        "Task",
      ],
    },
    configurations: [],
    dependencies: [],
    extensions: [],
  };
  const groovy = getGradleCompletions(
    "tasks.register('customArchive', CustomArchive) {\n    archiveF",
    project,
  );
  const kotlin = getGradleCompletions(
    'tasks.register<CustomArchive>("customArchive") {\n    archiveF',
    project,
  );
  assert.ok(groovy.some((item) => item.label === "archiveFile"));
  assert.ok(kotlin.some((item) => item.label === "archiveFile"));
});

test("suggests version catalog library and plugin aliases as Gradle accessors", () => {
  const project = {
    path: ":",
    name: "sample",
    tasks: [],
    taskTypes: {},
    configurations: [],
    dependencies: [],
    versionCatalogs: {
      libs: {
        libraries: ["spring-boot-starter-web", "junit-jupiter"],
        plugins: ["spring-boot"],
        bundles: ["testing"],
        versions: ["spring-boot"],
      },
      tools: {
        libraries: ["kotlin-stdlib"],
        plugins: ["spotless"],
        bundles: [],
        versions: [],
      },
    },
    extensions: [],
  };
  const libraryAliases = getGradleCompletions(
    "dependencies {\n    implementation(libs.spring",
    project,
  );
  const pluginAliases = getGradleCompletions(
    "plugins {\n    alias(libs.plugins.spring",
    project,
  );
  const customCatalog = getGradleCompletions(
    "dependencies {\n    implementation(tools.kotlin",
    project,
  );
  assert.ok(
    libraryAliases.some((item) => item.label === "libs.spring.boot.starter.web"),
  );
  assert.ok(pluginAliases.some((item) => item.label === "libs.plugins.spring.boot"));
  assert.ok(customCatalog.some((item) => item.label === "tools.kotlin.stdlib"));
});

test("keeps tasks receiver outside the method completion replacement range", () => {
  assert.equal(getGradleCompletionReplacementStart("tasks.re"), 6);
  assert.equal(getGradleCompletionReplacementStart("tasks."), 6);
  assert.equal(getGradleCompletionReplacementStart("tasks.named<Jar>("), 17);
  assert.equal(
    getGradleCompletionReplacementStart(
      'implementation("org.springframework.boot:spring-boot',
      "org.springframework.boot:spring-boot",
    ),
    16,
  );
});

test("suggests popular dependencies directly inside implementation quotes", () => {
  const query = parseDependencyQuery("dependencies {\n    implementation '");
  assert.ok(query);
  assert.equal(query.coordinatePrefix, "");
  assert.equal(query.keyword, "");

  const cached = getCachedMavenSuggestions(query, 10);
  assert.ok(cached.length > 0);
  assert.ok(cached.some((item) => item.artifact === "spring-boot-starter"));
  assert.ok(cached.some((item) => item.artifact === "guava"));

  const completions = getGradleCompletions(
    "dependencies {\n    implementation '",
    undefined,
    cached,
    "groovy",
  );
  assert.ok(
    completions.some(
      (item) => item.label === "org.springframework.boot:spring-boot-starter",
    ),
  );
  assert.ok(
    completions.some((item) => item.label === "com.google.guava:guava"),
  );
});

test("suggests artifact versions when typing group:artifact:", () => {
  const query = parseDependencyQuery(
    "dependencies {\n    implementation 'org.slf4j:slf4j-api:",
  );
  assert.ok(query);
  assert.equal(query.isVersionQuery, true);
  assert.equal(query.groupPrefix, "org.slf4j");
  assert.equal(query.artifactPrefix, "slf4j-api");
  assert.equal(query.versionPrefix, "");

  const versions = [
    {
      group: "org.slf4j",
      artifact: "slf4j-api",
      latestVersion: "2.0.17",
      packaging: "jar",
    },
    {
      group: "org.slf4j",
      artifact: "slf4j-api",
      latestVersion: "2.0.16",
      packaging: "jar",
    },
    {
      group: "org.slf4j",
      artifact: "slf4j-api",
      latestVersion: "1.7.36",
      packaging: "jar",
    },
  ];

  const completions = getGradleCompletions(
    "dependencies {\n    implementation 'org.slf4j:slf4j-api:",
    undefined,
    versions,
    "groovy",
  );

  assert.ok(
    completions.some(
      (item) => item.label === "org.slf4j:slf4j-api:2.0.17",
    ),
  );
  assert.ok(
    completions.some(
      (item) => item.label === "org.slf4j:slf4j-api:1.7.36",
    ),
  );
  assert.ok(
    completions.every((item) => item.detail.includes("Maven Central version")),
  );
});

test("differentiates Kotlin and Groovy DSL completions", () => {
  const kotlinCompletions = getGradleCompletions(
    "dependencies {\n    ",
    undefined,
    [],
    "kotlin",
  );
  const groovyCompletions = getGradleCompletions(
    "dependencies {\n    ",
    undefined,
    [],
    "groovy",
  );

  const kotlinImpl = kotlinCompletions.find((item) => item.label === "implementation");
  const groovyImpl = groovyCompletions.find((item) => item.label === "implementation");

  assert.ok(kotlinImpl);
  assert.ok(groovyImpl);
  assert.equal(kotlinImpl.insertText, 'implementation("$0")');
  assert.equal(groovyImpl.insertText, "implementation '$0'");

  const kotlinPlugins = getGradleCompletions(
    "plugins {\n    ",
    undefined,
    [],
    "kotlin",
  );
  assert.ok(kotlinPlugins.some((item) => item.label === 'kotlin("jvm")'));
  assert.ok(kotlinPlugins.some((item) => item.label === 'kotlin("android")'));
});

test("declares the Add Dependency command in manifest", () => {
  assert.ok(
    manifest.contributes.commands.some(
      (cmd) => cmd.command === "gradleDslAssistant.addDependency",
    ),
  );
  assert.ok(
    manifest.activationEvents.includes("onCommand:gradleDslAssistant.addDependency"),
  );
});

test("parses Version Catalog TOML content without requiring Gradle execution", () => {
  const toml = `
# Global dependencies
[versions]
junit = "5.11.0"
spring = "3.4.0"

[libraries]
spring-boot-starter = { module = "org.springframework.boot:spring-boot-starter", version.ref = "spring" }
junit-jupiter = { module = "org.junit.jupiter:junit-jupiter", version.ref = "junit" }
"guava.bundle" = "com.google.guava:guava:33.4.0-jre"

[bundles]
testing = ["junit-jupiter"]

[plugins]
spring-boot = { id = "org.springframework.boot", version.ref = "spring" }
kotlin-jvm = "org.jetbrains.kotlin.jvm:2.1.0"
`;

  const parsed = parseVersionCatalogToml(toml);
  assert.deepEqual(parsed.versions, ["junit", "spring"]);
  assert.deepEqual(parsed.libraries, ["guava.bundle", "junit-jupiter", "spring-boot-starter"]);
  assert.deepEqual(parsed.bundles, ["testing"]);
  assert.deepEqual(parsed.plugins, ["kotlin-jvm", "spring-boot"]);
});

test("loads local version catalogs from project gradle directory", async () => {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), "catalog-test-"));
  try {
    const gradleDir = path.join(projectRoot, "gradle");
    await fs.mkdir(gradleDir, { recursive: true });
    await fs.writeFile(
      path.join(gradleDir, "libs.versions.toml"),
      `
[libraries]
commons-io = "commons-io:commons-io:2.16.1"

[plugins]
spotless = "com.diffplug.spotless:6.25.0"
`,
      "utf8",
    );

    const catalogs = loadLocalVersionCatalogs(projectRoot);
    assert.ok(catalogs.libs);
    assert.deepEqual(catalogs.libs.libraries, ["commons-io"]);
    assert.deepEqual(catalogs.libs.plugins, ["spotless"]);

    // Instant completion using synthetic project model
    const completions = getGradleCompletions(
      "dependencies {\n    implementation(libs.",
      {
        path: ":",
        name: "test-project",
        tasks: [],
        taskTypes: {},
        configurations: [],
        dependencies: [],
        versionCatalogs: catalogs,
        extensions: [],
      },
      [],
      "kotlin",
    );

    assert.ok(
      completions.some(
        (c) => c.label === "libs.commons.io" && c.detail.includes("commons-io"),
      ),
    );
  } finally {
    await fs.rm(projectRoot, { recursive: true, force: true });
  }
});

test("searches Maven Central for keyword queries like jjwt and generates filterText", async () => {
  const query = parseDependencyQuery("dependencies {\n    implementation 'jjwt");
  assert.ok(query);
  assert.equal(query.keyword, "jjwt");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        response: {
          docs: [
            {
              g: "io.jsonwebtoken",
              a: "jjwt",
              latestVersion: "0.12.6",
              p: "jar",
              versionCount: 18,
            },
            {
              g: "io.jsonwebtoken",
              a: "jjwt-api",
              latestVersion: "0.12.6",
              p: "jar",
              versionCount: 22,
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  let results;
  try {
    results = await searchMavenCentral(query, 10);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(results.length > 0);
  assert.ok(results.some((r) => r.group === "io.jsonwebtoken" && r.artifact === "jjwt"));

  const completions = getGradleCompletions(
    "dependencies {\n    implementation 'jjwt",
    undefined,
    results,
    "groovy",
  );

  const jjwtCompletion = completions.find((c) =>
    c.label === "io.jsonwebtoken:jjwt",
  );
  assert.ok(jjwtCompletion);
  assert.ok(jjwtCompletion.insertText?.startsWith("io.jsonwebtoken:jjwt:"));
  assert.ok(jjwtCompletion.filterText?.includes("jjwt"));
});

test("provides exhaustive Gradle DSL documentation for core blocks, keywords, and plugins", () => {
  // Core blocks
  assert.ok(GRADLE_DSL_DOCS.plugins);
  assert.ok(GRADLE_DSL_DOCS.plugins.docUrl?.includes("plugins.html"));
  assert.ok(GRADLE_DSL_DOCS.dependencies);
  assert.ok(GRADLE_DSL_DOCS.repositories);
  assert.ok(GRADLE_DSL_DOCS.tasks);
  assert.ok(GRADLE_DSL_DOCS.java);
  assert.ok(GRADLE_DSL_DOCS.toolchain);
  assert.ok(GRADLE_DSL_DOCS.application);
  assert.ok(GRADLE_DSL_DOCS.publishing);
  assert.ok(GRADLE_DSL_DOCS.allprojects);
  assert.ok(GRADLE_DSL_DOCS.subprojects);
  assert.ok(GRADLE_DSL_DOCS.buildscript);

  // Plugin keywords & helpers
  assert.ok(GRADLE_DSL_DOCS.id);
  assert.ok(GRADLE_DSL_DOCS.alias);
  assert.ok(GRADLE_DSL_DOCS.version);
  assert.ok(GRADLE_DSL_DOCS.apply);
  assert.ok(GRADLE_DSL_DOCS.kotlin);

  // Dependency configurations
  assert.ok(GRADLE_DSL_DOCS.implementation);
  assert.ok(GRADLE_DSL_DOCS.api);
  assert.ok(GRADLE_DSL_DOCS.compileOnly);
  assert.ok(GRADLE_DSL_DOCS.runtimeOnly);
  assert.ok(GRADLE_DSL_DOCS.testImplementation);
  assert.ok(GRADLE_DSL_DOCS.platform);
  assert.ok(GRADLE_DSL_DOCS.enforcedPlatform);

  // Repositories
  assert.ok(GRADLE_DSL_DOCS.mavenCentral);
  assert.ok(GRADLE_DSL_DOCS.google);
  assert.ok(GRADLE_DSL_DOCS.gradlePluginPortal);
  assert.ok(GRADLE_DSL_DOCS.mavenLocal);

  // Tasks methods & actions
  assert.ok(GRADLE_DSL_DOCS.register);
  assert.ok(GRADLE_DSL_DOCS.named);
  assert.ok(GRADLE_DSL_DOCS.dependsOn);
  assert.ok(GRADLE_DSL_DOCS.doFirst);
  assert.ok(GRADLE_DSL_DOCS.doLast);
  assert.ok(GRADLE_DSL_DOCS.from);
  assert.ok(GRADLE_DSL_DOCS.into);
  assert.ok(GRADLE_DSL_DOCS.useJUnitPlatform);

  // Major plugins
  assert.ok(GRADLE_DSL_DOCS["org.springframework.boot"]);
  assert.ok(GRADLE_DSL_DOCS["org.jetbrains.kotlin.jvm"]);
  assert.ok(GRADLE_DSL_DOCS["com.android.application"]);
  assert.ok(GRADLE_DSL_DOCS["com.diffplug.spotless"]);
  assert.ok(GRADLE_DSL_DOCS["com.gradleup.shadow"]);

  // Multi-project & settings
  assert.ok(GRADLE_DSL_DOCS.rootProject);
  assert.ok(GRADLE_DSL_DOCS["rootProject.name"]);
  assert.ok(GRADLE_DSL_DOCS.name);
  assert.ok(GRADLE_DSL_DOCS.include);
  assert.ok(GRADLE_DSL_DOCS.includeFlat);
  assert.ok(GRADLE_DSL_DOCS.includeBuild);

  // Spring dependency management & BOMs
  assert.ok(GRADLE_DSL_DOCS.dependencyManagement);
  assert.ok(GRADLE_DSL_DOCS.imports);
  assert.ok(GRADLE_DSL_DOCS.mavenBom);

  // Standard lifecycle & test tasks
  assert.ok(GRADLE_DSL_DOCS.test);
  assert.ok(GRADLE_DSL_DOCS.build);
  assert.ok(GRADLE_DSL_DOCS.clean);
  assert.ok(GRADLE_DSL_DOCS.assemble);
  assert.ok(GRADLE_DSL_DOCS.check);
  assert.ok(GRADLE_DSL_DOCS.bootJar);
  assert.ok(GRADLE_DSL_DOCS.bootRun);
});

test("re-ranks Maven Central results based on popular adoption and dev aliases", () => {
  const rawResults = [
    { group: "com.ibeetl", artifact: "postgres", latestVersion: "3.22.0", packaging: "jar", versionCount: 10 },
    { group: "org.webjars.npm", artifact: "postgres-array", latestVersion: "2.0.0", packaging: "jar", versionCount: 1 },
    { group: "org.postgresql", artifact: "postgresql", latestVersion: "42.7.7", packaging: "jar", versionCount: 196 },
    { group: "net.piotrturski.testegration", artifact: "postgres", latestVersion: "0.0.2", packaging: "jar", versionCount: 1 },
  ];

  const ranked = rankMavenArtifacts(rawResults, "postgres");
  assert.equal(ranked[0].group, "org.postgresql");
  assert.equal(ranked[0].artifact, "postgresql");
  assert.equal(ranked[0].latestVersion, "42.7.7");

  // Verify alias mappings exist for common developer intents
  assert.ok(DEV_QUERY_ALIASES.postgres);
  assert.ok(DEV_QUERY_ALIASES.mysql);
  assert.ok(DEV_QUERY_ALIASES.sqlite);
  assert.ok(DEV_QUERY_ALIASES.jjwt);
  assert.ok(DEV_QUERY_ALIASES.lombok);
  assert.ok(DEV_QUERY_ALIASES["spring-web"]);
});

test("parses declared dependencies and compares semantic versions for CodeLens", () => {
  const groovyScript = [
    "dependencies {",
    "    implementation 'org.postgresql:postgresql:42.5.0'",
    "    testImplementation 'org.junit.jupiter:junit-jupiter:5.10.0'",
    "    compileOnly('org.projectlombok:lombok:1.18.30')",
    "}",
  ].join("\n");

  const parsed = parseDeclaredDependencies(groovyScript, "groovy");
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].group, "org.postgresql");
  assert.equal(parsed[0].artifact, "postgresql");
  assert.equal(parsed[0].version, "42.5.0");
  assert.equal(parsed[0].configuration, "implementation");

  // Version comparison
  assert.equal(isNewerVersion("42.5.0", "42.7.7"), true);
  assert.equal(isNewerVersion("42.7.7", "42.5.0"), false);
  assert.equal(isNewerVersion("42.7.7", "42.7.7"), false);
  assert.equal(isNewerVersion("3.3.0", "3.4.3"), true);
  assert.equal(isNewerVersion("1.0.0-RELEASE", "1.0.1-RELEASE"), true);
});

test("detects Kotlin DSL syntax errors (single quotes, missing parens)", () => {
  const kotlinScript = [
    "plugins {",
    "    id('org.springframework.boot') version '3.4.0'",
    "}",
    "dependencies {",
    "    implementation 'org.postgresql:postgresql:42.7.7'",
    '    implementation "com.google.guava:guava:33.0.0"',
    "}",
  ].join("\n");

  const problems = lintGradleDocument(kotlinScript, "kotlin");
  assert.ok(problems.length >= 2);

  const singleQuoteProb = problems.find(
    (p) => p.code === DIAGNOSTIC_CODES.KOTLIN_SINGLE_QUOTE,
  );
  assert.ok(singleQuoteProb);

  const missingParensProb = problems.find(
    (p) => p.code === DIAGNOSTIC_CODES.KOTLIN_MISSING_PARENS,
  );
  assert.ok(missingParensProb);
});

test("detects deprecated configurations and unresolved Version Catalog accessors", () => {
  const script = [
    "dependencies {",
    "    compile 'org.apache.commons:commons-lang3:3.12.0'",
    "    testCompile 'junit:junit:4.13.2'",
    "    implementation libs.unknown.spring.cloud",
    "}",
  ].join("\n");

  const fakeCatalog = {
    libraries: ["spring-boot-starter-web", "junit-jupiter"],
    plugins: ["spring-boot"],
    bundles: [],
    versions: [],
  };

  const problems = lintGradleDocument(script, "groovy", [fakeCatalog]);
  const deprecatedCompile = problems.find(
    (p) => p.code === DIAGNOSTIC_CODES.DEPRECATED_CONFIGURATION,
  );
  assert.ok(deprecatedCompile);
  assert.ok(deprecatedCompile.message.includes("removed in Gradle 7"));

  const unresolved = problems.find(
    (p) => p.code === DIAGNOSTIC_CODES.UNRESOLVED_CATALOG_ACCESSOR,
  );
  assert.ok(unresolved);
});

test("computes clean TOML alias for Version Catalog extraction", () => {
  assert.equal(computeTomlAlias("postgresql", "org.postgresql"), "postgresql");
  assert.equal(
    computeTomlAlias("spring-boot-starter-web", "org.springframework.boot"),
    "spring-boot-web",
  );
  assert.equal(
    computeTomlAlias("commons-lang3", "org.apache.commons"),
    "commons-lang3",
  );
});

test("strictly restricts completions on dot receivers (e.g. tasks. and rootProject.)", () => {
  // 1. tasks.
  const taskCompletions = getGradleCompletions("tasks.", undefined, [], "groovy");
  assert.ok(taskCompletions.length > 0);

  // Must contain TaskContainer methods
  assert.ok(taskCompletions.some((c) => c.label === "named"));
  assert.ok(taskCompletions.some((c) => c.label === "register"));
  assert.ok(taskCompletions.some((c) => c.label === "withType"));
  assert.ok(taskCompletions.some((c) => c.label === "configureEach"));

  // Must contain standard tasks
  assert.ok(taskCompletions.some((c) => c.label === "test"));
  assert.ok(taskCompletions.some((c) => c.label === "build"));

  // MUST NEVER contain top-level declarations
  assert.equal(taskCompletions.some((c) => c.label === "allprojects"), false);
  assert.equal(taskCompletions.some((c) => c.label === "dependencies"), false);
  assert.equal(taskCompletions.some((c) => c.label === "configurations"), false);
  assert.equal(taskCompletions.some((c) => c.label === "buildscript"), false);
  assert.equal(taskCompletions.some((c) => c.label === "plugins"), false);
  assert.equal(taskCompletions.some((c) => c.label === "repositories"), false);

  // 2. rootProject.
  const projectCompletions = getGradleCompletions("rootProject.", undefined, [], "groovy");
  assert.ok(projectCompletions.length > 0);
  assert.ok(projectCompletions.some((c) => c.label === "name"));
  assert.ok(projectCompletions.some((c) => c.label === "group"));
  assert.ok(projectCompletions.some((c) => c.label === "version"));

  // MUST NOT suggest plugins block or buildscript block as properties of rootProject
  assert.equal(projectCompletions.some((c) => c.label === "plugins"), false);
  assert.equal(projectCompletions.some((c) => c.label === "buildscript"), false);
});

test("specializes root completions for settings.gradle(.kts)", () => {
  assert.equal(isGradleSettingsScript("settings.gradle"), true);
  assert.equal(isGradleSettingsScript("project/settings.gradle.kts"), true);
  assert.equal(isGradleSettingsScript("build.gradle.kts"), false);

  const settingsRoot = getGradleCompletions("", undefined, [], "kotlin", "settings");
  assert.ok(settingsRoot.some((c) => c.label === "rootProject"));
  assert.ok(settingsRoot.some((c) => c.label === "include"));
  assert.ok(settingsRoot.some((c) => c.label === "pluginManagement"));
  assert.ok(settingsRoot.some((c) => c.label === "dependencyResolutionManagement"));
  assert.equal(settingsRoot.some((c) => c.label === "dependencies"), false);
  assert.equal(settingsRoot.some((c) => c.label === "java"), false);
});

test("supports chained dot receivers and Android/KMP DSL blocks", () => {
  const toolchain = getGradleCompletions("java.toolchain.", undefined, [], "kotlin");
  assert.ok(toolchain.some((c) => c.label === "languageVersion"));
  assert.ok(toolchain.some((c) => c.label === "vendor"));
  assert.equal(toolchain.some((c) => c.label === "allprojects"), false);

  const buildDir = getGradleCompletions("layout.buildDirectory.", undefined, [], "kotlin");
  assert.ok(buildDir.some((c) => c.label === "dir"));
  assert.ok(buildDir.some((c) => c.label === "file"));

  const taskChained = getGradleCompletions('tasks.named("test").', undefined, [], "kotlin");
  assert.ok(taskChained.some((c) => c.label === "configure"));
  assert.equal(taskChained.some((c) => c.label === "allprojects"), false);
  assert.equal(getGradleCompletionReplacementStart('tasks.named("test").co'), 20);

  const androidBlock = getGradleCompletions("android {\n    ", undefined, [], "kotlin");
  assert.ok(androidBlock.some((c) => c.label === "compileSdk"));
  assert.ok(androidBlock.some((c) => c.label === "defaultConfig"));
  assert.ok(androidBlock.some((c) => c.label === "buildTypes"));

  const kotlinBlock = getGradleCompletions("kotlin {\n    ", undefined, [], "kotlin");
  assert.ok(kotlinBlock.some((c) => c.label === "jvmToolchain"));
  assert.ok(kotlinBlock.some((c) => c.label === "sourceSets"));

  assert.ok(GRADLE_DSL_DOCS.android);
  assert.ok(GRADLE_DSL_DOCS.defaultConfig);
  assert.ok(GRADLE_DSL_DOCS.buildFeatures);
  assert.ok(GRADLE_DSL_DOCS.kotlin);
  assert.ok(GRADLE_DSL_DOCS.jvmToolchain);
});

test("ignores block comments in linter and catches Kotlin single quotes in settings.gradle.kts", () => {
  const ktsWithComments = [
    "/*",
    " * compile 'ignored:in-comment:1.0'",
    " */",
    "rootProject.name = 'my-app'",
    'val sep = \',\'',
  ].join("\n");

  const problems = lintGradleDocument(ktsWithComments, "kotlin");
  assert.equal(
    problems.some((p) => p.code === DIAGNOSTIC_CODES.DEPRECATED_CONFIGURATION),
    false,
  );
  const singleQuotes = problems.filter(
    (p) => p.code === DIAGNOSTIC_CODES.KOTLIN_SINGLE_QUOTE,
  );
  assert.equal(singleQuotes.length, 1);
  assert.equal(singleQuotes[0].line, 3);
});

test("uses consistent gradleDslAssistant.* command IDs and hides internal commands from palette", () => {
  const commandIds = manifest.contributes.commands.map((c) => c.command);
  assert.ok(commandIds.every((id) => id.startsWith("gradleDslAssistant.")));
  const hidden = manifest.contributes.menus.commandPalette.map((m) => m.command);
  assert.ok(hidden.includes("gradleDslAssistant.updateDependencyVersion"));
  assert.ok(hidden.includes("gradleDslAssistant.updateAllDependencies"));
  assert.ok(hidden.includes("gradleDslAssistant.extractToVersionCatalog"));
  assert.ok(manifest.activationEvents.includes("workspaceContains:**/*.versions.toml"));
  assert.ok(manifest.activationEvents.includes("workspaceContains:**/*.gradle.kts"));
});

test("provides full intelligence for Version Catalog (*.versions.toml) files", () => {
  assert.equal(isVersionCatalogFile("gradle/libs.versions.toml"), true);
  assert.equal(isVersionCatalogFile("build.gradle.kts"), false);

  const toml = [
    "[versions]",
    'springBoot = "3.4.0"',
    'postgres = "42.5.0"',
    "",
    "[libraries]",
    'spring-web = { module = "org.springframework.boot:spring-boot-starter-web", version.ref = "springBoot" }',
    'pg = { module = "org.postgresql:postgresql", version.ref = "postgres" }',
    'guava = { module = "com.google.guava:guava", version = "32.0.0-jre" }',
    'broken = { module = "org.slf4j:slf4j-api", version.ref = "missingVer" }',
  ].join("\n");

  // 1. Parse entries & update targets for CodeLens
  const parsed = parseVersionCatalogEntries(toml);
  assert.equal(parsed.versions.get("springBoot")?.value, "3.4.0");
  assert.equal(parsed.versions.get("postgres")?.line, 2);

  const targets = parseTomlUpdateTargets(toml);
  assert.equal(targets.length, 3);
  assert.equal(targets[0].group, "org.springframework.boot");
  assert.equal(targets[0].line, 1); // points to [versions] springBoot line
  assert.equal(targets[2].group, "com.google.guava");
  assert.equal(targets[2].line, 7); // points to inline version line

  // 2. Lint unresolved version.ref
  const problems = lintVersionCatalog(toml);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].code, TOML_DIAGNOSTIC_CODES.UNRESOLVED_VERSION_REF);
  assert.equal(problems[0].line, 8);

  // 3. Go-to-Definition & Hover on version.ref
  const lineWithRef = 'pg = { module = "org.postgresql:postgresql", version.ref = "postgres" }';
  const refCol = lineWithRef.indexOf("postgres\"");
  assert.equal(findVersionRefDefinitionLine(toml, lineWithRef, refCol), 2);
  const hoverMd = getTomlHoverMarkdown(lineWithRef, refCol, toml);
  assert.ok(hoverMd?.includes("42.5.0"));

  // 4. Completions for version.ref and module = "..."
  const refCompletions = getTomlCompletions('my-lib = { module = "a:b", version.ref = "', toml, []);
  assert.ok(refCompletions.some((c) => c.label === "springBoot"));
  assert.ok(refCompletions.some((c) => c.label === "postgres"));

  const modQuery = parseTomlDependencyQuery('my-lib = { module = "org.postgresql:post');
  assert.equal(modQuery?.groupPrefix, "org.postgresql");
  assert.equal(modQuery?.artifactPrefix, "post");
});

test("intelligently ranks Spring Boot starters based on project stack (e.g. Spring Web -> MCP Server)", () => {
  const buildKts = [
    "plugins {",
    '    id("org.springframework.boot") version "3.4.3"',
    "}",
    "dependencies {",
    '    implementation("org.springframework.boot:spring-boot-starter-web")',
    '    implementation("org.springframework.boot:spring-boot-starter-data-jpa")',
    "}",
  ].join("\n");

  const ctx = analyzeSpringProjectContext(buildKts);
  assert.equal(ctx.isSpringBoot, true);
  assert.equal(ctx.bootVersion, "3.4.3");
  assert.equal(ctx.hasWebMvc, true);
  assert.equal(ctx.hasDataJpa, true);

  const starters = [
    {
      id: "spring-ai-mcp-client",
      name: "Model Context Protocol Client",
      description: "MCP client",
      groupName: "AI",
      groupId: "org.springframework.ai",
      artifactId: "spring-ai-starter-mcp-client",
      scope: "compile",
      bom: {
        id: "spring-ai",
        groupId: "org.springframework.ai",
        artifactId: "spring-ai-bom",
        version: "1.0.0",
      },
    },
    {
      id: "spring-ai-mcp-server",
      name: "Model Context Protocol Server",
      description: "MCP server",
      groupName: "AI",
      groupId: "org.springframework.ai",
      artifactId: "spring-ai-starter-mcp-server",
      scope: "compile",
      bom: {
        id: "spring-ai",
        groupId: "org.springframework.ai",
        artifactId: "spring-ai-bom",
        version: "1.0.0",
      },
    },
    {
      id: "webflux",
      name: "Spring Reactive Web",
      description: "Reactive web",
      groupName: "Web",
      groupId: "org.springframework.boot",
      artifactId: "spring-boot-starter-webflux",
      scope: "compile",
    },
    {
      id: "postgresql",
      name: "PostgreSQL Driver",
      description: "JDBC driver",
      groupName: "SQL",
      groupId: "org.postgresql",
      artifactId: "postgresql",
      scope: "runtime",
    },
  ];

  const ranked = scoreAndSortStarters(starters, ctx);
  assert.equal(ranked[0].starter.id, "spring-ai-mcp-server");
  assert.equal(ranked[0].starter.artifactId, "spring-ai-starter-mcp-server-webmvc");
  assert.ok(ranked[0].recommendedReason?.includes("Spring Web"));

  const webfluxEntry = ranked.find((r) => r.starter.id === "webflux");
  assert.ok(webfluxEntry?.warningReason?.toLowerCase().includes("conflicts"));

  // Check BOM + configuration snippet generation in Kotlin DSL
  const snippets = buildStarterSnippets([ranked[0], ranked[1]], ctx, "kotlin");
  assert.ok(snippets.includes('implementation(platform("org.springframework.ai:spring-ai-bom:1.0.0"))'));
  assert.ok(snippets.includes('implementation("org.springframework.ai:spring-ai-starter-mcp-server-webmvc")'));
  assert.ok(snippets.includes('runtimeOnly("org.postgresql:postgresql")'));

  // Also verify WebFlux project adapts MCP server to webflux variant
  const webfluxCtx = analyzeSpringProjectContext(
    'dependencies { implementation("org.springframework.boot:spring-boot-starter-webflux") }',
  );
  const webfluxRanked = scoreAndSortStarters(starters, webfluxCtx);
  const mcpServerForFlux = webfluxRanked.find((r) => r.starter.id === "spring-ai-mcp-server");
  assert.equal(mcpServerForFlux?.starter.artifactId, "spring-ai-starter-mcp-server-webflux");
});

test("resolves stack-adapted starter coordinates from start.spring.io/build.gradle diff", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("spring-ai-mcp-server")) {
      return new Response(
        [
          "ext { set('springAiVersion', \"2.0.3\") }",
          "dependencies {",
          "    implementation 'org.springframework.boot:spring-boot-starter-webmvc'",
          "    implementation 'org.springframework.ai:spring-ai-starter-mcp-server-webmvc'",
          "}",
          "dependencyManagement {",
          "    imports { mavenBom \"org.springframework.ai:spring-ai-bom:${springAiVersion}\" }",
          "}",
        ].join("\n"),
        { status: 200 },
      );
    }
    return new Response(
      [
        "dependencies {",
        "    implementation 'org.springframework.boot:spring-boot-starter-webmvc'",
        "}",
      ].join("\n"),
      { status: 200 },
    );
  };

  try {
    const ctx = analyzeSpringProjectContext(
      'dependencies { implementation("org.springframework.boot:spring-boot-starter-web") }',
    );
    const resolved = await resolveInitializrDependenciesForStack(
      "4.1.3",
      ["spring-ai-mcp-server"],
      ctx,
    );
    assert.ok(resolved);
    assert.equal(resolved.dependencies.length, 1);
    assert.equal(
      resolved.dependencies[0].artifactId,
      "spring-ai-starter-mcp-server-webmvc",
    );
    assert.equal(resolved.boms[0].artifactId, "spring-ai-bom");
    assert.equal(resolved.boms[0].version, "2.0.3");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetches and joins Spring Initializr metadata and dependency coordinates", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/metadata/client")) {
      return new Response(
        JSON.stringify({
          bootVersion: { default: "3.4.3", values: [{ id: "3.4.3", name: "3.4.3" }] },
          dependencies: {
            values: [
              {
                name: "AI",
                values: [
                  { id: "spring-ai-mcp-server", name: "MCP Server", description: "MCP" },
                ],
              },
            ],
          },
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        bootVersion: "3.4.3",
        dependencies: {
          "spring-ai-mcp-server": {
            groupId: "org.springframework.ai",
            artifactId: "spring-ai-starter-mcp-server",
            scope: "compile",
            bom: "spring-ai",
          },
        },
        boms: {
          "spring-ai": {
            groupId: "org.springframework.ai",
            artifactId: "spring-ai-bom",
            version: "1.0.0",
          },
        },
      }),
      { status: 200 },
    );
  };

  try {
    const res = await fetchSpringStarters("3.4.3");
    assert.equal(res.bootVersion, "3.4.3");
    assert.equal(res.starters.length, 1);
    assert.equal(res.starters[0].bom?.artifactId, "spring-ai-bom");
  } finally {
    globalThis.fetch = originalFetch;
  }
});





