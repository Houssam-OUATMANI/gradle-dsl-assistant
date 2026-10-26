# Gradle DSL Assistant

This extension adds Gradle-specific completions to Groovy and Kotlin Gradle
build scripts (`build.gradle` and `build.gradle.kts`). It does not register a
language, start a language server, or replace existing Groovy or Kotlin
language extensions.

## Gradle DSL features

- Completion for dependency configurations and task APIs in both DSLs,
  including `tasks.register`, `tasks.named`, task names, and common task
  actions.
- Project-specific task names, dependency configurations and declared
  dependencies from the evaluated Gradle project model.
- Maven Central artifact search while entering a dependency coordinate, for
  example `implementation 'org.springframework.boot:spring-boot'`.
- Common Maven group IDs are suggested for short prefixes such as `org.`; after
  choosing a group, type `:` and an artifact prefix to narrow the search.
- Maven Central search starts automatically after a short pause once at least
  two artifact-prefix characters have been entered; no Ctrl+Space is needed.
  Group-only prefixes use local suggestions and do not make broad network
  requests.

Maven Central search uses its public HTTPS search API; it is free and requires
no API key. An internet connection is required. Results show the latest version
as information, but insert `group:artifact` without a version so Gradle version
catalogs, platforms and BOMs can continue to manage versions. Disable
`gradleDslAssistant.mavenSearch` to turn off remote searches.

## Requirements and safety

Use existing Groovy and Kotlin language extensions for syntax highlighting,
diagnostics, hover and navigation. This extension contributes Gradle DSL
completion for `.gradle` and `.gradle.kts` files.

The project model is refreshed using `help` through the Gradle Wrapper when
available, otherwise through Gradle on `PATH`. Gradle evaluates build scripts
while doing this, so model discovery runs only in trusted workspaces. Disable
`gradleDslAssistant.autoSync` to opt out, or run **Gradle DSL Assistant:
Refresh Gradle Project Model** manually. The **Gradle DSL Assistant** output
channel reports model and Maven search errors.

## Development

```powershell
npm install
npm test
npm run package
```
