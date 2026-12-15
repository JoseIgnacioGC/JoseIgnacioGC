import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { arc, pie, type PieArcDatum } from "d3-shape";

interface GraphQlLanguageEdge {
  size: number;
  node: {
    name: string;
  };
}

interface GraphQlRepoNode {
  nameWithOwner: string;
  isFork: boolean;
  isEmpty: boolean;
  stargazerCount: number;
  languages: {
    edges: GraphQlLanguageEdge[];
  };
}

interface GraphQlRepoConnection {
  pageInfo: {
    hasNextPage: boolean;
    endCursor: string | null;
  };
  nodes: GraphQlRepoNode[];
}

interface ViewerMetaResponse {
  data?: {
    viewer: {
      login: string;
      createdAt: string;
      organizations: {
        nodes: Array<{ login: string }>;
      };
    };
  };
  errors?: Array<{ message: string }>;
}

interface UserMetaResponse {
  data?: {
    user: {
      login: string;
      createdAt: string;
    } | null;
  };
  errors?: Array<{ message: string }>;
}

interface UserReposResponse {
  data?: {
    user: {
      repositories: GraphQlRepoConnection;
    } | null;
  };
  errors?: Array<{ message: string }>;
}

interface ViewerReposResponse {
  data?: {
    viewer: {
      repositories: GraphQlRepoConnection;
    };
  };
  errors?: Array<{ message: string }>;
}

interface OrgReposResponse {
  data?: {
    organization: {
      repositories: GraphQlRepoConnection;
    } | null;
  };
  errors?: Array<{ message: string }>;
}

interface YearContribResponse {
  data?: {
    user: {
      contributionsCollection: {
        totalCommitContributions: number;
        totalPullRequestContributions: number;
        totalIssueContributions: number;
        restrictedContributionsCount: number;
      };
    } | null;
  };
  errors?: Array<{ message: string }>;
}

interface CalendarResponse {
  data?: {
    user: {
      contributionsCollection: {
        contributionCalendar: {
          totalContributions: number;
          weeks: Array<{
            contributionDays: Array<{
              contributionCount: number;
              date: string;
            }>;
          }>;
        };
      };
    } | null;
  };
  errors?: Array<{ message: string }>;
}

interface ColorPair {
  light: string;
  dark: string;
}

interface LanguageStat {
  name: string;
  bytes: number;
  percentage: number;
  repos: number;
  colorLight: string;
  colorDark: string;
}

interface ProfileStats {
  username: string;
  updatedAt: string;
  totalCommits: number;
  totalPrs: number;
  totalIssues: number;
  totalStars: number;
  totalRepos: number;
  activeOrgs: string[];
  lastYearContributions: number;
  weeklyTotals: number[];
  totalBytes: number;
  languages: LanguageStat[];
}

interface ThemeTokens {
  bg: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
}

const TARGET_USERNAME = process.env.GITHUB_USERNAME ?? "JoseIgnacioGC";

const KNOWN_ORGS: readonly string[] = [
  "College-Homework-Repos",
  "Proyecto-sala-de-estudio",
  "Unnamed-Team",
  "busca-tunido",
  "busca-tunido-requisitos",
  "editnovel",
];

const EXCLUDED_LANGUAGES: ReadonlySet<string> = new Set([
  "Just",
  "Dockerfile",
  "Makefile",
  "Mako",
  "EJS",
  "Procfile",
  "Batchfile",
]);

const MERGED_LANGUAGES: Readonly<Record<string, string>> = {
  SCSS: "CSS",
  Sass: "CSS",
};

const PALETTE: Readonly<Record<string, ColorPair>> = {
  TypeScript: { light: "#1d5fd6", dark: "#4e92ff" },
  Rust: { light: "#cf3510", dark: "#ff542b" },
  Python: { light: "#b57c08", dark: "#eab038" },
  JavaScript: { light: "#0f766e", dark: "#2dd4bf" },
  CSS: { light: "#475569", dark: "#94a3b8" },
  Go: { light: "#0369a1", dark: "#38bdf8" },
  HTML: { light: "#9a3412", dark: "#fb923c" },
  C: { light: "#3f6212", dark: "#a3e635" },
  "C++": { light: "#15803d", dark: "#4ade80" },
  SQL: { light: "#0e7490", dark: "#22d3ee" },
  Other: { light: "#6b7280", dark: "#71717a" },
};

