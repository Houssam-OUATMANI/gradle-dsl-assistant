import { GradleProjectModel, GradleVersionCatalog } from "./gradleModel";
import { MavenArtifact } from "./mavenCentral";

export interface GradleCompletion {
  label: string;
  detail: string;
  insertText?: string;
  insertTextFormat?: "plain" | "snippet";
  kind: "class" | "method" | "property" | "value" | "module";
  sortText: string;
  filterText?: string;
}

export type GradleScriptType = "groovy" | "kotlin";

type Entry = readonly [string, string, GradleCompletion["kind"]?];

export function isGradleBuildScript(filePath: string): boolean {
  return /\.gradle(?:\.kts)?$/i.test(filePath);
}

export function isGradleSettingsScript(filePath: string): boolean {
  return /(?:^|[\\/])settings\.gradle(?:\.kts)?$/i.test(filePath);
}

export function detectScriptType(filePath: string): GradleScriptType {
  return /\.kts$/i.test(filePath) ? "kotlin" : "groovy";
}

const SETTINGS_TOP_LEVEL: Entry[] = [
  ["rootProject", "Configure the root project (e.g. rootProject.name).", "property"],
  ["include", "Include subprojects in this multi-project build.", "method"],
  ["includeFlat", "Include sibling directories as subprojects.", "method"],
  ["includeBuild", "Include an external composite build.", "method"],
  ["pluginManagement", "Configure plugin repositories and plugin versions.", "module"],
  ["dependencyResolutionManagement", "Configure centralized repositories and version catalogs.", "module"],
  ["plugins", "Apply settings plugins (e.g. toolchain resolver).", "module"],
  ["buildCache", "Configure the local or remote Gradle build cache.", "module"],
  ["enableFeaturePreview", "Enable an incubating Gradle feature preview.", "method"],
  ["gradle", "Access the Gradle invocation.", "property"],
];

const TOP_LEVEL: Entry[] = [
  ["plugins", "Declare plugins applied to this project.", "module"],
  ["buildscript", "Configure the build script classpath.", "module"],
  ["pluginManagement", "Configure plugin repositories and resolution.", "module"],
  ["dependencyResolutionManagement", "Configure dependency repositories and policies.", "module"],
  ["repositories", "Declare dependency repositories.", "module"],
  ["dependencies", "Declare project dependencies.", "module"],
  ["configurations", "Declare dependency configurations.", "module"],
  ["tasks", "Register and configure project tasks.", "module"],
  ["allprojects", "Configure this project and all subprojects.", "module"],
  ["subprojects", "Configure all subprojects.", "module"],
  ["sourceSets", "Configure JVM source sets.", "module"],
  ["java", "Configure the Java plugin.", "module"],
  ["kotlin", "Configure Kotlin or Kotlin Multiplatform.", "module"],
  ["android", "Configure Android application or library.", "module"],
  ["application", "Configure the Application plugin.", "module"],
  ["publishing", "Configure publications and publishing repositories.", "module"],
  ["testing", "Configure JVM test suites.", "module"],
  ["reporting", "Configure project reports.", "module"],
  ["signing", "Configure artifact signing.", "module"],
  ["distributions", "Configure application distributions.", "module"],
  ["wrapper", "Configure the Gradle Wrapper task.", "module"],
  ["idea", "Configure IDEA project generation.", "module"],
  ["eclipse", "Configure Eclipse project generation.", "module"],
  ["group", "Set the project group.", "property"],
  ["version", "Set the project version.", "property"],
  ["description", "Set the project description.", "property"],
  ["defaultTasks", "Set tasks run when Gradle is invoked without task names.", "method"],
  ["apply", "Apply a plugin by ID or class.", "method"],
  ["configure", "Configure a project, task or extension.", "method"],
  ["extensions", "Access and configure project extensions.", "property"],
  ["rootProject", "Access the root project.", "property"],
  ["project", "Access a project by path.", "method"],
  ["findProject", "Find a project by path.", "method"],
  ["evaluationDependsOn", "Set project evaluation order.", "method"],
  ["copy", "Configure and execute a file copy operation.", "method"],
  ["delete", "Delete files.", "method"],
  ["exec", "Execute an external process.", "method"],
  ["file", "Resolve a path relative to the project.", "method"],
  ["files", "Create a file collection.", "method"],
  ["fileTree", "Create a filtered file tree.", "method"],
  ["provider", "Create a lazy provider value.", "method"],
  ["layout", "Access project layout locations.", "property"],
  ["logger", "Access the project logger.", "property"],
  ["gradle", "Access the Gradle build.", "property"],
];

const PROJECT_ENTRIES: Entry[] = [
  ["name", "The name of this project.", "property"],
  ["group", "The group of this project.", "property"],
  ["version", "The version of this project.", "property"],
  ["description", "The description of this project.", "property"],
  ["projectDir", "The directory containing the build script of this project.", "property"],
  ["rootDir", "The root directory of this build.", "property"],
  ["buildDir", "The build directory of this project.", "property"],
  ["layout", "Access the project layout (buildDirectory, projectDirectory).", "property"],
  ["tasks", "The tasks of this project.", "property"],
  ["configurations", "The configurations of this project.", "property"],
  ["dependencies", "The dependencies of this project.", "property"],
  ["repositories", "The repositories of this project.", "property"],
  ["extensions", "The extensions of this project.", "property"],
  ["sourceSets", "The source sets of this project.", "property"],
  ["allprojects", "Configure this project and each of its subprojects.", "method"],
  ["subprojects", "Configure the subprojects of this project.", "method"],
  ["afterEvaluate", "Execute an action after project evaluation.", "method"],
  ["beforeEvaluate", "Execute an action before project evaluation.", "method"],
  ["evaluationDependsOn", "Declare that this project evaluation depends on another.", "method"],
  ["file", "Resolve a file path relative to the project directory.", "method"],
  ["files", "Resolve a collection of file paths relative to the project directory.", "method"],
  ["fileTree", "Create a file tree relative to the project directory.", "method"],
  ["copy", "Copy files with a CopySpec.", "method"],
  ["delete", "Delete files or directories.", "method"],
  ["exec", "Execute an external process.", "method"],
  ["findProject", "Find a project by path.", "method"],
];

