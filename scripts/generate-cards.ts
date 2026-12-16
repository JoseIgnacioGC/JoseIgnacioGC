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
  "Unnamed-Team",
  "busca-tunido",
  "editnovel",
];

const EXCLUDED_ORGS: ReadonlySet<string> = new Set([
  "College-Homework-Repos",
  "CrazyLoop-Games",
  "Proyecto-sala-de-estudio",
  "busca-tunido-requisitos",
]);

const EXCLUDED_LANGUAGES: ReadonlySet<string> = new Set([
  "Astro",
  "Batchfile",
  "CSS",
  "Dockerfile",
  "EJS",
  "HTML",
  "Just",
  "Less",
  "Makefile",
  "Mako",
  "Markdown",
  "Procfile",
  "SCSS",
  "Sass",
  "Shell",
  "TeX",
  "Typst",
]);

const MERGED_LANGUAGES: Readonly<Record<string, string>> = {};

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
    bg: "none",
    surface: "rgba(255, 255, 255, 0.08)",
    border: "rgba(255, 255, 255, 0.14)",
    ink: "#eff0f1",
    muted: "#9ca3af",
    accent: "#ff542b",
    accentSoft: "rgba(255, 84, 43, 0.14)",
  },
  light: {
    bg: "none",
    surface: "rgba(22, 23, 25, 0.08)",
    border: "rgba(22, 23, 25, 0.14)",
    ink: "#161719",
    muted: "#52555b",
    accent: "#cf3510",
    accentSoft: "rgba(207, 53, 16, 0.12)",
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
      if (!EXCLUDED_ORGS.has(org.login)) {
        orgSet.add(org.login);
      }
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

function formatCompact(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1)}k`;
  }
  return String(n);
}

function renderStatsCard(stats: ProfileStats, mode: "dark" | "light"): string {
  const t = THEMES[mode];
  const width = 420;
  const height = 204;

  const rows: Array<{ label: string; value: string; iconPath: string }> = [
    {
      label: "Total Stars:",
      value: String(stats.totalStars),
      iconPath:
        "M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25zm0 2.445L6.615 5.5a.75.75 0 01-.564.41l-3.097.45 2.24 2.184a.75.75 0 01.216.664l-.528 3.084 2.769-1.456a.75.75 0 01.698 0l2.77 1.456-.53-3.084a.75.75 0 01.216-.664l2.24-2.183-3.096-.45a.75.75 0 01-.564-.41L8 2.694v.001z",
    },
    {
      label: "Total Commits:",
      value: formatCompact(stats.totalCommits),
      iconPath:
        "M10.5 7.75a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zm1.43.75a4.002 4.002 0 01-7.86 0H.75a.75.75 0 110-1.5h3.32a4.001 4.001 0 017.86 0h3.32a.75.75 0 110 1.5h-3.32z",
    },
    {
      label: "Total PRs:",
      value: String(stats.totalPrs),
      iconPath:
        "M7.177 3.073L9.573.677A.25.25 0 0110 .854v4.792a.25.25 0 01-.427.177L7.177 3.427a.25.25 0 010-.354zM3.75 2.5a.75.75 0 100 1.5.75.75 0 000-1.5zm-2.25.75a2.25 2.25 0 113 2.122v5.256a2.251 2.251 0 11-1.5 0V5.372A2.25 2.25 0 011.5 3.25zM11 2.5h-1V4h1a1 1 0 011 1v5.628a2.251 2.251 0 101.5 0V5A2.5 2.5 0 0011 2.5zm1 10.25a.75.75 0 111.5 0 .75.75 0 01-1.5 0zM3.75 12a.75.75 0 100 1.5.75.75 0 000-1.5z",
    },
    {
      label: "Total Issues:",
      value: String(stats.totalIssues),
      iconPath:
        "M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM0 8a8 8 0 1116 0A8 8 0 010 8zm9 3a1 1 0 11-2 0 1 1 0 012 0zm-.25-6.25a.75.75 0 00-1.5 0v3.5a.75.75 0 001.5 0v-3.5z",
    },
    {
      label: "Contributed to:",
      value: String(stats.totalRepos),
      iconPath:
        "M2 2.5A2.5 2.5 0 014.5 0h8.75a.75.75 0 01.75.75v12.5a.75.75 0 01-.75.75h-2.5a.75.75 0 110-1.5h1.75v-2h-8a1 1 0 00-.714 1.7.75.75 0 01-1.072 1.05A2.495 2.495 0 012 11.5v-9zm10.5-1V9h-8c-.356 0-.694.074-1 .208V2.5a1 1 0 011-1h8zM5 12.25v3.25a.25.25 0 00.4.2l1.45-1.087a.25.25 0 01.3 0L8.6 15.7a.25.25 0 00.4-.2v-3.25a.25.25 0 00-.25-.25h-3.5a.25.25 0 00-.25.25z",
    },
  ];

  const rowNodes = rows
    .map((row, idx) => {
      const y = 60 + idx * 27;
      return `
        <g transform="translate(24, ${y})">
          <g fill="${t.accent}">
            <path fill-rule="evenodd" d="${row.iconPath}" />
          </g>
          <text x="26" y="13" font-family="${SANS_FONT}" font-size="14" font-weight="500" fill="${t.muted}">${escapeXml(row.label)}</text>
          <text x="210" y="13" text-anchor="end" font-family="${MONO_FONT}" font-size="14" font-weight="600" fill="${t.ink}">${escapeXml(row.value)}</text>
        </g>
      `;
    })
    .join("");

  const octocatPath =
    "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub stats for @${escapeXml(stats.username)}">
  <circle cx="29" cy="28" r="3.5" fill="${t.accent}" />
  <text x="41" y="33" font-family="${SANS_FONT}" font-size="18" font-weight="700" fill="${t.ink}">Stats</text>
  <line x1="24" y1="45" x2="${width - 24}" y2="45" stroke="${t.border}" stroke-width="1" />
  ${rowNodes}
  <g transform="translate(278, 66) scale(6.6)" fill="${t.ink}" fill-opacity="0.88">
    <path fill-rule="evenodd" d="${octocatPath}" />
  </g>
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
