export interface SpringStarter {
  id: string;
  name: string;
  description: string;
  groupName: string;
  groupId: string;
  artifactId: string;
  scope: "compile" | "runtime" | "test" | "annotationProcessor" | "providedRuntime";
  bom?: {
    id: string;
    groupId: string;
    artifactId: string;
    version: string;
  };
  compatibilityRange?: string;
}

export interface SpringProjectContext {
  isSpringBoot: boolean;
  bootVersion?: string;
  hasWebMvc: boolean;
  hasWebFlux: boolean;
  hasDataJpa: boolean;
  hasSecurity: boolean;
  hasActuator: boolean;
  hasAi: boolean;
  installedArtifacts: Set<string>;
  declaredBoms: Set<string>;
}

export interface RankedSpringStarter {
  starter: SpringStarter;
  installed: boolean;
  recommendedReason?: string;
  warningReason?: string;
  score: number;
}

interface InitializrMetadataResponse {
  bootVersion?: {
    default?: string;
    values?: { id: string; name: string }[];
  };
  dependencies?: {
    values?: {
      name: string;
      values: {
        id: string;
        name: string;
        description?: string;
        versionRange?: string;
      }[];
    }[];
  };
}

interface InitializrDependenciesResponse {
  bootVersion?: string;
  dependencies?: Record<
    string,
    {
      groupId: string;
      artifactId: string;
      scope?: string;
      bom?: string;
    }
  >;
  boms?: Record<
    string,
    {
      groupId: string;
      artifactId: string;
      version: string;
    }
  >;
}

const starterCache = new Map<string, SpringStarter[]>();
let cachedDefaultBootVersion: string | undefined;
const REQUEST_TIMEOUT_MS = 8000;

export function analyzeSpringProjectContext(
  buildScriptText: string,
  catalogText = "",
): SpringProjectContext {
  const combined = `${buildScriptText}\n${catalogText}`;

  const isSpringBoot =
    /org\.springframework\.boot/.test(combined) ||
    /spring-boot-starter/.test(combined);

  // Detect Spring Boot version from plugin declaration, BOM, or TOML
  let bootVersion: string | undefined;
  const pluginVerMatch = buildScriptText.match(
    /org\.springframework\.boot['"]\s*\)?\s*version\s*\(?\s*['"]([0-9]+\.[0-9]+\.[0-9A-Za-z.-]+)['"]/,
  );
  if (pluginVerMatch) {
    bootVersion = pluginVerMatch[1];
  } else {
    const bomVerMatch = combined.match(
      /spring-boot-(?:dependencies|starter-parent):([0-9]+\.[0-9]+\.[0-9A-Za-z.-]+)/,
    );
    if (bomVerMatch) {
      bootVersion = bomVerMatch[1];
    } else if (catalogText) {
      const tomlVerMatch = catalogText.match(
        /(?:spring[-_]?boot)\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9A-Za-z.-]+)['"]/i,
      );
      if (tomlVerMatch) {
        bootVersion = tomlVerMatch[1];
      }
    }
  }

  const installedArtifacts = new Set<string>();
  const coordRegex = /['"]([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)(?::[^'"]+)?['"]/g;
  let m: RegExpExecArray | null;
  while ((m = coordRegex.exec(combined)) !== null) {
    installedArtifacts.add(`${m[1]}:${m[2]}`);
    installedArtifacts.add(m[2]);
  }

  // Also detect Version Catalog accessors like libs.spring.boot.starter.web
  const accessorRegex = /\blibs\.([a-zA-Z0-9_.]+)\b/g;
  while ((m = accessorRegex.exec(buildScriptText)) !== null) {
    installedArtifacts.add(m[1].replace(/\./g, "-"));
  }

  const declaredBoms = new Set<string>();
  const bomRegex = /(?:platform|enforcedPlatform|mavenBom)\s*\(?\s*['"]([^'"]+)['"]/g;
  while ((m = bomRegex.exec(buildScriptText)) !== null) {
    declaredBoms.add(m[1]);
  }

  const lowerCombined = combined.toLowerCase();
  const hasWebMvc =
    lowerCombined.includes("spring-boot-starter-web") &&
    !lowerCombined.includes("spring-boot-starter-webflux")
      ? true
      : lowerCombined.includes("spring-boot-starter-webmvc") ||
        /\bspring\.boot\.starter\.web\b/.test(lowerCombined);
  const hasWebFlux = lowerCombined.includes("spring-boot-starter-webflux");
  const hasDataJpa = lowerCombined.includes("spring-boot-starter-data-jpa");
  const hasSecurity = lowerCombined.includes("spring-boot-starter-security");
  const hasActuator = lowerCombined.includes("spring-boot-starter-actuator");
  const hasAi = lowerCombined.includes("spring-ai-");

  return {
    isSpringBoot,
    bootVersion,
    hasWebMvc,
    hasWebFlux,
    hasDataJpa,
    hasSecurity,
    hasActuator,
    hasAi,
    installedArtifacts,
    declaredBoms,
  };
}