const BLOCK_ENTRIES: Record<string, Entry[]> = {
  extensions: [
    ["configure", "Configure a project extension.", "method"],
    ["getByName", "Get a project extension by name.", "method"],
    ["findByName", "Find a project extension by name.", "method"],
    ["extraProperties", "Access extra project properties.", "property"],
    ["add", "Add a project extension.", "method"],
  ],
  plugins: [
    ["id", "Apply a plugin by its plugin ID.", "method"],
    ["alias", "Apply a plugin from a version catalog.", "method"],
    ["version", "Set the plugin version.", "method"],
    ["apply", "Whether to apply the plugin.", "property"],
  ],
  pluginManagement: [
    ["repositories", "Configure plugin lookup repositories.", "module"],
    ["plugins", "Declare plugin versions for the build.", "module"],
    ["resolutionStrategy", "Customize plugin request resolution.", "module"],
    ["includeBuild", "Include a build that provides plugins.", "method"],
  ],
  dependencyResolutionManagement: [
    ["repositories", "Declare dependency repositories for the build.", "module"],
    ["repositoriesMode", "Control project-level repository behavior.", "property"],
    ["versionCatalogs", "Declare dependency version catalogs.", "module"],
    ["components", "Configure component metadata rules.", "module"],
  ],
  buildscript: [
    ["repositories", "Declare buildscript repositories.", "module"],
    ["dependencies", "Declare buildscript classpath dependencies.", "module"],
    ["configurations", "Configure buildscript configurations.", "module"],
  ],
  repositories: [
    ["mavenCentral", "Use Maven Central.", "method"],
    ["google", "Use Google's Maven repository.", "method"],
    ["mavenLocal", "Use the local Maven repository.", "method"],
    ["gradlePluginPortal", "Use the Gradle Plugin Portal.", "method"],
    ["maven", "Configure a Maven repository.", "method"],
    ["ivy", "Configure an Ivy repository.", "method"],
    ["flatDir", "Configure a flat-directory repository.", "method"],
    ["exclusiveContent", "Restrict repository content to selected groups.", "method"],
    ["content", "Filter the content resolved from this repository.", "method"],
    ["credentials", "Configure repository credentials.", "method"],
    ["url", "Set the repository URL.", "property"],
    ["name", "Set the repository name.", "property"],
  ],
  dependencies: [
    ["implementation", "Add a compile and runtime dependency.", "method"],
    ["api", "Expose a dependency to consumers.", "method"],
    ["compileOnly", "Add a compile-only dependency.", "method"],
    ["compileOnlyApi", "Expose a compile-only dependency to consumers.", "method"],
    ["runtimeOnly", "Add a runtime-only dependency.", "method"],
    ["testImplementation", "Add a test compile and runtime dependency.", "method"],
    ["testCompileOnly", "Add a test compile-only dependency.", "method"],
    ["testRuntimeOnly", "Add a test runtime-only dependency.", "method"],
    ["annotationProcessor", "Add an annotation processor dependency.", "method"],
    ["testAnnotationProcessor", "Add a test annotation processor dependency.", "method"],
    ["classpath", "Add a buildscript classpath dependency.", "method"],
    ["platform", "Import a platform or BOM.", "method"],
    ["enforcedPlatform", "Import a platform with enforced versions.", "method"],
    ["testFixtures", "Depend on another project's test fixtures.", "method"],
    ["constraints", "Declare dependency version constraints.", "module"],
    ["components", "Configure component metadata rules.", "module"],
    ["project", "Depend on another project in the build.", "method"],
    ["files", "Depend on local files.", "method"],
    ["fileTree", "Depend on files matching a file tree.", "method"],
  ],
  configurations: [
    ["create", "Create a dependency configuration.", "method"],
    ["register", "Register a dependency configuration lazily.", "method"],
    ["maybeCreate", "Find or create a dependency configuration.", "method"],
    ["named", "Configure a dependency configuration by name.", "method"],
    ["all", "Configure every dependency configuration.", "method"],
    ["configureEach", "Lazily configure every dependency configuration.", "method"],
    ["matching", "Select configurations using a predicate.", "method"],
    ["resolvable", "Create a resolvable dependency scope.", "method"],
    ["consumable", "Create a consumable dependency scope.", "method"],
    ["dependencyScope", "Create a dependency declaration scope.", "method"],
    ["extendsFrom", "Inherit dependencies from other configurations.", "method"],
  ],
  tasks: [
    ["register", "Register a task lazily.", "method"],
    ["named", "Configure an existing task by name.", "method"],
    ["withType", "Select tasks by type.", "method"],
    ["configureEach", "Lazily configure matching tasks.", "method"],
    ["matching", "Select tasks using a predicate.", "method"],
    ["create", "Create a task eagerly.", "method"],
    ["getByName", "Get a task by name.", "method"],
    ["dependsOn", "Declare default task dependencies.", "method"],
    ["defaultTasks", "Set default tasks for this project.", "method"],
  ],
  java: [
    ["toolchain", "Configure the Java toolchain.", "module"],
    ["sourceCompatibility", "Set the Java source language level.", "property"],
    ["targetCompatibility", "Set the Java bytecode target level.", "property"],
    ["withSourcesJar", "Create a sources JAR.", "method"],
    ["withJavadocJar", "Create a Javadoc JAR.", "method"],
    ["modularity", "Configure Java module support.", "module"],
    ["disableAutoTargetJvm", "Disable automatic target JVM inference.", "method"],
  ],
  toolchain: [
    ["languageVersion", "Select the Java language version.", "property"],
    ["vendor", "Select the Java vendor.", "property"],
    ["implementation", "Select the Java runtime implementation.", "property"],
  ],
  application: [
    ["mainClass", "Set the application entry point.", "property"],
    ["applicationDefaultJvmArgs", "Set default JVM arguments.", "property"],
    ["applicationName", "Set the generated application name.", "property"],
    ["executableDir", "Set the generated launcher directory.", "property"],
    ["mainModule", "Set the Java module containing the entry point.", "property"],
  ],
  sourceSets: [
    ["named", "Configure a source set by name.", "method"],
    ["create", "Create a source set.", "method"],
    ["getByName", "Get a source set by name.", "method"],
    ["all", "Configure all source sets.", "method"],
    ["configureEach", "Lazily configure every source set.", "method"],
    ["main", "Configure the main source set.", "module"],
    ["test", "Configure the test source set.", "module"],
    ["java", "Configure Java source directories.", "module"],
    ["resources", "Configure resource directories.", "module"],
    ["compileClasspath", "Configure the source set compile classpath.", "property"],
    ["runtimeClasspath", "Configure the source set runtime classpath.", "property"],
  ],
  publishing: [
    ["publications", "Configure publications.", "module"],
    ["repositories", "Configure publishing repositories.", "module"],
  ],
  testing: [
    ["suites", "Configure test suites.", "module"],
    ["useJUnit", "Use JUnit for tests.", "method"],
    ["useJUnitJupiter", "Use JUnit Jupiter for tests.", "method"],
    ["useJUnitPlatform", "Use the JUnit Platform.", "method"],
    ["useTestNG", "Use TestNG for tests.", "method"],
  ],
  signing: [
    ["sign", "Sign publications or configurations.", "method"],
    ["required", "Set whether signing is required.", "property"],
    ["useGpgCmd", "Use the local GPG command for signing.", "method"],
    ["useInMemoryPgpKeys", "Configure in-memory PGP signing keys.", "method"],
  ],
  wrapper: [
    ["gradleVersion", "Set the Gradle distribution version.", "property"],
    ["distributionType", "Choose the Gradle distribution type.", "property"],
    ["distributionUrl", "Set the Gradle distribution URL.", "property"],
    ["gradleUserHome", "Set the Gradle user home directory.", "property"],
    ["networkTimeout", "Set the download network timeout.", "property"],
    ["validateDistributionUrl", "Validate the distribution URL.", "property"],
  ],
  constraints: [
    ["add", "Add a dependency constraint.", "method"],
    ["implementation", "Constrain an implementation dependency.", "method"],
    ["api", "Constrain an API dependency.", "method"],
    ["runtimeOnly", "Constrain a runtime dependency.", "method"],
  ],
  publications: [
    ["create", "Create a publication.", "method"],
    ["register", "Register a publication lazily.", "method"],
    ["named", "Configure a publication by name.", "method"],
    ["withType", "Configure publications by type.", "method"],
  ],
  android: [
    ["namespace", "Set the Android package namespace.", "property"],
    ["compileSdk", "Set the Android compile SDK version.", "property"],
    ["defaultConfig", "Configure default Android build settings.", "module"],
    ["buildTypes", "Configure build types (debug, release).", "module"],
    ["buildFeatures", "Enable or disable Android build features (compose, viewBinding).", "module"],
    ["compileOptions", "Configure Java source/target compatibility.", "module"],
    ["kotlinOptions", "Configure Android Kotlin compiler options.", "module"],
    ["packaging", "Configure APK/AAR packaging options.", "module"],
    ["testOptions", "Configure Android unit and instrumented test options.", "module"],
  ],
  defaultConfig: [
    ["applicationId", "Set the Android application ID.", "property"],
    ["minSdk", "Set the minimum supported Android API level.", "property"],
    ["targetSdk", "Set the target Android API level.", "property"],
    ["versionCode", "Set the internal version code.", "property"],
    ["versionName", "Set the user-visible version name.", "property"],
    ["testInstrumentationRunner", "Set the Android instrumentation test runner.", "property"],
  ],
  buildTypes: [
    ["release", "Configure the release build type.", "module"],
    ["debug", "Configure the debug build type.", "module"],
    ["named", "Configure a build type by name.", "method"],
    ["create", "Create a custom build type.", "method"],
  ],
  release: [
    ["isMinifyEnabled", "Enable R8/ProGuard code shrinking.", "property"],
    ["isShrinkResources", "Enable unused resource shrinking.", "property"],
    ["proguardFiles", "Specify ProGuard/R8 rules files.", "method"],
    ["getDefaultProguardFile", "Get a default Android SDK ProGuard file.", "method"],
    ["signingConfig", "Set the signing configuration.", "property"],
  ],
  debug: [
    ["applicationIdSuffix", "Append a suffix to the debug applicationId.", "property"],
    ["versionNameSuffix", "Append a suffix to the debug versionName.", "property"],
    ["isDebuggable", "Whether the APK is debuggable.", "property"],
  ],
  buildFeatures: [
    ["compose", "Enable Jetpack Compose support.", "property"],
    ["viewBinding", "Enable Android View Binding.", "property"],
    ["dataBinding", "Enable Android Data Binding.", "property"],
    ["buildConfig", "Enable BuildConfig class generation.", "property"],
  ],
  kotlin: [
    ["jvm", "Configure a Kotlin JVM target.", "method"],
    ["jvmToolchain", "Configure the Kotlin JVM toolchain version.", "method"],
    ["androidTarget", "Configure a Kotlin Android target.", "method"],
    ["iosX64", "Configure an iOS x64 target.", "method"],
    ["iosArm64", "Configure an iOS arm64 target.", "method"],
    ["iosSimulatorArm64", "Configure an iOS Simulator arm64 target.", "method"],
    ["js", "Configure a Kotlin/JS target.", "method"],
    ["wasmJs", "Configure a Kotlin/Wasm JS target.", "method"],
    ["sourceSets", "Configure Kotlin Multiplatform source sets.", "module"],
    ["compilerOptions", "Configure Kotlin compiler options.", "module"],
  ],
  buildCache: [
    ["local", "Configure the local build cache directory.", "module"],
    ["remote", "Configure a remote HTTP build cache.", "module"],
  ],
  versionCatalogs: [
    ["create", "Create a named version catalog.", "method"],
    ["named", "Configure an existing version catalog.", "method"],
  ],
  maven: [
    ["url", "Set the Maven repository URL.", "property"],
    ["name", "Set the repository name.", "property"],
    ["credentials", "Configure repository credentials.", "module"],
    ["allowInsecureProtocol", "Allow HTTP repository URLs.", "property"],
  ],
  suites: [
    ["register", "Register a test suite.", "method"],
    ["named", "Configure a test suite by name.", "method"],
    ["withType", "Configure test suites by type.", "method"],
    ["test", "Configure the default test suite.", "module"],
  ],
};

