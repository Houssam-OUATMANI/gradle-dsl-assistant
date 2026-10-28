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
      assert.ok(project.taskTypeHierarchy);
      assert.ok(
        project.taskTypeHierarchy.customArchive.includes("CustomArchive"),
      );
      assert.ok(project.taskTypeHierarchy.customArchive.includes("Jar"));
      assert.ok(
        project.taskTypeHierarchy.customArchive.includes("AbstractArchiveTask"),
      );

      const completions = getGradleCompletions(
        "tasks.register('customArchive', CustomArchive) {\n    archiveF",
        project,
      );
      assert.ok(completions.some((item) => item.label === "archiveFile"));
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
