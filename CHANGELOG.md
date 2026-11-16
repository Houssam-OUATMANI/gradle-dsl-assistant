# Changelog

All notable changes to the **Gradle DSL Assistant** extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

