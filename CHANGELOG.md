# Changelog

All notable changes to the **Gradle DSL Assistant** extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
  - Saisir un second deux-points (`group:artifact:`) interroge l'index Maven Central (`core=gav`) et propose la complétion des versions réelles disponibles.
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
