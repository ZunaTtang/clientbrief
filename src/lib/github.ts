export interface GitHubPR {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: string;
  html_url: string;
  user: { login: string } | null;
  labels: { name: string }[];
  assignees: { login: string }[];
  requested_reviewers: { login: string }[];
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  milestone: { title: string } | null;
}

export interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: string;
  html_url: string;
  user: { login: string } | null;
  labels: { name: string }[];
  assignees: { login: string }[];
  comments: number;
  created_at: string;
  updated_at: string;
  milestone: { title: string } | null;
  pull_request?: unknown; // Exists if it's a PR
}

export interface GitHubReview {
  id: number;
  user: { login: string } | null;
  state: string; // APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED, PENDING
  body: string | null;
  submitted_at: string;
  html_url: string;
  pull_request_url: string;
}

export interface GitHubComment {
  id: number;
  body: string;
  user: { login: string } | null;
  created_at: string;
  updated_at: string;
  html_url: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function githubFetch(url: string, token: string): Promise<any> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`GitHub API error: ${response.status} ${error}`);
  }

  return response.json();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function githubFetchAll(url: string, token: string): Promise<any[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let results: any[] = [];
  let page = 1;
  const perPage = 100;

  while (true) {
    const separator = url.includes("?") ? "&" : "?";
    const pagedUrl = `${url}${separator}per_page=${perPage}&page=${page}`;
    const data = await githubFetch(pagedUrl, token);
    
    if (!Array.isArray(data) || data.length === 0) break;
    results = results.concat(data);
    if (data.length < perPage) break;
    page++;
    if (page > 10) break; // Safety limit
  }

  return results;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchRepositories(token: string): Promise<any[]> {
  const repos = await githubFetchAll(
    "https://api.github.com/user/repos?sort=updated&direction=desc",
    token
  );
  return repos;
}

export async function fetchPullRequests(
  owner: string,
  repo: string,
  token: string,
  since: Date
): Promise<GitHubPR[]> {
  const prs = await githubFetchAll(
    `https://api.github.com/repos/${owner}/${repo}/pulls?state=all&sort=updated&direction=desc`,
    token
  );

  // Filter by date
  return prs.filter((pr: GitHubPR) => {
    const updatedAt = new Date(pr.updated_at);
    return updatedAt >= since;
  });
}

export async function fetchIssues(
  owner: string,
  repo: string,
  token: string,
  since: Date
): Promise<GitHubIssue[]> {
  const sinceStr = since.toISOString();
  const issues = await githubFetchAll(
    `https://api.github.com/repos/${owner}/${repo}/issues?state=all&sort=updated&direction=desc&since=${sinceStr}`,
    token
  );

  // Filter out PRs (GitHub API returns PRs in issues endpoint too)
  return issues.filter((issue: GitHubIssue) => !issue.pull_request);
}

export async function fetchPRReviews(
  owner: string,
  repo: string,
  prNumber: number,
  token: string
): Promise<GitHubReview[]> {
  return githubFetchAll(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/reviews`,
    token
  );
}

export async function fetchPRComments(
  owner: string,
  repo: string,
  prNumber: number,
  token: string
): Promise<GitHubComment[]> {
  return githubFetchAll(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/comments`,
    token
  );
}

export async function fetchIssueComments(
  owner: string,
  repo: string,
  issueNumber: number,
  token: string
): Promise<GitHubComment[]> {
  return githubFetchAll(
    `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
    token
  );
}

// ============ User-scoped (Search API) ============

export type UserActivityType =
  | "author_pr"
  | "author_issue"
  | "commenter"
  | "reviewed_by"
  | "author_commit";

export interface GitHubSearchItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: string;
  html_url: string;
  repository_url: string; // https://api.github.com/repos/{owner}/{repo}
  user: { login: string } | null;
  labels: { name: string }[];
  assignees: { login: string }[];
  comments: number;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  pull_request?: { merged_at?: string | null };
  milestone: { title: string } | null;
}

interface SearchResult {
  total_count: number;
  incomplete_results: boolean;
  items: GitHubSearchItem[];
}

const SEARCH_PER_PAGE = 100;
const SEARCH_MAX_PAGES = 5; // search API는 1000건 cap, 페이지당 100건이라 10페이지지만 레이트 리밋 보호

async function githubSearch(query: string, token: string): Promise<GitHubSearchItem[]> {
  const items: GitHubSearchItem[] = [];
  for (let page = 1; page <= SEARCH_MAX_PAGES; page++) {
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&per_page=${SEARCH_PER_PAGE}&page=${page}`;
    const data = (await githubFetch(url, token)) as SearchResult;
    if (!data.items?.length) break;
    items.push(...data.items);
    if (data.items.length < SEARCH_PER_PAGE) break;
  }
  return items;
}

function extractRepoFullName(item: GitHubSearchItem): string {
  // repository_url 형태: https://api.github.com/repos/{owner}/{name}
  const parts = item.repository_url.split("/repos/");
  return parts[1] ?? "";
}

function toIsoDay(d: Date): string {
  return d.toISOString().split("T")[0];
}

export interface UserActivityItem {
  externalId: string; // user-scoped 이벤트 고유 키
  type: "pull_request" | "issue";
  userRole: UserActivityType;
  repoFullName: string;
  number: number;
  title: string;
  body: string | null;
  state: string;
  url: string;
  author: string | null;
  labels: string[];
  assignees: string[];
  comments: number;
  createdAt: Date;
  updatedAt: Date;
  mergedAt: Date | null;
  milestone: string | null;
}

function toActivityItem(item: GitHubSearchItem, role: UserActivityType): UserActivityItem {
  const isPR = !!item.pull_request;
  const repoFullName = extractRepoFullName(item);
  return {
    externalId: `${role}-${isPR ? "pr" : "issue"}-${item.id}`,
    type: isPR ? "pull_request" : "issue",
    userRole: role,
    repoFullName,
    number: item.number,
    title: item.title,
    body: item.body,
    state: item.state,
    url: item.html_url,
    author: item.user?.login ?? null,
    labels: item.labels.map((l) => l.name),
    assignees: item.assignees.map((a) => a.login),
    comments: item.comments,
    createdAt: new Date(item.created_at),
    updatedAt: new Date(item.updated_at),
    mergedAt: item.pull_request?.merged_at ? new Date(item.pull_request.merged_at) : null,
    milestone: item.milestone?.title ?? null,
  };
}

export type Visibility = "all" | "public" | "private";

function visibilityQualifier(v: Visibility): string {
  if (v === "public") return " is:public";
  if (v === "private") return " is:private";
  return "";
}

export async function fetchUserActivity(
  token: string,
  login: string,
  since: Date,
  types: UserActivityType[],
  visibility: Visibility = "all"
): Promise<UserActivityItem[]> {
  const sinceStr = toIsoDay(since);
  const visFilter = visibilityQualifier(visibility);
  const all: UserActivityItem[] = [];

  for (const role of types) {
    let query: string;
    switch (role) {
      case "author_pr":
        query = `author:${login} type:pr updated:>=${sinceStr}${visFilter}`;
        break;
      case "author_issue":
        query = `author:${login} type:issue updated:>=${sinceStr}${visFilter}`;
        break;
      case "commenter":
        query = `commenter:${login} updated:>=${sinceStr}${visFilter}`;
        break;
      case "reviewed_by":
        query = `reviewed-by:${login} type:pr updated:>=${sinceStr}${visFilter}`;
        break;
      default:
        // author_commit 등 PR/Issue search로 처리하지 않는 role은 fetchUserCommits에서 별도 처리
        continue;
    }
    const items = await githubSearch(query, token);
    all.push(...items.map((i) => toActivityItem(i, role)));
  }

  return all;
}

// ============ Commit search ============

export interface UserCommitItem {
  externalId: string;
  type: "commit";
  userRole: "author_commit";
  repoFullName: string;
  sha: string;
  message: string;
  url: string;
  author: string | null;
  authoredAt: Date;
}

interface CommitSearchItem {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name?: string; email?: string; date: string };
  };
  author: { login?: string } | null;
  repository: { full_name: string; private?: boolean };
}

