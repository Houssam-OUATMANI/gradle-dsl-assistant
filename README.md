# Gradle DSL Assistant

![Gradle DSL Assistant icon](icon.png)

Gradle DSL Assistant adds context-aware completions to Groovy and Kotlin Gradle
build scripts (`build.gradle` and `build.gradle.kts`), plus automatic
dependency suggestions from Maven Central.

It complements rather than replaces [Gradle for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-gradle)
and existing Groovy and Kotlin language extensions. Gradle for Java already
provides Gradle task and dependency views, task execution, and Gradle file error
reporting; this extension focuses on additional project-aware DSL and version
catalog completions without adding a duplicate task panel or language server.

**Repository:** [github.com/Houssam-OUATMANI/gradle-dsl-assistant](https://github.com/Houssam-OUATMANI/gradle-dsl-assistant)

## Gradle DSL features

- Context-aware completion for the common Gradle project, settings, plugin,
  repository, dependency, configuration, Java, application, publishing,
  testing, source-set and task blocks in Groovy and Kotlin DSL.
- Project methods and properties, plugin declarations, dependency helpers,
  repository declarations, toolchains, publications, test suites and wrapper
  configuration.
- Task container APIs and project task names, plus common task actions and
  type-specific APIs for `Copy`, `Sync`, `Jar`, `Test`, `JavaCompile`, `Exec`
  and `Delete`.
- Project-specific task names, dependency configurations and declared
  dependencies, applied extension names and existing task types from the
  evaluated Gradle project model.
- Library, plugin, bundle and version aliases from the project's Gradle
  version catalogs, completed using their generated Gradle accessor names
  (for example `libs.spring.boot.starter`).
- Context detection ignores braces in ordinary quoted strings and comments.
- Maven Central artifact search while entering a dependency coordinate, for
  example `implementation 'org.springframework.boot:spring-boot'`.
- Common Maven group IDs are suggested for short prefixes such as `org.`; after
  choosing a group, type `:` and an artifact prefix to narrow the search.
- Maven Central search starts automatically after a short pause once at least
  two artifact-prefix characters have been entered; no Ctrl+Space is needed.
  Gradle completions are returned immediately; Maven results are added when the
  background search completes. Group-only prefixes use local suggestions and
  do not make broad network requests.

Maven Central search uses its public HTTPS search API; it is free and requires
no API key. An internet connection is required. Results show the latest version
as information, but insert `group:artifact` without a version so Gradle version
catalogs, platforms and BOMs can continue to manage versions. Disable
`gradleDslAssistant.mavenSearch` to turn off remote searches.

## Requirements and safety

Use Gradle for Java for Gradle project management, task execution and its
Gradle-file error reporting, and existing Groovy and Kotlin language extensions
for language support such as syntax highlighting, hover and navigation. This
extension contributes additional Gradle DSL and version catalog completion for
`.gradle` and `.gradle.kts` files.

Gradle plugins can add arbitrary project-specific DSL blocks and task types.
The extension completes the Gradle core DSL, project model and version
catalogs it can discover; plugin-specific APIs not represented by that model
are not guaranteed to have completions. It is not a replacement for Gradle's
Kotlin/Groovy compilers or a full language server, and does not add its own
diagnostics, refactoring or semantic navigation.

The project model is refreshed using `help` through the Gradle Wrapper when
available, otherwise through Gradle on `PATH`. Gradle evaluates build scripts
while doing this, so model discovery runs only in trusted workspaces. Disable
`gradleDslAssistant.autoSync` to opt out. Automatic refreshes run silently in
the background; use **Gradle DSL Assistant: Refresh Gradle Project Model** for
a progress indicator in the status bar and a completion message. The
**Gradle DSL Assistant** output channel reports model and Maven search errors.

## Development

```powershell
npm install
npm test
npm run package
```

The packaged VS Code extension is written to
`gradle-dsl-assistant-0.1.0.vsix`.
