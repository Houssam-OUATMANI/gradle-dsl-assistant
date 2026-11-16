import * as fs from "node:fs";
import * as path from "node:path";
import { GradleVersionCatalog } from "./gradleModel";

/**
 * Parses a Gradle Version Catalog TOML content and extracts
 * declared aliases for libraries, plugins, bundles, and versions.
 */
export function parseVersionCatalogToml(content: string): GradleVersionCatalog {
  const result: GradleVersionCatalog = {
    libraries: [],
    plugins: [],
    bundles: [],
    versions: [],
  };

  const lines = content.split(/\r?\n/);
  let currentSection: "versions" | "libraries" | "bundles" | "plugins" | undefined;

  for (let rawLine of lines) {
    // Strip comments
    const commentIndex = rawLine.indexOf("#");
    if (commentIndex >= 0) {
      rawLine = rawLine.slice(0, commentIndex);
    }
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    // Check section header e.g. [libraries], [plugins], [versions], [bundles]
    const sectionMatch = line.match(/^\[([A-Za-z0-9_-]+)\]$/);
    if (sectionMatch) {
      const sectionName = sectionMatch[1].toLowerCase();
      if (
        sectionName === "versions" ||
        sectionName === "libraries" ||
        sectionName === "bundles" ||
        sectionName === "plugins"
      ) {
        currentSection = sectionName;
      } else {
        currentSection = undefined;
      }
      continue;
    }

    if (!currentSection) {
      continue;
    }

    // Extract alias key before '='
    // Supports bare keys: my-lib = ...
    // Supports quoted keys: "my.lib" = ... or 'my.lib' = ...
    const keyMatch = line.match(/^(?:(["'])(.*?)\1|([A-Za-z0-9_.-]+))\s*=/);
    if (keyMatch) {
      const alias = keyMatch[2] ?? keyMatch[3];
      if (alias && !result[currentSection].includes(alias)) {
        result[currentSection].push(alias);
      }
    }
  }

  // Sort entries for deterministic autocompletion
  result.libraries.sort();
  result.plugins.sort();
  result.bundles.sort();
  result.versions.sort();

  return result;
}

/**
 * Scans the project directory for version catalog files in `gradle/*.versions.toml`
 * and parses them immediately from disk.
 */
export function loadLocalVersionCatalogs(
  projectRoot: string,
): Record<string, GradleVersionCatalog> {
  const catalogs: Record<string, GradleVersionCatalog> = {};
  const gradleDir = path.join(projectRoot, "gradle");
  if (!fs.existsSync(gradleDir)) {
    return catalogs;
  }

  try {
    const entries = fs.readdirSync(gradleDir);
    for (const entry of entries) {
      if (entry.endsWith(".versions.toml")) {
        const catalogName = entry.slice(0, -".versions.toml".length);
        const fullPath = path.join(gradleDir, entry);
        try {
          const content = fs.readFileSync(fullPath, "utf8");
          catalogs[catalogName] = parseVersionCatalogToml(content);
        } catch {
          // Ignore read error for this catalog file
        }
      }
    }
  } catch {
    // Ignore directory read error
  }

  return catalogs;
}
