export interface MavenArtifact {
  group: string;
  artifact: string;
  latestVersion: string;
  packaging: string;
}

interface MavenSearchResponse {
  response?: {
    docs?: unknown[];
  };
}

const searchCache = new Map<string, MavenArtifact[]>();
const searchesInProgress = new Map<string, Promise<MavenArtifact[]>>();
const CACHE_LIMIT = 100;
const REQUEST_TIMEOUT_MS = 4000;

export function parseDependencyQuery(
  textBeforeCursor: string,
): {
  groupPrefix: string;
  artifactPrefix?: string;
  coordinatePrefix: string;
} | undefined {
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
  if (!coordinate || coordinate.length < 3) {
    return undefined;
  }
  const colonIndex = coordinate.indexOf(":");
  if (colonIndex < 0) {
    return undefined;
  }
  const groupPrefix = coordinate.slice(0, colonIndex);
  const artifactPrefix = coordinate.slice(colonIndex + 1).split(":")[0];
  if (groupPrefix.length < 3 || (artifactPrefix && artifactPrefix.length < 2)) {
    return undefined;
  }
  return {
    groupPrefix,
    ...(artifactPrefix ? { artifactPrefix } : {}),
    coordinatePrefix: coordinate,
  };
}

export async function searchMavenCentral(
  query: { groupPrefix: string; artifactPrefix?: string },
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
  query: { groupPrefix: string; artifactPrefix?: string },
  limit: number,
): MavenArtifact[] {
  return searchCache.get(getSearchKey(query, limit)) ?? [];
}

async function fetchMavenArtifacts(
  query: { groupPrefix: string; artifactPrefix?: string },
  limit: number,
): Promise<MavenArtifact[]> {
  const exactGroup = escapeSolrValue(query.groupPrefix);
  const solrQuery = query.artifactPrefix
    ? `g:${exactGroup} AND a:${escapeSolrPrefix(query.artifactPrefix)}`
    : `g:${exactGroup}`;
  const url = new URL("https://search.maven.org/solrsearch/select");
  url.searchParams.set("q", solrQuery);
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("wt", "json");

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

function getSearchKey(
  query: { groupPrefix: string; artifactPrefix?: string },
  limit: number,
): string {
  return `${query.groupPrefix}\0${query.artifactPrefix ?? ""}\0${limit}`;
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
