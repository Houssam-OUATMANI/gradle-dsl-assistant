export interface MavenArtifact {
  group: string;
  artifact: string;
  latestVersion: string;
  packaging: string;
  versionCount?: number;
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

export const DEV_QUERY_ALIASES: Record<
  string,
  { group: string; artifact: string; defaultVersion: string }
> = {
  postgres: { group: "org.postgresql", artifact: "postgresql", defaultVersion: "42.7.7" },
  postgresql: { group: "org.postgresql", artifact: "postgresql", defaultVersion: "42.7.7" },
  mysql: { group: "com.mysql", artifact: "mysql-connector-j", defaultVersion: "9.2.0" },
  sqlite: { group: "org.xerial", artifact: "sqlite-jdbc", defaultVersion: "3.49.1.0" },
  h2: { group: "com.h2database", artifact: "h2", defaultVersion: "2.3.232" },
  mariadb: { group: "org.mariadb.jdbc", artifact: "mariadb-java-client", defaultVersion: "3.5.2" },
  oracle: { group: "com.oracle.database.jdbc", artifact: "ojdbc11", defaultVersion: "23.7.0.25.01" },
  jwt: { group: "io.jsonwebtoken", artifact: "jjwt-api", defaultVersion: "0.12.6" },
  jjwt: { group: "io.jsonwebtoken", artifact: "jjwt-api", defaultVersion: "0.12.6" },
  lombok: { group: "org.projectlombok", artifact: "lombok", defaultVersion: "1.18.36" },
  "spring-web": { group: "org.springframework.boot", artifact: "spring-boot-starter-web", defaultVersion: "3.4.3" },
  "spring-boot-web": { group: "org.springframework.boot", artifact: "spring-boot-starter-web", defaultVersion: "3.4.3" },
  "spring-security": { group: "org.springframework.boot", artifact: "spring-boot-starter-security", defaultVersion: "3.4.3" },
  "spring-jpa": { group: "org.springframework.boot", artifact: "spring-boot-starter-data-jpa", defaultVersion: "3.4.3" },
  "spring-test": { group: "org.springframework.boot", artifact: "spring-boot-starter-test", defaultVersion: "3.4.3" },
  "spring-data-jpa": { group: "org.springframework.boot", artifact: "spring-boot-starter-data-jpa", defaultVersion: "3.4.3" },
  jackson: { group: "com.fasterxml.jackson.core", artifact: "jackson-databind", defaultVersion: "2.18.3" },
  gson: { group: "com.google.code.gson", artifact: "gson", defaultVersion: "2.12.1" },
  guava: { group: "com.google.guava", artifact: "guava", defaultVersion: "33.4.8-jre" },
  slf4j: { group: "org.slf4j", artifact: "slf4j-api", defaultVersion: "2.0.17" },
  logback: { group: "ch.qos.logback", artifact: "logback-classic", defaultVersion: "1.5.18" },
  log4j: { group: "org.apache.logging.log4j", artifact: "log4j-core", defaultVersion: "2.24.3" },
  junit: { group: "org.junit.jupiter", artifact: "junit-jupiter", defaultVersion: "5.12.0" },
  junit5: { group: "org.junit.jupiter", artifact: "junit-jupiter", defaultVersion: "5.12.0" },
  mockito: { group: "org.mockito", artifact: "mockito-core", defaultVersion: "5.16.0" },
  assertj: { group: "org.assertj", artifact: "assertj-core", defaultVersion: "3.27.3" },
  testcontainers: { group: "org.testcontainers", artifact: "testcontainers", defaultVersion: "1.20.4" },
  mapstruct: { group: "org.mapstruct", artifact: "mapstruct", defaultVersion: "1.6.3" },
};

export const CANONICAL_GROUP_PREFIXES = [
  "org.springframework",
  "org.jetbrains",
  "com.google",
  "org.apache",
  "io.jsonwebtoken",
  "org.postgresql",
  "com.fasterxml.jackson",
  "org.junit",
  "org.mockito",
  "org.assertj",
  "org.projectlombok",
  "ch.qos.logback",
  "org.slf4j",
  "io.projectreactor",
  "org.testcontainers",
  "io.netty",
  "org.hibernate",
];

export const POPULAR_MAVEN_DEPENDENCIES: MavenArtifact[] = [
  { group: "org.springframework.boot", artifact: "spring-boot-starter", latestVersion: "3.4.3", packaging: "jar", versionCount: 250 },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-web", latestVersion: "3.4.3", packaging: "jar", versionCount: 252 },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-test", latestVersion: "3.4.3", packaging: "jar", versionCount: 245 },
  { group: "org.springframework.boot", artifact: "spring-boot-starter-data-jpa", latestVersion: "3.4.3", packaging: "jar", versionCount: 240 },
  { group: "org.postgresql", artifact: "postgresql", latestVersion: "42.7.7", packaging: "jar", versionCount: 196 },
  { group: "com.mysql", artifact: "mysql-connector-j", latestVersion: "9.2.0", packaging: "jar", versionCount: 20 },
  { group: "io.jsonwebtoken", artifact: "jjwt-api", latestVersion: "0.12.6", packaging: "jar", versionCount: 22 },
  { group: "com.google.guava", artifact: "guava", latestVersion: "33.4.8-jre", packaging: "bundle", versionCount: 150 },
  { group: "com.fasterxml.jackson.core", artifact: "jackson-databind", latestVersion: "2.18.3", packaging: "bundle", versionCount: 180 },
  { group: "org.slf4j", artifact: "slf4j-api", latestVersion: "2.0.17", packaging: "jar", versionCount: 120 },
  { group: "ch.qos.logback", artifact: "logback-classic", latestVersion: "1.5.18", packaging: "jar", versionCount: 160 },
  { group: "org.projectlombok", artifact: "lombok", latestVersion: "1.18.36", packaging: "jar", versionCount: 105 },
  { group: "org.apache.commons", artifact: "commons-lang3", latestVersion: "3.17.0", packaging: "jar", versionCount: 95 },
  { group: "org.junit.jupiter", artifact: "junit-jupiter", latestVersion: "5.12.0", packaging: "jar", versionCount: 110 },
  { group: "org.mockito", artifact: "mockito-core", latestVersion: "5.16.0", packaging: "jar", versionCount: 200 },
  { group: "org.assertj", artifact: "assertj-core", latestVersion: "3.27.3", packaging: "jar", versionCount: 140 },
  { group: "org.jetbrains.kotlinx", artifact: "kotlinx-coroutines-core", latestVersion: "1.10.1", packaging: "jar", versionCount: 80 },
  { group: "org.jetbrains.kotlinx", artifact: "kotlinx-serialization-json", latestVersion: "1.8.0", packaging: "jar", versionCount: 75 },
  { group: "io.projectreactor", artifact: "reactor-core", latestVersion: "3.7.3", packaging: "jar", versionCount: 130 },
  { group: "org.testcontainers", artifact: "testcontainers", latestVersion: "1.20.4", packaging: "jar", versionCount: 115 },
];