interface CommitSearchResult {
  total_count: number;
  items: CommitSearchItem[];
}

export async function fetchUserCommits(
  token: string,
  login: string,
  since: Date,
  visibility: Visibility = "all"
): Promise<UserCommitItem[]> {
  const sinceStr = toIsoDay(since);
  const visFilter = visibilityQualifier(visibility);
  const query = `author:${login} author-date:>=${sinceStr}${visFilter}`;
  const items: UserCommitItem[] = [];

  for (let page = 1; page <= SEARCH_MAX_PAGES; page++) {
    const url = `https://api.github.com/search/commits?q=${encodeURIComponent(query)}&per_page=${SEARCH_PER_PAGE}&page=${page}&sort=author-date&order=desc`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        // commit search는 cloak-preview 미디어 타입이 GA로 승격되었으나 호환을 위해 명시
        Accept: "application/vnd.github.cloak-preview+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`GitHub commit search error: ${res.status} ${err}`);
    }
    const data = (await res.json()) as CommitSearchResult;
    if (!data.items?.length) break;

    for (const c of data.items) {
      items.push({
        externalId: `commit-${c.sha}`,
        type: "commit",
        userRole: "author_commit",
        repoFullName: c.repository.full_name,
        sha: c.sha,
        message: c.commit.message,
        url: c.html_url,
        author: c.author?.login ?? null,
        authoredAt: new Date(c.commit.author.date),
      });
    }

    if (data.items.length < SEARCH_PER_PAGE) break;
  }

  return items;
}

