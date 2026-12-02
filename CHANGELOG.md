# Changelog

All notable changes to the **Gradle DSL Assistant** extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.0.0] - 2026-12-02

### Added
- **Context-Aware Spring Boot Starter Assistant (`start.spring.io`)**:
  - Added **Gradle DSL Assistant: Add Spring Boot Starter...** command and a non-invasive JetBrains-style **$(sparkle) Add Starter** CodeLens right on the `dependencies {` block in Spring Boot projects (alongside **+ Add Dependency**).
  - Automatically detects your project's Spring Boot version, active stack (`Spring Web`, `WebFlux`, `Data JPA`, `Spring AI`), and declared BOMs to rank compatible starters first (e.g., prioritizing `Model Context Protocol Server` over client/CLI starters when `Spring Web` is installed, and flagging `WebFlux` conflicts).
  - Automatically inserts required BOMs (`implementation platform(...)`) and maps scopes (`implementation`, `runtimeOnly`, `testImplementation`, `annotationProcessor`) in Groovy or Kotlin DSL.
- **Full Version Catalog (`*.versions.toml`) Editor Intelligence**:
  - **Dependency Update CodeLens in TOML**: Detects outdated versions on both inline `version = "..."` entries in `[libraries]` and shared `[versions]` entries referenced via `version.ref`.
  - **Live Maven Central Completion in TOML**: Type `module = "..."` inside `[libraries]` to search Maven Central artifacts directly.
  - **`version.ref` IntelliSense**: Autocompletes keys from `[versions]`, shows resolved versions on hover, supports `F12` Go-to-Definition to jump directly to `[versions]`, and flags unresolved `version.ref` keys with closest-match suggestions.
- **Batch Dependency Updates**:
  - Added a top-of-file CodeLens (`▲ Update all N outdated dependencies`) whenever 2 or more outdated dependencies are detected in a build script or version catalog.
- **`[versions]` Ref Extraction Refactoring**:
  - Added Code Action **"Extract to Version Catalog with `[versions]` ref"** alongside inline extraction, generating clean `[versions]` + `version.ref` entries in `gradle/libs.versions.toml`.
- **Universal Activation & Third-Party Independence**:
  - Added `workspaceContains:**/*.gradle`, `workspaceContains:**/*.gradle.kts`, `workspaceContains:**/*.versions.toml`, and file-pattern document selectors so completions, hover, CodeLens, and diagnostics work even without third-party Kotlin or TOML extensions installed.
- **GitHub Actions CI & Deterministic Unit Tests**:
  - Added `.github/workflows/ci.yml` and mocked Maven HTTP responses in unit tests for fast, offline-safe CI runs.

---

## [0.5.0] - 2026-11-27

### Added
- **High-Relevance Maven Central Search Engine**:
  - Intelligent popularity and adoption re-ranking: scores search candidates based on publication volume (`versionCount`), preferred packaging (`jar`/`bundle` over `pom`), and canonical ecosystem group IDs (`org.springframework`, `io.jsonwebtoken`, `org.postgresql`, `com.google`, `org.apache`, `com.fasterxml.jackson`, etc.).
  - Built-in developer alias resolver for common search shortcuts: `postgres` / `postgresql` ➔ `org.postgresql:postgresql`, `mysql` ➔ `com.mysql:mysql-connector-j`, `sqlite` ➔ `org.xerial:sqlite-jdbc`, `jwt` / `jjwt` ➔ `io.jsonwebtoken:jjwt-api`, `spring-web` ➔ `org.springframework.boot:spring-boot-starter-web`, `lombok`, `junit5`, etc.
  - Robust multi-term search support (e.g., `spring web`, `testcontainers postgres`) with sanitized Solr queries and zero HTTP 400 Bad Request errors.
  - Dépriorisation of obscure `org.webjars` and mirror packages unless specifically queried.
- **Dependency Update CodeLens & 1-Click Upgrade**:
  - Live inspection of declared dependencies in `build.gradle` and `build.gradle.kts`.
  - Semantic version comparison against latest published Maven Central releases.
  - Unobtrusive inline CodeLens displayed above outdated dependencies: `▲ <latestVersion> available (Update)`.
  - Interactive one-click update applying workspace edits directly to the active document.