export function mapScopeToGradleConfiguration(
  scope: SpringStarter["scope"],
): string {
  switch (scope) {
    case "runtime":
      return "runtimeOnly";
    case "test":
      return "testImplementation";
    case "annotationProcessor":
      return "annotationProcessor";
    case "providedRuntime":
      return "providedRuntime";
    default:
      return "implementation";
  }
}

export function adaptStarterForContext(
  starter: SpringStarter,
  ctx: SpringProjectContext,
): SpringStarter {
  const id = starter.id.toLowerCase();
  const artifact = starter.artifactId;

  if (id === "spring-ai-mcp-server") {
    if (ctx.hasWebMvc) {
      if (artifact === "spring-ai-starter-mcp-server") {
        return { ...starter, artifactId: "spring-ai-starter-mcp-server-webmvc" };
      }
      if (artifact === "spring-ai-mcp-server-spring-boot-starter") {
        return {
          ...starter,
          artifactId: "spring-ai-mcp-server-webmvc-spring-boot-starter",
        };
      }
    } else if (ctx.hasWebFlux) {
      if (artifact === "spring-ai-starter-mcp-server") {
        return { ...starter, artifactId: "spring-ai-starter-mcp-server-webflux" };
      }
      if (artifact === "spring-ai-mcp-server-spring-boot-starter") {
        return {
          ...starter,
          artifactId: "spring-ai-mcp-server-webflux-spring-boot-starter",
        };
      }
    }
  }

  if (id === "spring-ai-mcp-client" && ctx.hasWebFlux) {
    if (artifact === "spring-ai-starter-mcp-client") {
      return { ...starter, artifactId: "spring-ai-starter-mcp-client-webflux" };
    }
    if (artifact === "spring-ai-mcp-client-spring-boot-starter") {
      return {
        ...starter,
        artifactId: "spring-ai-mcp-client-webflux-spring-boot-starter",
      };
    }
  }

  return starter;
}

export function scoreAndSortStarters(
  starters: SpringStarter[],
  ctx: SpringProjectContext,
): RankedSpringStarter[] {
  return starters
    .map((rawStarter) => {
      const starter = adaptStarterForContext(rawStarter, ctx);
      let score = 0;
      let recommendedReason: string | undefined;
      let warningReason: string | undefined;

      const id = starter.id.toLowerCase();
      const artifact = starter.artifactId.toLowerCase();
      const installed =
        ctx.installedArtifacts.has(`${starter.groupId}:${starter.artifactId}`) ||
        ctx.installedArtifacts.has(starter.artifactId) ||
        ctx.installedArtifacts.has(rawStarter.artifactId);

      if (installed) {
        score -= 200;
      }

      // Context-aware Web MVC intelligence
      if (ctx.hasWebMvc) {
        // Server-side starters make sense in a Spring Web app; demote CLI / client-only tools
        if (id.includes("mcp-server") || artifact.includes("mcp-server")) {
          score += 120;
          recommendedReason = `Adapted for Spring Web MVC (${starter.artifactId})`;
        } else if (id.includes("mcp-client") || artifact.includes("mcp-client")) {
          score -= 40;
        }
        if (id === "spring-shell" || artifact.includes("spring-shell")) {
          score -= 80;
          warningReason = "CLI starter (Spring Web is already active)";
        }
        if (id === "webflux") {
          score -= 100;
          warningReason = "Reactive stack conflicts with Spring Web (MVC)";
        }
        if (
          id === "validation" ||
          id === "actuator" ||
          id === "security" ||
          id === "oauth2-resource-server" ||
          id === "websocket" ||
          id === "graphql"
        ) {
          score += 60;
          if (!recommendedReason) {
            recommendedReason = "Complements Spring Web";
          }
        }
      }

      // Context-aware WebFlux intelligence
      if (ctx.hasWebFlux) {
        if (id === "web") {
          score -= 100;
          warningReason = "Servlet MVC conflicts with WebFlux";
        }
        if (id.includes("mcp-server")) {
          score += 110;
          recommendedReason = `Adapted for Spring WebFlux (${starter.artifactId})`;
        }
        if (id === "data-r2dbc") {
          score += 75;
          recommendedReason = "Reactive database access for WebFlux";
        }
      }

      // Context-aware Data JPA intelligence
      if (ctx.hasDataJpa) {
        if (
          id === "postgresql" ||
          id === "mysql" ||
          id === "h2" ||
          id === "mariadb" ||
          id === "flyway" ||
          id === "liquibase" ||
          id === "validation"
        ) {
          score += 80;
          if (!recommendedReason) {
            recommendedReason = "Complements Spring Data JPA";
          }
        }
      }

      // Context-aware AI intelligence
      if (ctx.hasAi && starter.groupName.toLowerCase() === "ai") {
        score += 50;
      }

      // Core popular starters slight baseline boost
      if (
        ["web", "data-jpa", "security", "actuator", "validation", "lombok", "devtools"].includes(
          id,
        )
      ) {
        score += 25;
      }

      return {
        starter,
        installed,
        recommendedReason,
        warningReason,
        score,
      };
    })
    .sort((a, b) => b.score - a.score || a.starter.name.localeCompare(b.starter.name));
}

