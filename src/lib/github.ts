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