- **Real-Time Gradle DSL Diagnostics & Linter**:
  - **Kotlin DSL (`.gradle.kts`) Syntax Guards**: Flags invalid single-quoted strings `'...'` (reserved for `Char` literals) and unparenthesized function calls (e.g. `implementation "..."`) with instant Quick Fixes.
  - **Deprecated Configuration Detection**: Detects obsolete Gradle configurations (`compile`, `testCompile`, `runtime` removed in Gradle 7+) with automatic migration to `implementation`, `testImplementation`, and `runtimeOnly`.
  - **Version Catalog Validation**: Validates `libs.<accessor>` references against active `gradle/*.versions.toml` files, flagging unresolved accessors with fuzzy correction suggestions (e.g., `Did you mean 'libs.spring.boot.starter.web'?`).
- **Automated Refactorings & Code Actions**:
  - **Extract to Version Catalog** (`RefactorExtract`): Lightbulb / Code Action on any dependency coordinate to automatically add it to `gradle/libs.versions.toml` under `[libraries]` and replace the string in the build script with `libs.<accessor>`.
  - **Syntax Conversion** (`RefactorRewrite`): One-click conversion between Groovy DSL and Kotlin DSL dependency declaration syntaxes.
- **Dedicated Project Receivers**:
  - Added dedicated member and property completions for `rootProject.` and `project.` (`name`, `group`, `version`, `projectDir`, `buildDir`, `rootDir`, `layout`, etc.).

### Fixed
- **Strict Contextual Dot Receiver Completions (`tasks.`)**:
  - Fixed an issue where typing `tasks.` erroneously suggested top-level Project declarations (`allprojects`, `application`, `buildscript`, `configurations`, `dependencies`, `repositories`, etc.).
  - Typing `tasks.` now strictly limits suggestions to `TaskContainer` methods (`register`, `named`, `withType`, `configureEach`, `matching`, `create`, `getByName`, `findByName`, `getByPath`, `replace`) and known project tasks (`test`, `build`, `clean`, `bootJar`, etc.).
  - Added idiomatic snippet completions for `register`, `named`, and `withType` tailored to both Groovy and Kotlin DSL.

---

## [0.4.0] - 2026-11-16

### Added
- **Interactive "Add Dependency from Maven Central" Command**:
  - Palette command `Gradle DSL Assistant: Add Dependency from Maven Central...` (`Ctrl+Shift+P` / `Cmd+Shift+P`).
  - Search any library with real-time Maven Central querying or pick from curated popular dependencies.
  - Interactive selection of target configuration (`implementation`, `api`, `testImplementation`, `compileOnly`, `runtimeOnly`, `annotationProcessor`, etc.).
  - Automatic context-aware insertion into the active build script with dialect-specific formatting (Groovy vs Kotlin DSL).
- **Interactive Status Bar Indicator**:
  - Visual status item in the VS Code status bar showing sync progress (`$(sync~spin) Gradle: Syncing...`), loaded projects count (`$(check) Gradle: X project(s)`), live Maven search status (`$(cloud-download)`), and workspace trust state.
  - One-click trigger to immediately refresh the Gradle project model.
- **Instant Hot-Reloading of Version Catalogs (`libs.versions.toml`)**:
  - Local version catalogs (`gradle/*.versions.toml`) are now parsed directly from disk on startup and on file edits without waiting for Gradle initialization.
  - Zero-wait auto-completion for `libs.xxx` accessors, hover documentation, and definition navigation available immediately on project load.
- **Exhaustive Gradle DSL Hover Documentation**:
  - Comprehensive hover tooltips covering all core Gradle blocks (`plugins`, `repositories`, `dependencies`, `tasks`, `sourceSets`, `configurations`, `java`, `toolchain`, `publishing`, `testing`, `signing`, `wrapper`).
  - Full multi-project and `settings.gradle` documentation: `rootProject`, `rootProject.name`, `name`, `include`, `includeFlat`, `includeBuild`.
  - Spring Cloud & Spring Dependency Management documentation: `dependencyManagement`, `imports`, `mavenBom`.
  - Built-in & lifecycle tasks documentation: `test`, `build`, `clean`, `assemble`, `check`, `classes`, `compileJava`, `processResources`, `bootJar`, `bootRun`.
  - Test configuration methods & properties: `useJUnitPlatform`, `useJUnit`, `useTestNG`, `testLogging`, `jvmArgs`, `systemProperty`, `maxParallelForks`, `failFast`, `ignoreFailures`.
  - File & layout helpers: `file`, `files`, `fileTree`, `layout`, `from`, `into`, `duplicatesStrategy`, `manifest`.
  - Official and community plugins hover documentation: Spring Boot, Spring Dependency Management, Kotlin (JVM, Android, Multiplatform, KAPT), Android (Application, Library), Shadow, Spotless, JaCoCo, Checkstyle.
  - Formatted signatures in both Groovy and Kotlin DSL with direct links to the official Gradle User Manual.