// ============ Token diagnostics ============

export interface TokenDiagnostics {
  login: string;
  publicRepos: number;
  privateReposVisible: number;
  organizations: { login: string; id: number }[];
  scopes: string[];
  rateLimit: { core: { remaining: number; limit: number }; search: { remaining: number; limit: number } } | null;
}

async function countViaLastPage(url: string, token: string): Promise<number> {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}per_page=1`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (!res.ok) return 0;
  const link = res.headers.get("link") ?? "";
  const m = link.match(/page=(\d+)>; rel="last"/);
  if (m) return parseInt(m[1], 10);
  const data = await res.json();
  return Array.isArray(data) ? data.length : 0;
}

export async function fetchTokenDiagnostics(token: string): Promise<TokenDiagnostics> {
  // 1. /user
  const userRes = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const userJson = await userRes.json();
  const scopes = (userRes.headers.get("x-oauth-scopes") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // 2. private repo 카운트 (affiliation=collaborator 포함)
  const privateCount = await countViaLastPage(
    "https://api.github.com/user/repos?visibility=private&affiliation=owner,collaborator,organization_member",
    token
  );

  // 3. 조직
  const orgRes = await fetch("https://api.github.com/user/orgs?per_page=100", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const orgsRaw = await orgRes.json();
  const organizations = Array.isArray(orgsRaw)
    ? orgsRaw.map((o: { login: string; id: number }) => ({ login: o.login, id: o.id }))
    : [];

  // 4. rate limit
  let rateLimit: TokenDiagnostics["rateLimit"] = null;
  const rlRes = await fetch("https://api.github.com/rate_limit", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (rlRes.ok) {
    const rl = await rlRes.json();
    rateLimit = {
      core: { remaining: rl.resources.core.remaining, limit: rl.resources.core.limit },
      search: { remaining: rl.resources.search.remaining, limit: rl.resources.search.limit },
    };
  }

  return {
    login: userJson.login,
    publicRepos: userJson.public_repos ?? 0,
    privateReposVisible: privateCount,
    organizations,
    scopes,
    rateLimit,
  };
}

// Sensitive pattern filter
const SENSITIVE_PATTERNS = [
  /(?:api[_-]?key|apikey)\s*[:=]\s*\S+/gi,
  /(?:secret|token|password|passwd|pwd)\s*[:=]\s*\S+/gi,
  /(?:Bearer|Basic)\s+[A-Za-z0-9+/=]+/gi,
  /ghp_[A-Za-z0-9]+/g,
  /gho_[A-Za-z0-9]+/g,
  /github_pat_[A-Za-z0-9_]+/g,
  /sk-[A-Za-z0-9]+/g,
  /-----BEGIN (?:RSA )?PRIVATE KEY-----/g,
];

export function sanitizeText(text: string | null | undefined): string {
  if (!text) return "";
  let sanitized = text;
  for (const pattern of SENSITIVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}
