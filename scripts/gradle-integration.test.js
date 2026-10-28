const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { getGradleCompletions } = require("../out/gradleCompletions.js");
const { discoverGradleProjectModel } = require("../out/gradleModel.js");

test(
  "discovers inherited APIs for custom Gradle task types in a real build",
  { timeout: 180_000 },
  async () => {
    const projectRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "gradle-dsl-integration-"),
    );
    try {
      await fs.writeFile(
        path.join(projectRoot, "settings.gradle"),
        [
          "include 'app'",
          "dependencyResolutionManagement {",
          "    versionCatalogs {",
          "        create('tooling') {",
          "            from(files('gradle/tooling.versions.toml'))",
          "        }",
          "    }",
          "}",
          "",
        ].join("\n"),
        "utf8",
      );
      await fs.mkdir(path.join(projectRoot, "gradle"), { recursive: true });
      await fs.mkdir(path.join(projectRoot, "app"), { recursive: true });
      await fs.writeFile(
        path.join(projectRoot, "gradle", "libs.versions.toml"),
        [
          "[versions]",
          'junit = "5.11.0"',
          "",
          "[libraries]",
          'spring-boot-starter = { module = "org.springframework.boot:spring-boot-starter", version = "3.4.0" }',
          'junit-jupiter = { module = "org.junit.jupiter:junit-jupiter", version.ref = "junit" }',
          "",
          "[bundles]",
          'testing = ["junit-jupiter"]',
          "",
          "[plugins]",
          'spring-boot = { id = "org.springframework.boot", version = "3.4.0" }',
          "",
        ].join("\n"),
        "utf8",
      );
      await fs.writeFile(
        path.join(projectRoot, "gradle", "tooling.versions.toml"),
        [
          "[libraries]",
          'kotlin-stdlib = { module = "org.jetbrains.kotlin:kotlin-stdlib", version = "2.1.0" }',
          "",
        ].join("\n"),
        "utf8",
      );
      await fs.writeFile(
        path.join(projectRoot, "app", "build.gradle"),
        "plugins { id 'java' }\n",
        "utf8",
      );
      await fs.writeFile(
        path.join(projectRoot, "build.gradle"),
        [
          "import org.gradle.api.tasks.bundling.Jar",
          "",
          "abstract class CustomArchive extends Jar {}",
          "",
          "tasks.register('customArchive', CustomArchive)",
          "",
        ].join("\n"),
        "utf8",
      );

      const result = await discoverGradleProjectModel(projectRoot, 150_000);
      const project = result.projects.find((item) => item.path === ":");
      assert.ok(project, "root project should be in the discovered model");
      const appProject = result.projects.find((item) => item.path === ":app");
      assert.ok(appProject, "included subproject should be in the discovered model");
      assert.ok(project.taskTypeHierarchy);
      assert.ok(
        project.taskTypeHierarchy.customArchive.includes("CustomArchive"),
      );
      assert.ok(project.taskTypeHierarchy.customArchive.includes("Jar"));
      assert.ok(
        project.taskTypeHierarchy.customArchive.includes("AbstractArchiveTask"),
      );
      assert.deepEqual(project.versionCatalogs.libs.libraries, [
        "junit.jupiter",
        "spring.boot.starter",
      ]);
      assert.deepEqual(project.versionCatalogs.libs.plugins, ["spring.boot"]);
      assert.deepEqual(project.versionCatalogs.libs.bundles, ["testing"]);
      assert.deepEqual(project.versionCatalogs.libs.versions, ["junit"]);
      assert.deepEqual(project.versionCatalogs.tooling.libraries, [
        "kotlin.stdlib",
      ]);
      assert.ok(appProject.versionCatalogs);
      assert.deepEqual(appProject.versionCatalogs.libs.libraries, [
        "junit.jupiter",
        "spring.boot.starter",
      ]);

      const completions = getGradleCompletions(
        "tasks.register('customArchive', CustomArchive) {\n    archiveF",
        project,
      );
      assert.ok(completions.some((item) => item.label === "archiveFile"));
      const catalogCompletions = getGradleCompletions(
        "dependencies {\n    implementation(libs.spring",
        project,
      );
      assert.ok(
        catalogCompletions.some(
          (item) => item.label === "libs.spring.boot.starter",
        ),
      );
    } finally {
      await fs.rm(projectRoot, { recursive: true, force: true });
    }
  },
);

test(
  "discovers inherited APIs for custom Kotlin DSL task types in a real build",
  { timeout: 180_000 },
  async () => {
    const projectRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "gradle-dsl-kotlin-integration-"),
    );
    try {
      await fs.writeFile(
        path.join(projectRoot, "build.gradle.kts"),
        [
          "import org.gradle.api.tasks.bundling.Jar",
          "",
          "abstract class CustomArchive : Jar()",
          "",
          'tasks.register<CustomArchive>("customArchive")',
          "",
        ].join("\n"),
        "utf8",
      );

      const result = await discoverGradleProjectModel(projectRoot, 150_000);
      const project = result.projects.find((item) => item.path === ":");
      assert.ok(project, "root project should be in the discovered model");
      assert.ok(project.taskTypeHierarchy);
      assert.ok(project.taskTypeHierarchy.customArchive.includes("Jar"));
      assert.ok(
        project.taskTypeHierarchy.customArchive.includes("AbstractArchiveTask"),
      );

      const completions = getGradleCompletions(
        'tasks.register<CustomArchive>("customArchive") {\n    archiveF',
        project,
      );
      assert.ok(completions.some((item) => item.label === "archiveFile"));
    } finally {
      await fs.rm(projectRoot, { recursive: true, force: true });
    }
  },
);