export async function fetchSpringStarters(
  requestedBootVersion?: string,
): Promise<{ bootVersion: string; starters: SpringStarter[] }> {
  const cacheKey = requestedBootVersion ?? "default";
  const cached = starterCache.get(cacheKey);
  if (cached && cachedDefaultBootVersion) {
    return {
      bootVersion: requestedBootVersion ?? cachedDefaultBootVersion,
      starters: cached,
    };
  }

  const headers = {
    Accept: "application/vnd.initializr.v2.2+json",
    "User-Agent": "Gradle-DSL-Assistant-VSCode/1.0.0",
  };

  // 1. Fetch client metadata (groups, names, descriptions, default bootVersion)
  const metaRes = await fetch("https://start.spring.io/metadata/client", {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!metaRes.ok) {
    throw new Error(`Spring Initializr metadata failed with HTTP ${metaRes.status}.`);
  }
  const meta = (await metaRes.json()) as InitializrMetadataResponse;

  // Pick a stable non-SNAPSHOT default boot version if none specified
  const stableBootVersion =
    requestedBootVersion ??
    meta.bootVersion?.values?.find((v) => !v.id.includes("SNAPSHOT"))?.id ??
    meta.bootVersion?.default ??
    "3.4.3";
  cachedDefaultBootVersion = stableBootVersion;

  // 2. Fetch exact dependency coordinates & BOMs for the target Boot version
  const depsUrl = new URL("https://start.spring.io/dependencies");
  depsUrl.searchParams.set("bootVersion", stableBootVersion);
  const depsRes = await fetch(depsUrl, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Gradle-DSL-Assistant-VSCode/1.0.0",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!depsRes.ok) {
    throw new Error(`Spring Initializr dependencies failed with HTTP ${depsRes.status}.`);
  }
  const depsPayload = (await depsRes.json()) as InitializrDependenciesResponse;
  const coordsMap = depsPayload.dependencies ?? {};
  const bomsMap = depsPayload.boms ?? {};

  const starters: SpringStarter[] = [];
  for (const group of meta.dependencies?.values ?? []) {
    for (const item of group.values) {
      const coord = coordsMap[item.id];
      if (!coord) {
        continue;
      }
      const bomInfo = coord.bom ? bomsMap[coord.bom] : undefined;
      starters.push({
        id: item.id,
        name: item.name,
        description: item.description ?? "",
        groupName: group.name,
        groupId: coord.groupId,
        artifactId: coord.artifactId,
        scope: normalizeScope(coord.scope),
        ...(bomInfo && coord.bom
          ? {
              bom: {
                id: coord.bom,
                groupId: bomInfo.groupId,
                artifactId: bomInfo.artifactId,
                version: bomInfo.version,
              },
            }
          : {}),
        compatibilityRange: item.versionRange,
      });
    }
  }

  starterCache.set(cacheKey, starters);
  return {
    bootVersion: depsPayload.bootVersion ?? stableBootVersion,
    starters,
  };
}

export function getContextStackStarterIds(ctx: SpringProjectContext): string[] {
  const ids: string[] = [];
  if (ctx.hasWebMvc) ids.push("web");
  if (ctx.hasWebFlux) ids.push("webflux");
  if (ctx.hasDataJpa) ids.push("data-jpa");
  if (ctx.hasSecurity) ids.push("security");
  if (ctx.hasActuator) ids.push("actuator");
  return ids;
}

export async function resolveInitializrDependenciesForStack(
  bootVersion: string,
  selectedIds: string[],
  ctx: SpringProjectContext,
): Promise<{
  dependencies: { configuration: string; groupId: string; artifactId: string }[];
  boms: { groupId: string; artifactId: string; version: string }[];
} | undefined> {
  if (selectedIds.length === 0) {
    return undefined;
  }

  const stackIds = getContextStackStarterIds(ctx);
  const allIds = [...new Set([...stackIds, ...selectedIds])];

  const fetchBuildScript = async (ids: string[]): Promise<string> => {
    const url = new URL("https://start.spring.io/build.gradle");
    url.searchParams.set("type", "gradle-project");
    url.searchParams.set("bootVersion", bootVersion);
    url.searchParams.set("dependencies", ids.join(","));
    const res = await fetch(url, {
      headers: { "User-Agent": "Gradle-DSL-Assistant-VSCode/1.0.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.text();
  };

  try {
    // Compare full stack+selected build.gradle against baseline stack build.gradle
    const [fullScript, baseScript] = await Promise.all([
      fetchBuildScript(allIds),
      stackIds.length > 0 ? fetchBuildScript(stackIds) : Promise.resolve(""),
    ]);

    const baseCoords = new Set<string>(extractGradleCoords(baseScript).map((d) => `${d.configuration}:${d.groupId}:${d.artifactId}`));
    const fullCoords = extractGradleCoords(fullScript);
    const newDependencies = fullCoords.filter(
      (d) =>
        !baseCoords.has(`${d.configuration}:${d.groupId}:${d.artifactId}`) &&
        !ctx.installedArtifacts.has(`${d.groupId}:${d.artifactId}`) &&
        d.artifactId !== "junit-platform-launcher",
    );

    const boms = extractGradleBoms(fullScript).filter(
      (b) => !Array.from(ctx.declaredBoms).some((decl) => decl.startsWith(`${b.groupId}:${b.artifactId}`)),
    );

    if (newDependencies.length === 0) {
      return undefined;
    }

    return { dependencies: newDependencies, boms };
  } catch {
    return undefined;
  }
}

function extractGradleCoords(
  script: string,
): { configuration: string; groupId: string; artifactId: string }[] {
  const results: { configuration: string; groupId: string; artifactId: string }[] = [];
  const regex = /^\s*(implementation|api|runtimeOnly|compileOnly|testImplementation|testRuntimeOnly|annotationProcessor)\s+['"]([^'":\s]+):([^'":\s]+)(?::[^'"]+)?['"]/gm;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(script)) !== null) {
    results.push({
      configuration: m[1],
      groupId: m[2],
      artifactId: m[3],
    });
  }
  return results;
}

function extractGradleBoms(
  script: string,
): { groupId: string; artifactId: string; version: string }[] {
  const extVars = new Map<string, string>();
  const extRegex = /set\(\s*['"]([A-Za-z0-9_]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = extRegex.exec(script)) !== null) {
    extVars.set(m[1], m[2]);
  }

  const boms: { groupId: string; artifactId: string; version: string }[] = [];
  const bomRegex = /mavenBom\s+['"]([^'":\s]+):([^'":\s]+):([^'"]+)['"]/g;
  while ((m = bomRegex.exec(script)) !== null) {
    let version = m[3];
    const varMatch = version.match(/^\$\{([A-Za-z0-9_]+)\}$/);
    if (varMatch && extVars.has(varMatch[1])) {
      version = extVars.get(varMatch[1])!;
    }
    boms.push({ groupId: m[1], artifactId: m[2], version });
  }
  return boms;
}

function normalizeScope(scope?: string): SpringStarter["scope"] {
  switch (scope) {
    case "runtime":
      return "runtime";
    case "test":
      return "test";
    case "annotationProcessor":
      return "annotationProcessor";
    case "providedRuntime":
      return "providedRuntime";
    default:
      return "compile";
  }
}