const TASK_ENTRIES: Entry[] = [
  ["dependsOn", "Add task dependencies.", "method"],
  ["mustRunAfter", "Run this task after another task.", "method"],
  ["shouldRunAfter", "Prefer running this task after another task.", "method"],
  ["finalizedBy", "Run another task after this task.", "method"],
  ["onlyIf", "Skip the task when a predicate is false.", "method"],
  ["doFirst", "Add an action before task actions.", "method"],
  ["doLast", "Add an action after task actions.", "method"],
  ["enabled", "Enable or disable this task.", "property"],
  ["group", "Set the task group.", "property"],
  ["description", "Set the task description.", "property"],
  ["timeout", "Set the task timeout.", "property"],
  ["inputs", "Configure task inputs.", "property"],
  ["outputs", "Configure task outputs.", "property"],
  ["actions", "Access the task actions.", "property"],
  ["state", "Access the task execution state.", "property"],
  ["logger", "Access the task logger.", "property"],
];

const TASK_TYPE_ENTRIES: Record<string, Entry[]> = {
  AbstractArchiveTask: [
    ["archiveBaseName", "Set the archive base name.", "property"],
    ["archiveVersion", "Set the archive version.", "property"],
    ["archiveClassifier", "Set the archive classifier.", "property"],
    ["archiveExtension", "Set the archive extension.", "property"],
    ["archiveFileName", "Set the archive file name.", "property"],
    ["destinationDirectory", "Set the archive output directory.", "property"],
    ["archiveFile", "Access the archive output file.", "property"],
    ["preserveFileTimestamps", "Preserve timestamps in the archive.", "property"],
    ["reproducibleFileOrder", "Use a reproducible archive entry order.", "property"],
  ],
  Copy: [
    ["from", "Add source files to copy.", "method"],
    ["into", "Set the destination directory.", "method"],
    ["include", "Include matching files.", "method"],
    ["exclude", "Exclude matching files.", "method"],
    ["rename", "Rename copied files.", "method"],
    ["eachFile", "Configure each copied file.", "method"],
    ["filter", "Transform copied file contents.", "method"],
    ["duplicatesStrategy", "Choose how duplicate files are handled.", "property"],
    ["includeEmptyDirs", "Include empty directories.", "property"],
  ],
  Sync: [
    ["from", "Add source files to synchronize.", "method"],
    ["into", "Set the destination directory.", "method"],
    ["include", "Include matching files.", "method"],
    ["exclude", "Exclude matching files.", "method"],
    ["preserve", "Configure files preserved in the destination.", "method"],
    ["duplicatesStrategy", "Choose how duplicate files are handled.", "property"],
  ],
  Jar: [
    ["archiveBaseName", "Set the archive base name.", "property"],
    ["archiveVersion", "Set the archive version.", "property"],
    ["archiveClassifier", "Set the archive classifier.", "property"],
    ["archiveExtension", "Set the archive extension.", "property"],
    ["archiveFileName", "Set the archive file name.", "property"],
    ["destinationDirectory", "Set the archive output directory.", "property"],
    ["manifest", "Configure the JAR manifest.", "module"],
    ["from", "Add files to the archive.", "method"],
    ["into", "Set the destination path within the archive.", "method"],
    ["duplicatesStrategy", "Choose how duplicate files are handled.", "property"],
  ],
  Test: [
    ["useJUnitPlatform", "Run tests on the JUnit Platform.", "method"],
    ["useJUnit", "Run tests with JUnit.", "method"],
    ["useTestNG", "Run tests with TestNG.", "method"],
    ["testLogging", "Configure test logging.", "module"],
    ["filter", "Filter tests by class or method.", "module"],
    ["reports", "Configure test reports.", "module"],
    ["maxParallelForks", "Set the maximum parallel test processes.", "property"],
    ["maxHeapSize", "Set the maximum heap for a test process.", "property"],
    ["jvmArgs", "Set JVM arguments for test processes.", "method"],
    ["systemProperty", "Set a system property for test processes.", "method"],
    ["failFast", "Stop after the first failing test.", "property"],
    ["ignoreFailures", "Continue the build when tests fail.", "property"],
  ],
  JavaCompile: [
    ["source", "Set Java source files.", "property"],
    ["sourceCompatibility", "Set the Java source language level.", "property"],
    ["targetCompatibility", "Set the Java bytecode target level.", "property"],
    ["destinationDirectory", "Set the class output directory.", "property"],
    ["javaCompiler", "Select the Java compiler toolchain.", "property"],
    ["options", "Configure compiler options.", "module"],
    ["options.release", "Set the Java platform release.", "property"],
    ["options.compilerArgs", "Set additional compiler arguments.", "property"],
    ["options.encoding", "Set the source encoding.", "property"],
  ],
  Exec: [
    ["commandLine", "Set the executable and arguments.", "method"],
    ["executable", "Set the executable path.", "property"],
    ["args", "Add process arguments.", "method"],
    ["environment", "Set process environment variables.", "method"],
    ["workingDir", "Set the process working directory.", "property"],
    ["standardInput", "Set the process standard input.", "property"],
    ["standardOutput", "Set the process standard output.", "property"],
    ["ignoreExitValue", "Do not fail when the process exits unsuccessfully.", "property"],
  ],
  Delete: [
    ["delete", "Add files to delete.", "method"],
    ["followSymlinks", "Follow symbolic links when deleting.", "property"],
  ],
  JacocoReport: [
    ["reports", "Configure JaCoCo code coverage reports.", "module"],
    ["executionData", "Set execution data files to read.", "method"],
    ["classDirectories", "Set classes analyzed for coverage.", "property"],
    ["sourceDirectories", "Set source directories analyzed.", "property"],
  ],
  Checkstyle: [
    ["configFile", "Set the Checkstyle configuration file.", "property"],
    ["configProperties", "Set configuration properties for Checkstyle.", "property"],
    ["ignoreFailures", "Continue build when Checkstyle fails.", "property"],
    ["maxWarnings", "Maximum allowed warnings before failing.", "property"],
  ],
  PublishToMavenRepository: [
    ["publication", "Set the publication to publish.", "property"],
    ["repository", "Set the target repository.", "property"],
  ],
  War: [
    ["webAppDirectory", "Set the web application directory.", "property"],
    ["classpath", "Set additional classpath files.", "property"],
    ["archiveFileName", "Set the WAR file name.", "property"],
  ],
};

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
  "com.google.guava",
  "com.fasterxml.jackson.core",
  "org.jetbrains.kotlinx",
  "io.projectreactor",
];

