# Gradle DSL Assistant

![Gradle DSL Assistant icon](icon.png)

Gradle DSL Assistant adds context-aware completions, real-time DSL linting, dependency update CodeLens, automated refactorings, rich hover documentation, definition navigation, and high-relevance Maven Central search to Gradle Groovy (`build.gradle`, `settings.gradle`), Kotlin DSL (`build.gradle.kts`, `settings.gradle.kts`), and Version Catalog (`*.versions.toml`) files.

It complements rather than replaces [Gradle for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-gradle) and existing language extensions by focusing 100% on Gradle DSL intelligence, version catalogs, and dependency management without running a heavyweight Language Server.

**Repository:** [github.com/Houssam-OUATMANI/gradle-dsl-assistant](https://github.com/Houssam-OUATMANI/gradle-dsl-assistant)

## Features

### 1. Dialect- & File-Aware DSL Completions
- **Groovy DSL (`build.gradle`) & Kotlin DSL (`build.gradle.kts`)**: Idiomatic single-quoted vs double-quoted strings, parenthesized calls, Kotlin plugin helpers (`kotlin("jvm")`, `kotlin("multiplatform")`), and typed task registrations.
- **Dedicated `settings.gradle(.kts)` Context**: Root completions tailored to settings files (`rootProject`, `include`, `includeFlat`, `includeBuild`, `pluginManagement`, `dependencyResolutionManagement`, `buildCache`, `enableFeaturePreview`).
- **Strict Dot Receivers & Chained Calls**: Context-accurate completions on `tasks.`, `tasks.named("test").`, `rootProject.`, `java.toolchain.`, `layout.buildDirectory.`, `publishing.publications.`, `configurations.<name>.`, `android.`, and `kotlin.`.
- **Ecosystem Coverage**: Supports `plugins`, `repositories`, `dependencies`, `configurations`, `tasks`, `java`, `kotlin`, `android` (`defaultConfig`, `buildTypes`, `buildFeatures`), `application`, `sourceSets`, `publishing`, `testing`, `signing`, and `wrapper`.

### 2. High-Relevance Maven Central Search & Version Intelligence
- **Popularity Re-Ranking & Dev Aliases**: Ranks artifacts by published version volume (`versionCount`), canonical groups, and packaging, with built-in developer aliases (`postgres`, `mysql`, `sqlite`, `jjwt`, `spring-web`, `lombok`, `junit5`, etc.).
- **Instant Suggestions & Version Completion**: Suggests popular libraries inside quotes and fetches available versions on `group:artifact:`.
- **Interactive Command**: Run **Gradle DSL Assistant: Add Dependency from Maven Central...** from the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`).

### 3. Dependency Update CodeLens (Build Scripts & TOML)
- Automatically checks declared dependencies against Maven Central in `build.gradle`, `build.gradle.kts`, and `*.versions.toml`.
- Displays `▲ <version> available (Update)` above outdated dependencies and `▲ Update all N outdated dependencies` at the top of the file when multiple updates are available.

### 4. Real-Time DSL Diagnostics & Automated Refactorings
- **Kotlin DSL Guards**: Flags invalid multi-character single-quoted strings (`'...'`) and missing parentheses (`implementation "..."`) with one-click Quick Fixes.
- **Deprecated Configurations**: Flags `compile`, `testCompile`, and `runtime` with automatic migration to `implementation`, `testImplementation`, and `runtimeOnly`.
- **Version Catalog Refactorings**: Extract any dependency coordinate to `gradle/libs.versions.toml` either inline or with a `[versions]` + `version.ref` entry, or convert dependency lines between Groovy and Kotlin DSL.

### 5. Full Version Catalog (`*.versions.toml`) Intelligence
- Instant hot-reloading of `gradle/*.versions.toml` for `libs.xxx` completions, hover, and `F12` Go-to-Definition.
- Inside `*.versions.toml`: Maven Central completion on `module = "..."`, `version.ref` completion/hover/`F12` navigation to `[versions]`, CodeLens update hints, and unresolved `version.ref` diagnostics.

### 6. Rich Hover Documentation & Status Bar
- Hover tooltips with dual Groovy/Kotlin signatures and official Gradle User Manual links.
- Interactive status bar item showing sync status, loaded projects count, and Maven Central lookup activity.

## Development

```powershell
npm install
npm test
npm run package
```

The packaged VS Code extension is written to `gradle-dsl-assistant-1.0.0.vsix`.
