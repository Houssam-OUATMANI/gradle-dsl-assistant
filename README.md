# Gradle DSL Support

This extension adds Gradle-specific completion to Gradle Groovy DSL build
scripts. It does not register the Groovy language, start a Groovy language
server, or replace an existing Groovy extension.

## Gradle DSL features

- Completion for dependency configurations and task APIs, including
  `tasks.register`, `tasks.named`, task names, and common task actions.
- Project-specific task names, dependency configurations and declared
  dependencies from the evaluated Gradle project model.
- Maven Central artifact search while entering a dependency coordinate, for
  example `implementation 'org.springframework.boot:spring-boot'`.
- Common Maven group IDs are suggested for short prefixes such as `org.`; after
  choosing a group, type `:` and an artifact prefix to narrow the search.

Maven Central search uses its public HTTPS search API; it is free and requires
no API key. An internet connection is required. Results show the latest version
as information, but insert `group:artifact` without a version so Gradle version
catalogs, platforms and BOMs can continue to manage versions. Disable
`gradleGroovy.mavenSearch` to turn off remote searches.

## Requirements and safety

Use an existing Groovy extension for Groovy syntax highlighting, diagnostics,
hover and navigation. This extension only contributes Gradle DSL completion
for `.gradle` files.

The project model is refreshed using `help` through the Gradle Wrapper when
available, otherwise through Gradle on `PATH`. Gradle evaluates build scripts
while doing this, so model discovery runs only in trusted workspaces. Disable
`gradleGroovy.autoSync` to opt out, or run **Gradle Groovy: Refresh Gradle DSL
Model** manually. The **Gradle DSL** output channel reports model and Maven
search errors.

## Development

```powershell
npm install
npm test
npm run package
```