const FALLBACK_COLORS: readonly ColorPair[] = [
  { light: "#0f766e", dark: "#2dd4bf" },
  { light: "#0369a1", dark: "#38bdf8" },
  { light: "#3f6212", dark: "#a3e635" },
  { light: "#9a3412", dark: "#fb923c" },
  { light: "#475569", dark: "#94a3b8" },
];

const THEMES: Readonly<Record<"dark" | "light", ThemeTokens>> = {
  dark: {
    bg: "#1e2023",
    surface: "#25282c",
    border: "#2e3238",
    ink: "#eff0f1",
    muted: "#a1a6af",
    accent: "#ff542b",
    accentSoft: "#3a2520",
  },
  light: {
    bg: "#faf9f7",
    surface: "#e6e4df",
    border: "#d1cfc8",
    ink: "#161719",
    muted: "#52555b",
    accent: "#cf3510",
    accentSoft: "#f3dfd9",
  },
};

const SANS_FONT = "'Urbanist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO_FONT = "'DM Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

function getColorPair(name: string, index: number): ColorPair {
  const mapped = PALETTE[name];
  if (mapped) return mapped;
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length]!;
}

function resolveToken(): string {
  const envToken = process.env.GH_STATS_TOKEN ?? process.env.GITHUB_TOKEN;
  if (envToken && envToken.trim().length > 0) {
    return envToken.trim();
  }
  const proc = Bun.spawnSync(["gh", "auth", "token"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode === 0) {
    const token = new TextDecoder().decode(proc.stdout).trim();
    if (token.length > 0) return token;
  }
  throw new Error("No GitHub token found. Set GH_STATS_TOKEN or GITHUB_TOKEN, or sign in with gh.");
}

async function queryGraphQl<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "joseignaciogc-profile-cards",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL HTTP ${response.status}: ${await response.text()}`);
  }

  return (await response.json()) as T;
}

async function fetchPersonalRepos(token: string, login: string, useViewer: boolean): Promise<GraphQlRepoNode[]> {
  const repos: GraphQlRepoNode[] = [];
  let cursor: string | null = null;

  if (useViewer) {
    const query = `
      query($cursor: String) {
        viewer {
          repositories(first: 100, after: $cursor, ownerAffiliations: [OWNER], isFork: false) {
            pageInfo { hasNextPage endCursor }
            nodes {
              nameWithOwner
              isFork
              isEmpty
              stargazerCount
              languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
                edges { size node { name } }
              }
            }
          }
        }
      }
    `;
    while (true) {
      const res: ViewerReposResponse = await queryGraphQl<ViewerReposResponse>(token, query, { cursor });
      if (res.errors && res.errors.length > 0) break;
      const conn = res.data?.viewer.repositories;
      if (!conn) break;
      repos.push(...conn.nodes);
      if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
      cursor = conn.pageInfo.endCursor;
    }
    return repos;
  }

  const query = `
    query($login: String!, $cursor: String) {
      user(login: $login) {
        repositories(first: 100, after: $cursor, ownerAffiliations: [OWNER], isFork: false) {
          pageInfo { hasNextPage endCursor }
          nodes {
            nameWithOwner
            isFork
            isEmpty
            stargazerCount
            languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name } }
            }
          }
        }
      }
    }
  `;

  while (true) {
    const res: UserReposResponse = await queryGraphQl<UserReposResponse>(token, query, { login, cursor });
    if (res.errors && res.errors.length > 0) break;
    const conn = res.data?.user?.repositories;
    if (!conn) break;
    repos.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
    cursor = conn.pageInfo.endCursor;
  }

  return repos;
}

async function fetchOrgRepos(token: string, org: string): Promise<GraphQlRepoNode[]> {
  const repos: GraphQlRepoNode[] = [];
  let cursor: string | null = null;

  const query = `
    query($org: String!, $cursor: String) {
      organization(login: $org) {
        repositories(first: 100, after: $cursor, isFork: false) {
          pageInfo { hasNextPage endCursor }
          nodes {
            nameWithOwner
            isFork
            isEmpty
            stargazerCount
            languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name } }
            }
          }
        }
      }
    }
  `;

  while (true) {
    const res: OrgReposResponse = await queryGraphQl<OrgReposResponse>(token, query, { org, cursor });
    if (res.errors && res.errors.length > 0) return repos;
    const conn = res.data?.organization?.repositories;
    if (!conn) break;
    repos.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
    cursor = conn.pageInfo.endCursor;
  }

  return repos;
}

async function fetchProfileStats(token: string): Promise<ProfileStats> {
  let username = TARGET_USERNAME;
  let createdAt = "2021-01-01T00:00:00Z";
  let useViewer = false;
  const orgSet = new Set<string>(KNOWN_ORGS);

  const viewerRes = await queryGraphQl<ViewerMetaResponse>(
    token,
    `
      query {
        viewer {
          login
          createdAt
          organizations(first: 50) {
            nodes { login }
          }
        }
      }
    `,
  ).catch(() => null);

  if (viewerRes?.data?.viewer?.login && viewerRes.data.viewer.login.toLowerCase() === TARGET_USERNAME.toLowerCase()) {
    username = viewerRes.data.viewer.login;
    createdAt = viewerRes.data.viewer.createdAt;
    useViewer = true;
    for (const org of viewerRes.data.viewer.organizations.nodes) {
      orgSet.add(org.login);
    }
  } else {
    const userRes = await queryGraphQl<UserMetaResponse>(
      token,
      `
        query($login: String!) {
          user(login: $login) {
            login
            createdAt
          }
        }
      `,
      { login: TARGET_USERNAME },
    );
    if (userRes.data?.user) {
      username = userRes.data.user.login;
      createdAt = userRes.data.user.createdAt;
    }
  }

  const repoMap = new Map<string, GraphQlRepoNode>();
  const personalRepos = await fetchPersonalRepos(token, username, useViewer);
  for (const repo of personalRepos) {
    if (!repo.isFork && !repo.isEmpty) {
      repoMap.set(repo.nameWithOwner, repo);
    }
  }

  const activeOrgs: string[] = [];
  for (const org of [...orgSet].sort()) {
    const orgRepos = await fetchOrgRepos(token, org);
    let contributed = false;
    for (const repo of orgRepos) {
      if (!repo.isFork && !repo.isEmpty) {
        repoMap.set(repo.nameWithOwner, repo);
        contributed = true;
      }
    }
    if (contributed) {
      activeOrgs.push(org);
    }
  }

  const totals = new Map<string, { bytes: number; repos: Set<string> }>();
  const countedRepos = new Set<string>();
  let totalStars = 0;

  for (const repo of repoMap.values()) {
    totalStars += repo.stargazerCount;
    for (const edge of repo.languages.edges) {
      const rawLang = edge.node.name;
      if (EXCLUDED_LANGUAGES.has(rawLang) || edge.size <= 0) continue;
      const lang = MERGED_LANGUAGES[rawLang] ?? rawLang;
      countedRepos.add(repo.nameWithOwner);
      const entry = totals.get(lang) ?? { bytes: 0, repos: new Set<string>() };
      entry.bytes += edge.size;
      entry.repos.add(repo.nameWithOwner);
      totals.set(lang, entry);
    }
  }

  const sorted = [...totals.entries()].sort((a, b) => b[1].bytes - a[1].bytes);
  const totalBytes = sorted.reduce((acc, [, v]) => acc + v.bytes, 0);

  const languages: LanguageStat[] = [];
  let otherBytes = 0;
  const otherRepos = new Set<string>();

  for (let i = 0; i < sorted.length; i += 1) {
    const [name, stat] = sorted[i]!;
    const rawPct = (stat.bytes / totalBytes) * 100;
    if (languages.length < 6 && rawPct >= 0.4) {
      const colors = getColorPair(name, i);
      languages.push({
        name,
        bytes: stat.bytes,
        percentage: Number(rawPct.toFixed(1)),
        repos: stat.repos.size,
        colorLight: colors.light,
        colorDark: colors.dark,
      });
    } else {
      otherBytes += stat.bytes;
      for (const r of stat.repos) {
        otherRepos.add(r);
      }
    }
  }

  if (otherBytes > 0) {
    const otherPct = Number(((otherBytes / totalBytes) * 100).toFixed(1));
    if (otherPct >= 0.3) {
      const otherColors = getColorPair("Other", languages.length);
      languages.push({
        name: "Other",
        bytes: otherBytes,
        percentage: otherPct,
        repos: otherRepos.size,
        colorLight: otherColors.light,
        colorDark: otherColors.dark,
      });
    }
  }

  const sumPct = Number(languages.reduce((acc, item) => acc + item.percentage, 0).toFixed(1));
  if (languages.length > 0 && sumPct !== 100) {
    languages[0]!.percentage = Number((languages[0]!.percentage + (100 - sumPct)).toFixed(1));
  }

  const startYear = new Date(createdAt).getUTCFullYear();
  const currentYear = new Date().getUTCFullYear();
  let totalCommits = 0;
  let totalPrs = 0;
  let totalIssues = 0;

  for (let year = startYear; year <= currentYear; year += 1) {
    const from = `${year}-01-01T00:00:00Z`;
    const to = `${year}-12-31T23:59:59Z`;
    const res = await queryGraphQl<YearContribResponse>(
      token,
      `
        query($login: String!, $from: DateTime!, $to: DateTime!) {
          user(login: $login) {
            contributionsCollection(from: $from, to: $to) {
              totalCommitContributions
              totalPullRequestContributions
              totalIssueContributions
              restrictedContributionsCount
            }
          }
        }
      `,
      { login: username, from, to },
    );
    const col = res.data?.user?.contributionsCollection;
    if (col) {
      totalCommits += col.totalCommitContributions + col.restrictedContributionsCount;
      totalPrs += col.totalPullRequestContributions;
      totalIssues += col.totalIssueContributions;
    }
  }

  const calRes = await queryGraphQl<CalendarResponse>(
    token,
    `
      query($login: String!) {
        user(login: $login) {
          contributionsCollection {
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  contributionCount
                  date
                }
              }
            }
          }
        }
      }
    `,
    { login: username },
  );

  const calendar = calRes.data?.user?.contributionsCollection.contributionCalendar;
  const lastYearContributions = calendar?.totalContributions ?? 0;
  const weeklyTotals = (calendar?.weeks ?? [])
    .slice(-52)
    .map((week) => week.contributionDays.reduce((acc, day) => acc + day.contributionCount, 0));

  return {
    username,
    updatedAt: new Date().toISOString().slice(0, 10),
    totalCommits,
    totalPrs,
    totalIssues,
    totalStars,
    totalRepos: countedRepos.size,
    activeOrgs,
    lastYearContributions,
    weeklyTotals,
    totalBytes,
    languages,
  };
}

function renderStatsCard(stats: ProfileStats, mode: "dark" | "light"): string {
  const t = THEMES[mode];
  const width = 820;
  const height = 228;

  const metrics: Array<{ label: string; value: string; accent?: boolean }> = [
    { label: "ALL-TIME COMMITS", value: formatNumber(stats.totalCommits), accent: true },
    { label: "REPOSITORIES", value: String(stats.totalRepos) },
    { label: "ORGANIZATIONS", value: String(stats.activeOrgs.length) },
    { label: "PULL REQUESTS", value: String(stats.totalPrs) },
    { label: "ISSUES", value: String(stats.totalIssues) },
  ];

  const colLeft = 28;
  const colWidth = (width - colLeft * 2) / metrics.length;

  const metricNodes = metrics
    .map((m, idx) => {
      const x = colLeft + idx * colWidth;
      const divider =
        idx > 0
          ? `<line x1="${x.toFixed(1)}" y1="64" x2="${x.toFixed(1)}" y2="122" stroke="${t.border}" stroke-width="1" />`
          : "";
      const textX = idx === 0 ? x : x + 18;
      return `
        ${divider}
        <text x="${textX.toFixed(1)}" y="96" font-family="${MONO_FONT}" font-size="28" font-weight="600" fill="${m.accent ? t.accent : t.ink}">${escapeXml(m.value)}</text>
        <text x="${textX.toFixed(1)}" y="116" font-family="${MONO_FONT}" font-size="10" letter-spacing="0.08em" fill="${t.muted}">${escapeXml(m.label)}</text>
      `;
    })
    .join("");

  const maxWeek = Math.max(1, ...stats.weeklyTotals);
  const chartX = 28;
  const chartW = width - 56;
  const chartBaseY = 198;
  const chartMaxH = 38;
  const barCount = Math.max(1, stats.weeklyTotals.length);
  const slotW = chartW / barCount;
  const barW = Math.max(4, slotW - 4);

  const bars = stats.weeklyTotals
    .map((count, idx) => {
      const ratio = count / maxWeek;
      const h = count === 0 ? 3 : Math.max(5, Math.round(ratio * chartMaxH));
      const x = chartX + idx * slotW + (slotW - barW) / 2;
      const y = chartBaseY - h;
      const fill = count === 0 ? t.surface : t.accent;
      const opacity = count === 0 ? "1" : (0.35 + ratio * 0.65).toFixed(2);
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h}" rx="1.5" fill="${fill}" fill-opacity="${opacity}" />`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub engineering telemetry for @${escapeXml(stats.username)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="4" fill="${t.bg}" stroke="${t.border}" />
  <circle cx="34" cy="30" r="3.5" fill="${t.accent}" />
  <text x="46" y="34" font-family="${MONO_FONT}" font-size="13" font-weight="600" fill="${t.ink}">GitHub Telemetry</text>
  <text x="${width - 28}" y="34" text-anchor="end" font-family="${MONO_FONT}" font-size="12" fill="${t.muted}">@${escapeXml(stats.username)} · ${stats.totalRepos} repos · ${stats.activeOrgs.length} orgs</text>
  <line x1="28" y1="48" x2="${width - 28}" y2="48" stroke="${t.border}" stroke-width="1" />
  ${metricNodes}
  <line x1="28" y1="138" x2="${width - 28}" y2="138" stroke="${t.border}" stroke-width="1" />
  <text x="28" y="154" font-family="${MONO_FONT}" font-size="10" letter-spacing="0.08em" fill="${t.muted}">52-WEEK ACTIVITY CADENCE</text>
  <text x="${width - 28}" y="154" text-anchor="end" font-family="${MONO_FONT}" font-size="11" fill="${t.muted}">${formatNumber(stats.lastYearContributions)} contributions · last 12m</text>
  ${bars}
</svg>
`;
}

function renderLanguagesCard(stats: ProfileStats, mode: "dark" | "light"): string {
  const t = THEMES[mode];
  const width = 820;
  const height = 316;

  const cx = 148;
  const cy = 180;
  const outerRadius = 96;
  const innerRadius = 66;

  const pieGen = pie<LanguageStat>()
    .value((d) => d.percentage)
    .sort(null)
    .padAngle(0.026);
  const arcs = pieGen(stats.languages);

  const arcGen = arc<PieArcDatum<LanguageStat>>()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius)
    .cornerRadius(2.5);

  const slices = arcs
    .map((datum) => {
      const color = mode === "dark" ? datum.data.colorDark : datum.data.colorLight;
      const d = arcGen(datum) ?? "";
      return `<path d="${d}" fill="${color}" />`;
    })
    .join("");

  const legendStartX = 292;
  const legendStartY = 82;
  const colGap = 24;
  const colWidth = 238;
  const rowHeight = 54;

  const legendItems = stats.languages
    .map((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = legendStartX + col * (colWidth + colGap);
      const y = legendStartY + row * rowHeight;
      const color = mode === "dark" ? item.colorDark : item.colorLight;
      const repoLabel = item.repos === 1 ? "1 repo" : `${item.repos} repos`;
      const fillW = Math.max(4, Math.round((item.percentage / 100) * colWidth));

      return `
        <g transform="translate(${x}, ${y})">
          <rect x="0" y="3" width="9" height="9" rx="2" fill="${color}" />
          <text x="17" y="12" font-family="${SANS_FONT}" font-size="14" font-weight="600" fill="${t.ink}">${escapeXml(item.name)}</text>
          <text x="${colWidth - 54}" y="12" text-anchor="end" font-family="${MONO_FONT}" font-size="11" fill="${t.muted}">${escapeXml(repoLabel)}</text>
          <text x="${colWidth}" y="12" text-anchor="end" font-family="${MONO_FONT}" font-size="12" font-weight="600" fill="${t.ink}">${item.percentage.toFixed(1)}%</text>
          <rect x="0" y="23" width="${colWidth}" height="3.5" rx="1.75" fill="${t.surface}" />
          <rect x="0" y="23" width="${fillW}" height="3.5" rx="1.75" fill="${color}" />
        </g>
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Language distribution across ${stats.totalRepos} repositories for @${escapeXml(stats.username)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="4" fill="${t.bg}" stroke="${t.border}" />
  <text x="28" y="34" font-family="${MONO_FONT}" font-size="13" font-weight="600" fill="${t.ink}">Languages</text>
  <text x="${width - 28}" y="34" text-anchor="end" font-family="${MONO_FONT}" font-size="12" fill="${t.muted}">@${escapeXml(stats.username)} · ${stats.totalRepos} repos</text>
  <line x1="28" y1="48" x2="${width - 28}" y2="48" stroke="${t.border}" stroke-width="1" />
  <g transform="translate(${cx}, ${cy})">
    <circle r="${innerRadius - 7}" fill="none" stroke="${t.border}" stroke-width="1" stroke-dasharray="2 4" opacity="0.85" />
    ${slices}
    <text x="0" y="-4" text-anchor="middle" font-family="${MONO_FONT}" font-size="30" font-weight="600" fill="${t.ink}">${stats.totalRepos}</text>
    <text x="0" y="16" text-anchor="middle" font-family="${SANS_FONT}" font-size="12" font-weight="600" fill="${t.ink}">repos</text>
    <text x="0" y="32" text-anchor="middle" font-family="${MONO_FONT}" font-size="11" fill="${t.muted}">${stats.activeOrgs.length} orgs</text>
  </g>
  ${legendItems}
</svg>
`;
}

async function main(): Promise<void> {
  const token = resolveToken();
  const stats = await fetchProfileStats(token);
  const assetsDir = resolve(process.cwd(), "assets");
  mkdirSync(assetsDir, { recursive: true });

  writeFileSync(resolve(assetsDir, "stats-dark.svg"), renderStatsCard(stats, "dark"));
  writeFileSync(resolve(assetsDir, "stats-light.svg"), renderStatsCard(stats, "light"));
  writeFileSync(resolve(assetsDir, "languages-dark.svg"), renderLanguagesCard(stats, "dark"));
  writeFileSync(resolve(assetsDir, "languages-light.svg"), renderLanguagesCard(stats, "light"));
  writeFileSync(
    resolve(assetsDir, "github-languages.json"),
    `${JSON.stringify(
      {
        updatedAt: stats.updatedAt,
        username: stats.username,
        totalBytes: stats.totalBytes,
        totalRepos: stats.totalRepos,
        organizations: stats.activeOrgs,
        excludedLanguages: [...EXCLUDED_LANGUAGES].sort(),
        languages: stats.languages,
      },
      null,
      2,
    )}\n`,
  );

  console.log(
    `Generated profile cards for @${stats.username}: ${stats.totalCommits} commits, ${stats.totalRepos} repos across ${stats.activeOrgs.length} orgs (${stats.languages.map((l) => `${l.name} ${l.percentage}%`).join(", ")})`,
  );
}

await main();
