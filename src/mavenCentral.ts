export interface MavenArtifact {
  group: string;
  artifact: string;
  latestVersion: string;
  packaging: string;
}

export interface DependencyQuery {
  coordinatePrefix: string;
  groupPrefix?: string;
  artifactPrefix?: string;
  isVersionQuery?: boolean;
  versionPrefix?: string;
  keyword?: string;
}

interface MavenSearchResponse {
  response?: {
    docs?: unknown[];
  };
}

export const POPULAR_MAVEN_DEPENDENCIES: MavenArtifact[] = [
  { group: "org.springframework.boot", artifact: "spring-boot-starter", latestVersion: "3.4.3", packaging: "jar" },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-web", latestVersion: "3.4.3", packaging: "jar" },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-test", latestVersion: "3.4.3", packaging: "jar" },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-data-jpa", latestVersion: "3.4.3", packaging: "jar" },
  { group: "com.google.guava", artifact: "guava", latestVersion: "33.4.8-jre", packaging: "bundle" },
  { group: "com.fasterxml.jackson.core", artifact: "jackson-databind", latestVersion: "2.18.3", packaging: "bundle" },
  { group: "org.slf4j", artifact: "slf4j-api", latestVersion: "2.0.17", packaging: "jar" },
  { group: "ch.qos.logback", artifact: "logback-classic", latestVersion: "1.5.18", packaging: "jar" },
  { group: "org.projectlombok", artifact: "lombok", latestVersion: "1.18.36", packaging: "jar" },
  { group: "org.apache.commons", artifact: "commons-lang3", latestVersion: "3.17.0", packaging: "jar" },
  { group: "org.junit.jupiter", artifact: "junit-jupiter", latestVersion: "5.12.0", packaging: "jar" },
  { group: "org.mockito", artifact: "mockito-core", latestVersion: "5.16.0", packaging: "jar" },
  { group: "org.assertj", artifact: "assertj-core", latestVersion: "3.27.3", packaging: "jar" },
  { group: "org.jetbrains.kotlinx", artifact: "kotlinx-coroutines-core", latestVersion: "1.10.1", packaging: "jar" },
  { group: "org.jetbrains.kotlinx", artifact: "kotlinx-serialization-json", latestVersion: "1.8.0", packaging: "jar" },
  { group: "io.projectreactor", artifact: "reactor-core", latestVersion: "3.7.3", packaging: "jar" },
];

const searchCache = new Map<string, MavenArtifact[]>();
const searchesInProgress = new Map<string, Promise<MavenArtifact[]>>();
const CACHE_LIMIT = 150;
const REQUEST_TIMEOUT_MS = 4000;