### Fixed
- **Optimized Real-Time Maven Central Search**:
  - Fixed Solr query generation: removed erratic wildcards that triggered HTTP 400 Bad Request on hyphenated queries (e.g. `spring-boot`) and degraded relevance on keywords like `jjwt`.
  - Directly awaits remote Maven results within `provideCompletionItems` with non-blocking cache fallback, replacing suggest-widget toggle workarounds.
  - Added multi-term `filterText` to completion items (`${artifact} ${group}`), ensuring VS Code fuzzy filtering displays coordinates immediately when typing artifact keywords.

---

## [0.3.0] - 2026-11-01

### Added
- **Groovy vs Kotlin DSL Specialization**:
  - Automatic dialect detection based on script extension (`.gradle` vs `.gradle.kts`).
  - **Kotlin DSL (`build.gradle.kts`)**: Enforces double-quoted strings (`"..."`), parenthesized function calls (`implementation("...")`), specialized Kotlin plugin helpers (`kotlin("jvm")`, `kotlin("android")`, `kotlin("kapt")`, `kotlin("multiplatform")`), and typed task registrations.
  - **Groovy DSL (`build.gradle`)**: Idiomatic single quotes (`'...'`), concise unparenthesized dependency declarations (`implementation '...'`), and dynamic task registrations.
- **Immediate Maven Central Search**:
  - Instant curated suggestions of popular standard Java/Kotlin dependencies (Spring Boot, Guava, Jackson, SLF4J, Logback, Lombok, Apache Commons, JUnit Jupiter, Mockito, AssertJ, Kotlinx Coroutines, Reactor) as soon as quotes are opened (`implementation ''`).
  - Live keyword search across Maven Central without requiring colons (e.g. `implementation 'spring'`, `implementation 'guava'`).
- **Maven Central Version Autocompletion**:
    - Enter a second colon (`group:artifact:`) to query the Maven Central index (`core=gav`) and suggest completions for actual available versions.
- **Rich Hover Documentation (IntelliSense)**:
  - Official documentation tooltips on hover for core Gradle blocks (`plugins`, `dependencies`, `repositories`, `tasks`, `java`, `sourceSets`, `publishing`, `toolchain`) and methods with dual Groovy / Kotlin signatures.
  - Project task hovers displaying real runtime types, superclass inheritance chains (e.g. `Jar` → `AbstractArchiveTask` → `DefaultTask`), and origin paths.
  - Version catalog hovers displaying alias details and declarations extracted from `libs.versions.toml`.
- **Go to Definition (F12 / Ctrl+Click)**:
  - Pressing `F12` on a version catalog accessor (e.g. `libs.spring.boot.starter`, `libs.plugins.kotlin.jvm`) navigates directly to the exact declaration line in `gradle/libs.versions.toml`.
  - Pressing `F12` on `project(':subproject')` navigates directly to the subproject's build file.
- **Expanded Plugin & Task Metadata**:
  - Added plugins: Android (`com.android.application`, `com.android.library`), Kotlin Multiplatform, JaCoCo, Spotless, Checkstyle.
  - Added task types: `JacocoReport`, `Checkstyle`, `PublishToMavenRepository`, `War`.

---

## [0.2.0] - 2026-10-28

### Added
- Gradle Version Catalog support: automatic accessor completion (`libs.xxx`) for libraries, plugins, bundles, and versions.
- Gradle project model discovery using an evaluated Gradle init script via Wrapper or PATH.
- Superclass API inheritance for custom task types (unwrapping `_Decorated` proxies).
- Asynchronous Maven Central artifact completion with debouncing and in-memory caching.
- File system watcher on build files (`build.gradle`, `settings.gradle`, `*.versions.toml`) to trigger background model refreshes.

---

## [0.1.0] - 2026-10-26

### Added
- Initial release of Gradle DSL Assistant.
- Context-aware completions for standard Gradle build script blocks.
- Maven Central group ID suggestions.
- Workspace Trust integration for safe project model evaluation.