const PLUGIN_IDS = [
  "java",
  "java-library",
  "application",
  "org.springframework.boot",
  "io.spring.dependency-management",
  "org.jetbrains.kotlin.jvm",
  "org.jetbrains.kotlin.android",
  "org.jetbrains.kotlin.multiplatform",
  "org.jetbrains.kotlin.kapt",
  "org.jetbrains.kotlin.plugin.spring",
  "org.jetbrains.kotlin.plugin.serialization",
  "com.android.application",
  "com.android.library",
  "com.gradleup.shadow",
  "maven-publish",
  "jacoco",
  "checkstyle",
  "pmd",
  "spotbugs",
  "com.diffplug.spotless",
  "war",
];

export function getGradleCompletions(
  textBeforeCursor: string,
  project?: GradleProjectModel,
  mavenArtifacts: MavenArtifact[] = [],
  scriptType: GradleScriptType = "groovy",
  scriptRole: "build" | "settings" = "build",
): GradleCompletion[] {
  const isKotlin = scriptType === "kotlin";
  const currentLine = textBeforeCursor.slice(
    textBeforeCursor.lastIndexOf("\n") + 1,
  );

  // Check chained dot receivers first: e.g. "java.toolchain.", "layout.buildDirectory.", "tasks.named('test')."
  const chainedMatch = currentLine.match(
    /\b([A-Za-z_][\w$]*)(?:\s*<[^<>]*>)?(?:\s*\([^)]*\))?\s*\.\s*([A-Za-z_][\w$]*)(?:\s*<[^<>]*>)?(?:\s*\([^)]*\))?\.\s*([\w$]*)$/,
  );
  const receiverMatch = currentLine.match(/(?:^|[^\w$])([A-Za-z_][\w$]*)\.\s*([\w$]*)$/);
  const receiver = receiverMatch?.[1];
  const isDotAccess = Boolean(chainedMatch) || Boolean(receiver);

  const blocks = getOpenBlocks(textBeforeCursor);
  const activeBlock = [...blocks].reverse().find(Boolean);
  const results: GradleCompletion[] = [];

  // Suggest TOP_LEVEL only when NOT inside a block and NOT on a receiver dot
  if (!activeBlock && !isDotAccess) {
    results.push(
      ...toCompletions(scriptRole === "settings" ? SETTINGS_TOP_LEVEL : TOP_LEVEL),
    );
  }

  if (activeBlock && activeBlock !== "dependencies" && !isDotAccess && BLOCK_ENTRIES[activeBlock]) {
    results.push(...toCompletions(BLOCK_ENTRIES[activeBlock]));
  }

  // Handle chained dot receivers
  if (chainedMatch) {
    const parentReceiver = chainedMatch[1];
    const childMember = chainedMatch[2];
    if (parentReceiver === "java" && childMember === "toolchain") {
      results.push(...toCompletions(BLOCK_ENTRIES.toolchain));
    } else if (
      parentReceiver === "layout" &&
      (childMember === "buildDirectory" ||
        childMember === "projectDirectory" ||
        childMember === "settingsDirectory")
    ) {
      results.push(
        completion("dir", "Resolve a child directory.", "method"),
        completion("file", "Resolve a child file.", "method"),
        completion("asFile", "Convert to java.io.File.", "property"),
        completion("get", "Get the current Directory value.", "method"),
      );
    } else if (
      parentReceiver === "tasks" &&
      (childMember === "named" ||
        childMember === "register" ||
        childMember === "withType" ||
        childMember === "matching")
    ) {
      results.push(
        completion("configure", "Configure the selected task(s).", "method", "configure {\n\t$0\n}", "snippet"),
        completion("configureEach", "Lazily configure each matching task.", "method", "configureEach {\n\t$0\n}", "snippet"),
        completion("get", "Resolve the task instance eagerly.", "method"),
      );
    } else if (parentReceiver === "publishing" && childMember === "publications") {
      results.push(...toCompletions(BLOCK_ENTRIES.publications));
    } else if (parentReceiver === "publishing" && childMember === "repositories") {
      results.push(...toCompletions(BLOCK_ENTRIES.repositories));
    } else if (parentReceiver === "configurations") {
      results.push(
        completion("extendsFrom", "Inherit dependencies from another configuration.", "method"),
        completion("exclude", "Exclude a transitive dependency.", "method"),
        completion("resolutionStrategy", "Configure resolution strategy.", "module"),
        completion("isCanBeResolved", "Whether this configuration can be resolved.", "property"),
        completion("isCanBeConsumed", "Whether this configuration can be consumed.", "property"),
      );
    } else if (parentReceiver === "android" && BLOCK_ENTRIES[childMember]) {
      results.push(...toCompletions(BLOCK_ENTRIES[childMember]));
    }
  } else if (receiver) {
    if (receiver === "tasks") {
      // 1. TaskContainer methods (named, register, withType, configureEach, etc.)
      for (const [name, detail, kind] of BLOCK_ENTRIES.tasks) {
        if (name === "register") {
          results.push(
            completion(
              "register",
              detail,
              "method",
              isKotlin ? 'register("${1:name}") {\n\t$0\n}' : "register('${1:name}') {\n\t$0\n}",
              "snippet",
              undefined,
              "0-register",
            ),
          );
        } else if (name === "named") {
          results.push(
            completion(
              "named",
              detail,
              "method",
              isKotlin ? 'named("${1:name}") {\n\t$0\n}' : "named('${1:name}') {\n\t$0\n}",
              "snippet",
              undefined,
              "0-named",
            ),
          );
        } else if (name === "withType") {
          results.push(
            completion(
              "withType",
              detail,
              "method",
              isKotlin ? "withType<${1:Type}>().configureEach {\n\t$0\n}" : "withType(${1:Type}).configureEach {\n\t$0\n}",
              "snippet",
              undefined,
              "0-withType",
            ),
          );
        } else if (name === "configureEach") {
          results.push(
            completion("configureEach", detail, "method", "configureEach {\n\t$0\n}", "snippet", undefined, "0-configureEach"),
          );
        } else {
          results.push(completion(name, detail, kind ?? "method", name, "plain", undefined, `0-${name}`));
        }
      }

      // 2. Project tasks directly accessible on tasks.<taskName>
      const standardLifecycleTasks = [
        "test", "build", "clean", "assemble", "check", "bootJar", "bootRun",
        "jar", "classes", "testClasses", "compileJava", "processResources",
        "compileTestJava", "processTestResources"
      ];
      const projectTasks = [...new Set([...standardLifecycleTasks, ...(project?.tasks ?? [])])];
      for (const task of projectTasks) {
        results.push(
          completion(
            task,
            `Task in this project (${task})`,
            "property",
            `${task} {\n\t$0\n}`,
            "snippet",
            undefined,
            `1-${task}`,
          ),
        );
      }
    } else if (receiver === "rootProject" || receiver === "project") {
      results.push(...toCompletions(PROJECT_ENTRIES));
    } else if (receiver === "java") {
      results.push(...toCompletions(BLOCK_ENTRIES.java));
    } else if (receiver === "kotlin") {
      results.push(...toCompletions(BLOCK_ENTRIES.kotlin));
    } else if (receiver === "android") {
      results.push(...toCompletions(BLOCK_ENTRIES.android));
    } else if (receiver === "sourceSets") {
      results.push(...toCompletions(BLOCK_ENTRIES.sourceSets));
    } else if (receiver === "configurations") {
      results.push(...toCompletions(BLOCK_ENTRIES.configurations));
      for (const config of project?.configurations ?? []) {
        results.push(completion(config, "Configuration in this project", "property"));
      }
    } else if (receiver === "repositories") {
      results.push(...toCompletions(BLOCK_ENTRIES.repositories));
    } else if (receiver === "dependencies") {
      results.push(...toCompletions(BLOCK_ENTRIES.dependencies));
    } else if (receiver === "publishing") {
      results.push(...toCompletions(BLOCK_ENTRIES.publishing));
    } else if (receiver === "extensions") {
      results.push(...toCompletions(BLOCK_ENTRIES.extensions));
      for (const ext of project?.extensions ?? []) {
        results.push(completion(ext, "Extension in this project", "property"));
      }
    } else if (receiver === "plugins") {
      results.push(...toCompletions(BLOCK_ENTRIES.plugins));
    } else if (receiver === "layout") {
      results.push(
        completion("buildDirectory", "Access the build output directory.", "property"),
        completion("projectDirectory", "Access the project root directory.", "property"),
        completion("settingsDirectory", "Access the settings root directory.", "property"),
      );
    }
  }

  // Plugins block completions
  if (activeBlock === "plugins") {
    if (isKotlin) {
      results.push(
        completion('kotlin("jvm")', "Kotlin JVM plugin", "method"),
        completion('kotlin("android")', "Kotlin Android plugin", "method"),
        completion('kotlin("multiplatform")', "Kotlin Multiplatform plugin", "method"),
        completion('kotlin("kapt")', "Kotlin Annotation Processing", "method"),
        completion('kotlin("plugin.spring")', "Kotlin Spring plugin", "method"),
        completion('kotlin("plugin.serialization")', "Kotlin Serialization plugin", "method"),
        completion("java", "Core Java plugin", "module"),
        completion("application", "Core Application plugin", "module"),
        completion("jacoco", "JaCoCo plugin", "module"),
      );
    }
    if (/^\s*id\s*\(?\s*['"][^'"]*$/.test(currentLine)) {
      results.push(
        ...PLUGIN_IDS.map((id) =>
          completion(id, "Gradle plugin ID", "class"),
        ),
      );
    }
  }

  // Dependencies block completions
  if (activeBlock === "dependencies") {
    const isEditingCoordinate =
      /^\s*[A-Za-z][\w-]*\s*\(?\s*['"][^'"]*$/.test(currentLine);

    if (!isEditingCoordinate) {
      // Suggest dependency helper methods (platform, enforcedPlatform, project, files, etc.)
      const helperMethods = BLOCK_ENTRIES.dependencies.filter(
        ([name]) => !COMMON_CONFIGURATIONS.includes(name),
      );
      results.push(...toCompletions(helperMethods));

      // Suggest configuration names (implementation, api, testImplementation, etc.)
      const configs = [...new Set([...COMMON_CONFIGURATIONS, ...(project?.configurations ?? [])])];
      for (const name of configs) {
        if (isKotlin) {
          results.push(
            completion(
              name,
              "Gradle dependency configuration",
              "method",
              `${name}("$0")`,
              "snippet",
            ),
          );
        } else {
          results.push(
            completion(
              name,
              "Gradle dependency configuration",
              "method",
              `${name} '$0'`,
              "snippet",
            ),
          );
        }
      }
    } else {
      // Inside coordinate quotes! E.g. implementation '...' or implementation("...")
      const coordinatePrefix = currentLine.match(/['"]([^'"]*)$/)?.[1] ?? "";
      const colons = coordinatePrefix.split(":");

      if (colons.length >= 3) {
        // 1. Version completion: group:artifact:
        const group = colons[0];
        const artifact = colons[1];
        const versionPrefix = colons.slice(2).join(":");
        for (const item of mavenArtifacts) {
          if (!versionPrefix || item.latestVersion.startsWith(versionPrefix)) {
            results.push(
              completion(
                `${group}:${artifact}:${item.latestVersion}`,
                `Maven Central version • ${item.latestVersion} • ${item.packaging}`,
                "value",
              ),
            );
          }
        }
      } else if (colons.length === 2) {
        // 2. Group:Artifact search (e.g. org.springframework.boot:spring)
        const groupPrefix = colons[0];
        const artifactPrefix = colons[1];
        for (const artifact of mavenArtifacts) {
          if (!artifactPrefix || artifact.artifact.startsWith(artifactPrefix)) {
            results.push(
              completion(
                `${artifact.group}:${artifact.artifact}`,
                `Maven Central • latest: ${artifact.latestVersion} • ${artifact.packaging}`,
                "value",
                `${artifact.group}:${artifact.artifact}:${artifact.latestVersion}`,
                "plain",
                `${artifact.artifact} ${artifact.group}:${artifact.artifact}`,
              ),
            );
          }
        }
        for (const dep of project?.dependencies ?? []) {
          if (dep.startsWith(coordinatePrefix)) {
            results.push(
              completion(dep, "Dependency declared in this project", "value"),
            );
          }
        }
      } else {
        // 3. Right after opening quote (implementation '') or typing keyword / group without colon
        // Suggest common groups
        const matchingGroups = new Set([
          ...COMMON_MAVEN_GROUPS.filter((group) => group.startsWith(coordinatePrefix)),
          ...mavenArtifacts
            .map((artifact) => artifact.group)
            .filter((group) => group.startsWith(coordinatePrefix)),
        ]);
        results.push(
          ...[...matchingGroups].map((group) =>
            completion(`${group}:`, "Maven Central group", "module"),
          ),
        );

        // Suggest Maven artifacts (from popular dependencies or remote search results)
        results.push(
          ...mavenArtifacts.map((artifact) =>
            completion(
              `${artifact.group}:${artifact.artifact}`,
              `Maven Central • latest: ${artifact.latestVersion} • ${artifact.packaging}`,
              "value",
              `${artifact.group}:${artifact.artifact}:${artifact.latestVersion}`,
              "plain",
              `${artifact.artifact} ${artifact.group} ${artifact.group}:${artifact.artifact}`,
            ),
          ),
        );

        // Suggest project declared dependencies
        results.push(
          ...(project?.dependencies ?? [])
            .filter((dep) => !coordinatePrefix || dep.includes(coordinatePrefix))
            .map((dependency) =>
              completion(dependency, "Dependency declared in this project", "value"),
            ),
        );
      }
    }
  }

  if (/tasks\.(?:named|register|getByName)(?:<[^>]+>)?\s*\(\s*['"][^'"]*$/.test(currentLine)) {
    results.push(
      ...(project?.tasks ?? []).map((task) =>
        completion(task, "Task in this Gradle project", "value"),
      ),
    );
  }

  if (
    /\b(?:dependsOn|mustRunAfter|shouldRunAfter|finalizedBy)\s*(?:\(\s*)?['"][^'"]*$/.test(
      currentLine,
    )
  ) {
    results.push(
      ...(project?.tasks ?? []).map((task) =>
        completion(task, "Task in this Gradle project", "value"),
      ),
    );
  }

  // Inside task configuration closure
  if (isInsideTaskConfiguration(textBeforeCursor)) {
    results.push(...toCompletions(TASK_ENTRIES));
    const taskType =
      getRegisteredTaskType(textBeforeCursor) ??
      getConfiguredTaskType(textBeforeCursor, project);
    const taskName = getConfiguredTaskName(textBeforeCursor);
    const taskTypes = taskName
      ? project?.taskTypeHierarchy?.[taskName] ?? (taskType ? [taskType] : [])
      : taskType
        ? [taskType]
        : [];
    for (const type of taskTypes) {
      if (TASK_TYPE_ENTRIES[type]) {
        results.push(...toCompletions(TASK_TYPE_ENTRIES[type]));
      }
    }
  }

  if (
    /^extensions\.(?:getByName|findByName|configure)(?:<[^>]+>)?\s*\(\s*['"][^'"]*$/.test(
      currentLine,
    )
  ) {
    results.push(
      ...(project?.extensions ?? []).map((name) =>
        completion(name, "Extension applied to this project", "value"),
      ),
    );
  }

  // Version catalog completions (libs.xxx or alias(libs.xxx))
  const catalogPrefix = currentLine.match(
    /(?:\balias\s*\(\s*)?([\w.-]+)$/,
  )?.[1];
  if (catalogPrefix && project?.versionCatalogs) {
    results.push(
      ...getVersionCatalogCompletions(catalogPrefix, project.versionCatalogs),
    );
  }

  if (activeBlock === "sourceSets" && project) {
    results.push(
      ...project.configurations
        .filter((configuration) => /^(?:main|test|[A-Za-z]\w*)/.test(configuration))
        .map((name) => completion(name, "Source-set configuration in this project", "property")),
    );
  }

  const unique = new Map<string, GradleCompletion>();
  for (const result of results) {
    unique.set(`${result.label}\0${result.detail}`, result);
  }
  return [...unique.values()];
}

function getVersionCatalogCompletions(
  prefix: string,
  catalogs: Record<string, GradleVersionCatalog>,
): GradleCompletion[] {
  const results: GradleCompletion[] = [];
  for (const [catalogName, catalog] of Object.entries(catalogs)) {
    const catalogPrefix = `${catalogName}.`;
    if (!prefix.startsWith(catalogPrefix)) {
      continue;
    }

    const remainingPrefix = prefix.slice(catalogPrefix.length);
    const accessorGroup = remainingPrefix.split(".")[0];
    const aliasType =
      accessorGroup === "plugins"
        ? "plugins"
        : accessorGroup === "versions"
          ? "versions"
          : accessorGroup === "bundles"
            ? "bundles"
            : "libraries";
    const aliasPrefix =
      aliasType === "libraries"
        ? remainingPrefix
        : remainingPrefix.slice(accessorGroup.length + 1);
    const accessorPrefix =
      aliasType === "libraries"
        ? catalogPrefix
        : `${catalogPrefix}${accessorGroup}.`;

    results.push(
      ...catalog[aliasType]
        .map((alias) => ({
          alias,
          accessor: alias.replace(/[-_.]/g, "."),
        }))
        .filter(({ accessor }) => accessor.startsWith(aliasPrefix))
        .map(({ alias, accessor }) =>
          completion(
            `${accessorPrefix}${accessor}`,
            `Version catalog ${catalogName} ${aliasType} alias: ${alias}`,
            "module",
          ),
        ),
    );
  }
  return results;
}

export function getGradleCompletionReplacementStart(
  currentLine: string,
  coordinatePrefix?: string,
): number {
  if (coordinatePrefix !== undefined) {
    const coordinateStart = currentLine.lastIndexOf(coordinatePrefix);
    if (coordinateStart >= 0) {
      return coordinateStart;
    }
  }

  // Any receiver like `tasks.`, `rootProject.`, `java.toolchain.`, `tasks.named("test").`
  const receiverMatch = currentLine.match(/(?:^|[^\w$])([A-Za-z_][\w$]*|\))\.\s*([\w$]*)$/);
  if (receiverMatch) {
    const memberPrefix = receiverMatch[2];
    return currentLine.length - memberPrefix.length;
  }

  const wordPattern = /[\w.-]+$/;
  const wordPrefix = currentLine.match(wordPattern)?.[0] ?? "";
  return Math.max(0, currentLine.length - wordPrefix.length);
}

function completion(
  label: string,
  detail: string,
  kind: GradleCompletion["kind"],
  insertText?: string,
  insertTextFormat?: "plain" | "snippet",
  filterText?: string,
  sortText?: string,
): GradleCompletion {
  return {
    label,
    detail,
    insertText: insertText ?? label,
    insertTextFormat: insertTextFormat ?? "plain",
    kind,
    sortText: sortText ?? `${kind === "module" ? "0" : "1"}-${label}`,
    ...(filterText ? { filterText } : {}),
  };
}

function toCompletions(entries: Entry[]): GradleCompletion[] {
  return entries.map(([label, detail, kind = "method"]) =>
    completion(label, detail, kind),
  );
}

function getOpenBlocks(text: string): string[] {
  const masked = maskStringsAndComments(text);
  const stack: string[] = [];
  for (let index = 0; index < masked.length; index += 1) {
    if (masked[index] === "{") {
      const prefix = masked.slice(0, index);
      const match = prefix.match(
        /((?:[\w$]+\.)?[\w$]+)(?:\s*<[^<>]*>)?\s*(?:\([^{}]*\))?\s*$/,
      );
      stack.push(match?.[1].split(".").at(-1) ?? "");
    } else if (masked[index] === "}") {
      stack.pop();
    }
  }
  return stack;
}

function maskStringsAndComments(text: string): string {
  const characters = text.split("");
  let quote = "";
  let lineComment = false;
  let blockComment = false;
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    const next = characters[index + 1];
    if (lineComment) {
      if (character === "\n") {
        lineComment = false;
      } else {
        characters[index] = " ";
      }
      continue;
    }
    if (blockComment) {
      if (character === "*" && next === "/") {
        characters[index] = " ";
        characters[index + 1] = " ";
        index += 1;
        blockComment = false;
      } else if (character !== "\n") {
        characters[index] = " ";
      }
      continue;
    }
    if (quote) {
      if (character === "\\") {
        characters[index] = " ";
        if (next !== undefined && next !== "\n") {
          characters[index + 1] = " ";
          index += 1;
        }
      } else if (character === quote) {
        characters[index] = " ";
        quote = "";
      } else if (character !== "\n") {
        characters[index] = " ";
      }
      continue;
    }
    if (character === "/" && next === "/") {
      characters[index] = " ";
      characters[index + 1] = " ";
      index += 1;
      lineComment = true;
    } else if (character === "/" && next === "*") {
      characters[index] = " ";
      characters[index + 1] = " ";
      index += 1;
      blockComment = true;
    } else if (character === "'" || character === '"' || character === "`") {
      characters[index] = " ";
      quote = character;
    }
  }
  return characters.join("");
}

function isInsideTaskConfiguration(text: string): boolean {
  const masked = maskStringsAndComments(text);
  return /\btasks\.(?:named|register|create)\s*(?:<[^>]+>)?\s*\([^)]*\)\s*\{[^}]*$/.test(
    masked,
  );
}

function getRegisteredTaskType(text: string): string | undefined {
  const masked = maskStringsAndComments(text);
  const match = masked.match(
    /\btasks\.(?:named|register|create)\s*<([\w.$]+)>[^{}]*\{[^}]*$/,
  );
  if (match) {
    return match[1].split(".").at(-1);
  }
  const groovyMatch = masked.match(
    /\btasks\.(?:register|create)\s*\([^,]+,\s*([\w.$]+)(?:\.class)?\s*\)[^{}]*\{[^}]*$/,
  );
  return groovyMatch?.[1].split(".").at(-1);
}

function getConfiguredTaskType(
  text: string,
  project?: GradleProjectModel,
): string | undefined {
  const taskName = getConfiguredTaskName(text);
  return taskName ? project?.taskTypes[taskName] : undefined;
}

function getConfiguredTaskName(text: string): string {
  const expression =
    /\btasks\.(?:named|register|create|getByName)\s*(?:<[^>]+>)?\s*\(\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  let taskName: string | undefined;
  while ((match = expression.exec(text)) !== null) {
    taskName = match[1];
  }
  return taskName ?? "";
}