const searchCache = new Map<string, MavenArtifact[]>();
const searchesInProgress = new Map<string, Promise<MavenArtifact[]>>();
const CACHE_LIMIT = 200;
const REQUEST_TIMEOUT_MS = 8000;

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

export function rankMavenArtifacts(
  artifacts: MavenArtifact[],
  rawQuery: string,
): MavenArtifact[] {
  const q = rawQuery.toLowerCase().trim();
  if (!q) {
    return artifacts;
  }
  const tokens = q.split(/[\s:_-]+/).filter(Boolean);
  const alias = DEV_QUERY_ALIASES[q];

  return artifacts
    .map((artifact) => {
      let score = 0;
      const g = artifact.group.toLowerCase();
      const a = artifact.artifact.toLowerCase();
      const id = `${g}:${a}`;
      const vc = artifact.versionCount || 1;

      // 1. Alias exact match
      if (
        alias &&
        g === alias.group.toLowerCase() &&
        a === alias.artifact.toLowerCase()
      ) {
        score += 350;
      }

      // 2. Exact match
      if (id === q) {
        score += 260;
      } else if (a === q) {
        score += 160;
      } else if (g === q) {
        score += 90;
      }

      // 3. Token matches
      let allTokensInId = true;
      for (const t of tokens) {
        if (a === t) {
          score += 70;
        } else if (a.startsWith(t)) {
          score += 45;
        } else if (a.includes(t)) {
          score += 20;
        }

        if (g === t || g.endsWith(`.${t}`)) {
          score += 35;
        } else if (g.includes(t)) {
          score += 15;
        }

        if (!id.includes(t)) {
          allTokensInId = false;
        }
      }
      if (allTokensInId && tokens.length > 1) {
        score += 65;
      }

      // 4. Authority / Canonical Group boost
      if (CANONICAL_GROUP_PREFIXES.some((prefix) => g.startsWith(prefix))) {
        score += 35;
      }

      // 5. Popularity (versionCount logarithmic boost)
      score += Math.min(100, Math.log10(vc + 1) * 45);

      // 6. Preferred packaging
      if (artifact.packaging === "jar" || artifact.packaging === "bundle") {
        score += 15;
      } else if (artifact.packaging === "pom") {
        score -= 25;
      }

      // 7. Demote webjars unless user explicitly typed webjar
      if (g.startsWith("org.webjars") && !q.includes("webjar")) {
        score -= 90;
      }

      return { artifact, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((item) => item.artifact);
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
  // Return popular dependencies when coordinate prefix is explicitly empty
  if (
    !query.isVersionQuery &&
    !query.groupPrefix &&
    !query.artifactPrefix &&
    query.coordinatePrefix === ""
  ) {
    return POPULAR_MAVEN_DEPENDENCIES.slice(0, limit);
  }
  if (query.keyword && query.keyword.length > 0) {
    const lowerKeyword = query.keyword.toLowerCase().trim();
    const ranked = rankMavenArtifacts(POPULAR_MAVEN_DEPENDENCIES, lowerKeyword);
    const matchingPopular = ranked.filter(
      (dep) =>
        dep.artifact.toLowerCase().includes(lowerKeyword) ||
        dep.group.toLowerCase().includes(lowerKeyword) ||
        (DEV_QUERY_ALIASES[lowerKeyword] &&
          dep.group === DEV_QUERY_ALIASES[lowerKeyword].group &&
          dep.artifact === DEV_QUERY_ALIASES[lowerKeyword].artifact),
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
    url.searchParams.set("q", `g:"${query.groupPrefix}" AND a:"${query.artifactPrefix}"`);
    url.searchParams.set("core", "gav");
    url.searchParams.set("rows", String(Math.max(limit, 30)));
    url.searchParams.set("wt", "json");
  } else if (query.groupPrefix && query.artifactPrefix) {
    url.searchParams.set(
      "q",
      `g:${escapeSolrSafe(query.groupPrefix)} AND a:${escapeSolrSafe(query.artifactPrefix)}*`,
    );
    url.searchParams.set("rows", String(Math.max(limit * 2, 30)));
    url.searchParams.set("wt", "json");
  } else if (query.groupPrefix) {
    url.searchParams.set("q", `g:${escapeSolrSafe(query.groupPrefix)}*`);
    url.searchParams.set("rows", String(Math.max(limit * 2, 30)));
    url.searchParams.set("wt", "json");
  } else if (query.keyword && query.keyword.trim().length >= 2) {
    const rawKw = query.keyword.trim();
    const alias = DEV_QUERY_ALIASES[rawKw.toLowerCase()];
    const tokens = rawKw
      .replace(/[^\w\s-]/g, "")
      .split(/\s+/)
      .filter((t) => t.length > 0);

    let solrQ: string;
    if (alias) {
      // Prioritize alias while still searching general tokens
      solrQ = `(g:"${alias.group}" AND a:"${alias.artifact}") OR (a:${escapeSolrSafe(rawKw)}* OR ${escapeSolrSafe(rawKw)})`;
    } else if (tokens.length > 1) {
      solrQ = tokens.map((t) => `(a:${escapeSolrSafe(t)}* OR ${escapeSolrSafe(t)})`).join(" AND ");
    } else {
      solrQ = `a:${escapeSolrSafe(rawKw)}* OR g:${escapeSolrSafe(rawKw)}* OR ${escapeSolrSafe(rawKw)}`;
    }

    url.searchParams.set("q", solrQ);
    url.searchParams.set("rows", String(Math.max(limit * 2, 40)));
    url.searchParams.set("wt", "json");
  } else {
    return POPULAR_MAVEN_DEPENDENCIES.slice(0, limit);
  }

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Gradle-DSL-Assistant-VSCode/0.4.0",
    },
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

  const seenArtifacts = new Set<string>();
  const artifacts: MavenArtifact[] = [];

  // If query matches an alias, make sure that alias item is at least present in candidates
  if (query.keyword) {
    const alias = DEV_QUERY_ALIASES[query.keyword.toLowerCase().trim()];
    if (alias) {
      const aliasKey = `${alias.group}:${alias.artifact}`;
      seenArtifacts.add(aliasKey);
      artifacts.push({
        group: alias.group,
        artifact: alias.artifact,
        latestVersion: alias.defaultVersion,
        packaging: "jar",
        versionCount: 150,
      });
    }
  }

  for (const doc of docs) {
    if (typeof doc !== "object" || doc === null) {
      continue;
    }
    const value = doc as Record<string, unknown>;
    if (
      typeof value.g !== "string" ||
      typeof value.a !== "string" ||
      typeof value.latestVersion !== "string"
    ) {
      continue;
    }
    const key = `${value.g}:${value.a}`;
    if (seenArtifacts.has(key)) {
      // Update with live version if it was seeded by alias
      const existing = artifacts.find((a) => `${a.group}:${a.artifact}` === key);
      if (existing) {
        existing.latestVersion = value.latestVersion;
        if (typeof value.versionCount === "number") {
          existing.versionCount = value.versionCount;
        }
      }
      continue;
    }
    seenArtifacts.add(key);
    const item: MavenArtifact = {
      group: value.g,
      artifact: value.a,
      latestVersion: value.latestVersion,
      packaging: typeof value.p === "string" ? value.p : "jar",
    };
    if (typeof value.versionCount === "number") {
      item.versionCount = value.versionCount;
    }
    artifacts.push(item);
  }

  const rankingQuery = query.keyword || query.artifactPrefix || query.groupPrefix || "";
  const ranked = rankMavenArtifacts(artifacts, rankingQuery);
  return ranked.slice(0, limit);
}

function getSearchKey(query: DependencyQuery, limit: number): string {
  return `${query.groupPrefix ?? ""}\0${query.artifactPrefix ?? ""}\0${query.versionPrefix ?? ""}\0${query.keyword ?? ""}\0${query.isVersionQuery ? "v" : "a"}\0${limit}`;
}

function escapeSolrSafe(value: string): string {
  // Strip characters that break Solr parser
  return value.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, "").trim();
}

function isInsideDependenciesBlock(text: string): boolean {
  const expression = /\b(?:dependencies|dependencyManagement)\s*\{/g;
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
