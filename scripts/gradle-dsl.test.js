const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const manifest = require("../package.json");
const {
  findGradleProjectRoot,
  parseGradleProjectModelResult,
} = require("../out/gradleModel.js");
const {
  getGradleCompletionReplacementStart,
  getGradleCompletions,
  isGradleBuildScript,
} = require("../out/gradleCompletions.js");
const { parseDependencyQuery } = require("../out/mavenCentral.js");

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
            configurations: ["implementation", "runtimeOnly"],
            dependencies: ["org.springframework.boot:spring-boot-starter-web:4.1.1"],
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
          configurations: ["implementation", "runtimeOnly"],
          dependencies: ["org.springframework.boot:spring-boot-starter-web:4.1.1"],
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
  assert.equal(
    parseDependencyQuery(
      "dependencies {\n    implementation 'org.springframework.boot",
    ),
    undefined,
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