export function parseDependencyQuery(
  textBeforeCursor: string,
): DependencyQuery | undefined {
  const currentLine = textBeforeCursor.slice(
    textBeforeCursor.lastIndexOf("\n") + 1,
  );
  if (
    !/^\s*[A-Za-z][\w-]*\s*\(?\s*['"][^'"]*$/.test(currentLine) ||
    !isInsideDependenciesBlock(textBeforeCursor)
  ) {
    return undefined;
  }
  const coordinate = currentLine.match(/['"]([^'"]*)$/)?.[1];
  if (coordinate === undefined) {
    return undefined;
  }

  const colons = coordinate.split(":");
  if (colons.length >= 3) {
    // e.g. group:artifact: or group:artifact:1.0
    const groupPrefix = colons[0];
    const artifactPrefix = colons[1];
    const versionPrefix = colons.slice(2).join(":");
    return {
      coordinatePrefix: coordinate,
      groupPrefix,
      artifactPrefix,
      isVersionQuery: true,
      versionPrefix,
    };
  }

  if (colons.length === 2) {
    // e.g. group: or group:artifact
    const groupPrefix = colons[0];
    const artifactPrefix = colons[1];
    return {
      groupPrefix,
      ...(artifactPrefix.length > 0 ? { artifactPrefix } : {}),
      coordinatePrefix: coordinate,
    };
  }

  // colons.length === 1 -> no colon yet (e.g. implementation '' or implementation 'spring')
  return {
    coordinatePrefix: coordinate,
    keyword: coordinate,
  };
}

export async function searchMavenCentral(
  query: DependencyQuery,
  limit: number,
): Promise<MavenArtifact[]> {
  const key = getSearchKey(query, limit);
  const cached = searchCache.get(key);
  if (cached) {
    return cached;
  }
  const inProgress = searchesInProgress.get(key);
  if (inProgress) {
    return inProgress;
  }

  const search = fetchMavenArtifacts(query, limit);
  searchesInProgress.set(key, search);
  try {
    const artifacts = await search;
    if (searchCache.size >= CACHE_LIMIT) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) {
        searchCache.delete(oldestKey);
      }
    }
    searchCache.set(key, artifacts);
    return artifacts;
  } finally {
    searchesInProgress.delete(key);
  }
}

export function getCachedMavenSuggestions(
  query: DependencyQuery,
  limit: number,
): MavenArtifact[] {
  const cached = searchCache.get(getSearchKey(query, limit));
  if (cached) {
    return cached;
  }
  // Return popular dependencies when coordinate prefix is explicitly empty (e.g. implementation '')
  if (
    !query.isVersionQuery &&
    !query.groupPrefix &&
    !query.artifactPrefix &&
    query.coordinatePrefix === ""
  ) {
    return POPULAR_MAVEN_DEPENDENCIES.slice(0, limit);
  }
  if (query.keyword && query.keyword.length > 0) {
    const lowerKeyword = query.keyword.toLowerCase();
    const matchingPopular = POPULAR_MAVEN_DEPENDENCIES.filter(
      (dep) =>
        dep.artifact.toLowerCase().includes(lowerKeyword) ||
        dep.group.toLowerCase().includes(lowerKeyword),
    );
    if (matchingPopular.length > 0) {
      return matchingPopular.slice(0, limit);
    }
  }
  return [];
}

async function fetchMavenArtifacts(
  query: DependencyQuery,
  limit: number,
): Promise<MavenArtifact[]> {
  const url = new URL("https://search.maven.org/solrsearch/select");

  if (query.isVersionQuery && query.groupPrefix && query.artifactPrefix) {
    // Fetch available versions using core=gav
    const exactGroup = escapeSolrValue(query.groupPrefix);
    const exactArtifact = escapeSolrValue(query.artifactPrefix);
    url.searchParams.set("q", `g:${exactGroup} AND a:${exactArtifact}`);
    url.searchParams.set("core", "gav");
    url.searchParams.set("rows", String(Math.max(limit, 25)));
    url.searchParams.set("wt", "json");
  } else if (query.groupPrefix && query.artifactPrefix) {
    const exactGroup = escapeSolrValue(query.groupPrefix);
    url.searchParams.set(
      "q",
      `g:${exactGroup} AND a:${escapeSolrPrefix(query.artifactPrefix)}`,
    );
    url.searchParams.set("rows", String(limit));
    url.searchParams.set("wt", "json");
  } else if (query.groupPrefix) {
    const exactGroup = escapeSolrValue(query.groupPrefix);
    url.searchParams.set("q", `g:${exactGroup}`);
    url.searchParams.set("rows", String(limit));
    url.searchParams.set("wt", "json");
  } else if (query.keyword && query.keyword.trim().length >= 2) {
    const escapedKeyword = escapeSolrPrefix(query.keyword.trim());
    url.searchParams.set("q", escapedKeyword);
    url.searchParams.set("rows", String(limit));
    url.searchParams.set("wt", "json");
  } else {
    return POPULAR_MAVEN_DEPENDENCIES.slice(0, limit);
  }

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      `Maven Central search failed with HTTP ${response.status}.`,
    );
  }
  const payload = (await response.json()) as MavenSearchResponse;
  const docs = payload.response?.docs;
  if (!Array.isArray(docs)) {
    throw new Error("Maven Central returned an invalid search response.");
  }

  if (query.isVersionQuery && query.groupPrefix && query.artifactPrefix) {
    const versions: MavenArtifact[] = [];
    const seen = new Set<string>();
    for (const doc of docs) {
      if (typeof doc !== "object" || doc === null) {
        continue;
      }
      const value = doc as Record<string, unknown>;
      const version = typeof value.v === "string" ? value.v : undefined;
      if (!version || seen.has(version)) {
        continue;
      }
      if (query.versionPrefix && !version.startsWith(query.versionPrefix)) {
        continue;
      }
      seen.add(version);
      versions.push({
        group: query.groupPrefix,
        artifact: query.artifactPrefix,
        latestVersion: version,
        packaging: typeof value.p === "string" ? value.p : "jar",
      });
      if (versions.length >= limit) {
        break;
      }
    }
    return versions;
  }

  const artifacts = docs.flatMap((doc): MavenArtifact[] => {
    if (typeof doc !== "object" || doc === null) {
      return [];
    }
    const value = doc as Record<string, unknown>;
    if (
      typeof value.g !== "string" ||
      typeof value.a !== "string" ||
      typeof value.latestVersion !== "string"
    ) {
      return [];
    }
    return [
      {
        group: value.g,
        artifact: value.a,
        latestVersion: value.latestVersion,
        packaging: typeof value.p === "string" ? value.p : "jar",
      },
    ];
  });

  return artifacts;
}

function getSearchKey(query: DependencyQuery, limit: number): string {
  return `${query.groupPrefix ?? ""}\0${query.artifactPrefix ?? ""}\0${query.versionPrefix ?? ""}\0${query.keyword ?? ""}\0${query.isVersionQuery ? "v" : "a"}\0${limit}`;
}

function escapeSolrPrefix(value: string): string {
  return `${escapeSolrValue(value)}*`;
}

function escapeSolrValue(value: string): string {
  return value.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, "\\$&");
}

function isInsideDependenciesBlock(text: string): boolean {
  const expression = /\bdependencies\s*\{/g;
  let match: RegExpExecArray | null;
  let inside = false;
  while ((match = expression.exec(text)) !== null) {
    let depth = 1;
    for (const character of text.slice(match.index + match[0].length)) {
      if (character === "{") {
        depth += 1;
      } else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      }
    }
    if (depth > 0) {
      inside = true;
    }
  }
  return inside;
}
