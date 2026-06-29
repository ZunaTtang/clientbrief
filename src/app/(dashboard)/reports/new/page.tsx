"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { GitBranch, Calendar, Loader2, Sparkles, RefreshCw, FileText, User2, FolderGit2 } from "lucide-react";
import { getDefaultPeriod, formatDateRange, toDateInputValue, daysBetween } from "@/lib/utils";

interface Repository {
  id: string;
  name: string;
  fullName: string;
}

interface OrgPayload {
  organization?: {
    repositories: Repository[];
    githubInstallations: { id: string; githubAccountName: string }[];
  } | null;
}

type Mode = "repository" | "user";
type CollectType = "author_pr" | "author_issue" | "commenter" | "reviewed_by" | "author_commit";
type PeriodPreset = "7" | "30" | "90" | "custom";

const PERIOD_PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: "7", label: "최근 7일" },
  { key: "30", label: "최근 30일" },
  { key: "90", label: "최근 90일" },
  { key: "custom", label: "사용자 지정" },
];

const COLLECT_OPTIONS: { key: CollectType; label: string; description: string }[] = [
  { key: "author_pr", label: "내가 만든 PR", description: "본인이 author인 Pull Request" },
  { key: "author_issue", label: "내가 만든 Issue", description: "본인이 author인 Issue" },
  { key: "commenter", label: "내가 코멘트한 항목", description: "본인이 코멘트한 PR/Issue" },
  { key: "reviewed_by", label: "내가 리뷰한 PR", description: "본인이 review한 PR" },
  {
    key: "author_commit",
    label: "내가 만든 commit",
    description: "PR을 안 거치고 직접 push한 작업도 포함 (repo 단위로 요약됨)",
  },
];

export default function NewReportPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("repository");

  // 공통 - 기간
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("7");
  const [customStart, setCustomStart] = useState<string>(toDateInputValue(getDefaultPeriod(7).start));
  const [customEnd, setCustomEnd] = useState<string>(toDateInputValue(getDefaultPeriod(7).end));

  const period = (() => {
    if (periodPreset === "custom") {
      const start = new Date(customStart);
      const end = new Date(customEnd);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    return getDefaultPeriod(parseInt(periodPreset, 10));
  })();
  const periodValid = period.start < period.end;

  const [syncing, setSyncing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [syncResult, setSyncResult] = useState<{ success: boolean; message: string } | null>(null);

  // repo 모드
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [loadingRepos, setLoadingRepos] = useState(true);

  // user 모드
  const [githubUsername, setGithubUsername] = useState<string>("");
  const [collectTypes, setCollectTypes] = useState<Record<CollectType, boolean>>({
    author_pr: true,
    author_issue: true,
    commenter: false,
    reviewed_by: false,
    author_commit: false,
  });

  useEffect(() => {
    async function fetchOrg() {
      try {
        const res = await fetch("/api/organizations");
        if (res.ok) {
          const data: OrgPayload = await res.json();
          const repos = data.organization?.repositories || [];
          setRepositories(repos);
          if (repos.length > 0) setSelectedRepoId(repos[0].id);
          const ghAccount = data.organization?.githubInstallations?.[0]?.githubAccountName ?? "";
          setGithubUsername(ghAccount);
        }
      } finally {
        setLoadingRepos(false);
      }
    }
    fetchOrg();
  }, []);

  const toggleCollect = (key: CollectType) => {
    setCollectTypes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSyncRepo = async () => {
    if (!selectedRepoId) return;
    setSyncing(true);
    setSyncResult(null);
    try {
      const days = daysBetween(period.start, period.end);
      const res = await fetch("/api/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId: selectedRepoId, days }),
      });
      const data = await res.json();
      setSyncResult({ success: res.ok, message: res.ok ? data.message : data.error || "동기화 실패" });
    } catch {
      setSyncResult({ success: false, message: "동기화 중 오류가 발생했습니다." });
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncUser = async () => {
    if (!githubUsername) return;
    const selected = (Object.keys(collectTypes) as CollectType[]).filter((k) => collectTypes[k]);
    if (selected.length === 0) {
      setSyncResult({ success: false, message: "수집할 항목을 한 개 이상 선택해주세요." });
      return;
    }
    setSyncing(true);
    setSyncResult(null);
    try {
      const days = daysBetween(period.start, period.end);
      const res = await fetch("/api/github/sync-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ types: selected, days, githubUsername }),
      });
      const data = await res.json();
      setSyncResult({ success: res.ok, message: res.ok ? data.message : data.error || "동기화 실패" });
    } catch {
      setSyncResult({ success: false, message: "동기화 중 오류가 발생했습니다." });
    } finally {
      setSyncing(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const endpoint = mode === "repository" ? "/api/reports/generate" : "/api/reports/generate-user";
      const body =
        mode === "repository"
          ? {
              repositoryId: selectedRepoId,
              periodStart: period.start.toISOString(),
              periodEnd: period.end.toISOString(),
            }
          : {
              githubUsername,
              periodStart: period.start.toISOString(),
              periodEnd: period.end.toISOString(),
              collectTypes: (Object.keys(collectTypes) as CollectType[]).filter((k) => collectTypes[k]),
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok && data.reportId) {
        router.push(`/reports/${data.reportId}`);
      } else {
        alert(data.error || "리포트 생성 실패");
        setGenerating(false);
      }
    } catch {
      alert("리포트 생성 중 오류가 발생했습니다.");
      setGenerating(false);
    }
  };

  if (loadingRepos) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const canSync =
    periodValid && (mode === "repository" ? !!selectedRepoId : !!githubUsername);
  const canGenerate =
    canSync &&
    !!syncResult?.success &&
    (mode === "repository" || Object.values(collectTypes).some(Boolean));

  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">새 리포트 생성</h1>
        <p className="text-gray-500 mt-1">
          GitHub 데이터를 기반으로 비개발자 친화적인 주간 리포트를 생성합니다.
        </p>
      </div>

      {/* Mode Toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">1. 리포트 종류</CardTitle>
          <CardDescription>레포 단위인지, 내 GitHub 계정 활동 기준인지 선택하세요.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode("repository")}
              className={`flex items-start gap-3 p-4 border rounded-lg text-left transition-colors ${
                mode === "repository" ? "border-blue-600 bg-blue-50/50" : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <FolderGit2 className={`w-5 h-5 mt-0.5 ${mode === "repository" ? "text-blue-600" : "text-gray-500"}`} />
              <div>
                <div className={`font-medium ${mode === "repository" ? "text-blue-900" : "text-gray-700"}`}>
                  레포지토리 단위
                </div>
                <div className="text-sm text-gray-500 mt-1">
                  특정 레포의 모든 PR/Issue를 한 리포트로 묶습니다.
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode("user")}
              className={`flex items-start gap-3 p-4 border rounded-lg text-left transition-colors ${
                mode === "user" ? "border-blue-600 bg-blue-50/50" : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <User2 className={`w-5 h-5 mt-0.5 ${mode === "user" ? "text-blue-600" : "text-gray-500"}`} />
              <div>
                <div className={`font-medium ${mode === "user" ? "text-blue-900" : "text-gray-700"}`}>
                  내 GitHub 활동
                </div>
                <div className="text-sm text-gray-500 mt-1">
                  여러 레포에 걸친 내 활동(PR, Issue, 리뷰, 코멘트)을 합쳐 리포트를 만듭니다.
                </div>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">2. 대상 설정</CardTitle>
          <CardDescription>리포트의 데이터 범위를 지정하세요.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {mode === "repository" ? (
            <div className="space-y-3">
              <Label>대상 레포지토리</Label>
              {repositories.length === 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">
                  선택된 레포지토리가 없습니다.{" "}
                  <a href="/repositories" className="underline font-medium">
                    레포지토리 관리
                  </a>
                  에서 먼저 선택해주세요.
                </div>
              ) : (
                <div className="grid gap-2">
                  {repositories.map((repo) => (
                    <label
                      key={repo.id}
                      className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                        selectedRepoId === repo.id ? "border-blue-600 bg-blue-50/50" : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="repository"
                        value={repo.id}
                        checked={selectedRepoId === repo.id}
                        onChange={(e) => setSelectedRepoId(e.target.value)}
                        className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-600"
                      />
                      <GitBranch className={`w-5 h-5 ${selectedRepoId === repo.id ? "text-blue-600" : "text-gray-500"}`} />
                      <span className={`font-medium ${selectedRepoId === repo.id ? "text-blue-900" : "text-gray-700"}`}>
                        {repo.fullName}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <Label htmlFor="githubUsername">GitHub 사용자명</Label>
                <Input
                  id="githubUsername"
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                  placeholder="octocat"
                />
                <p className="text-xs text-gray-500">
                  연결된 GitHub 계정명이 기본값입니다. 다른 사용자(팀원 등)로 변경할 수 있습니다.
                </p>
              </div>

              <div className="space-y-3">
                <Label>수집할 활동 종류</Label>
                <div className="grid gap-2">
                  {COLLECT_OPTIONS.map((opt) => (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                        collectTypes[opt.key] ? "border-blue-600 bg-blue-50/50" : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <Checkbox
                        checked={collectTypes[opt.key]}
                        onCheckedChange={() => toggleCollect(opt.key)}
                      />
                      <div>
                        <div className={`font-medium ${collectTypes[opt.key] ? "text-blue-900" : "text-gray-700"}`}>
                          {opt.label}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">{opt.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="space-y-3">
            <Label>리포트 기간</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PERIOD_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriodPreset(p.key)}
                  className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                    periodPreset === p.key
                      ? "border-blue-600 bg-blue-50 text-blue-700 font-medium"
                      : "border-gray-200 text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {periodPreset === "custom" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <Label htmlFor="customStart" className="text-xs text-gray-500">
                    시작일
                  </Label>
                  <Input
                    id="customStart"
                    type="date"
                    value={customStart}
                    max={customEnd}
                    onChange={(e) => setCustomStart(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="customEnd" className="text-xs text-gray-500">
                    종료일
                  </Label>
                  <Input
                    id="customEnd"
                    type="date"
                    value={customEnd}
                    min={customStart}
                    max={toDateInputValue(new Date())}
                    onChange={(e) => setCustomEnd(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg bg-gray-50">
              <Calendar className="w-5 h-5 text-gray-500" />
              <span className="text-gray-700 font-medium">
                {periodValid
                  ? `${formatDateRange(period.start, period.end)} (${daysBetween(period.start, period.end)}일)`
                  : "기간이 올바르지 않습니다"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sync + Generate */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">3. 데이터 수집 및 리포트 생성</CardTitle>
          <CardDescription>최신 GitHub 데이터를 가져온 후 AI 리포트를 생성합니다.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between p-4 bg-gray-50 border border-gray-200 rounded-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center">
                <RefreshCw className="w-5 h-5 text-gray-600" />
              </div>
              <div>
                <h4 className="font-medium text-gray-900">GitHub 데이터 가져오기</h4>
                <p className="text-sm text-gray-500">
                  {mode === "repository"
                    ? "선택한 레포의 최근 7일 PR/Issue를 수집합니다."
                    : "체크한 활동 종류만 GitHub Search API로 수집합니다."}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={mode === "repository" ? handleSyncRepo : handleSyncUser}
              disabled={!canSync || syncing || generating}
            >
              {syncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              데이터 수집
            </Button>
          </div>

          {syncResult && (
            <div
              className={`p-3 rounded-md text-sm ${
                syncResult.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}
            >
              {syncResult.message}
            </div>
          )}

          <div className="flex items-center justify-between p-4 bg-blue-50 border border-blue-100 rounded-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h4 className="font-medium text-blue-900">AI 리포트 생성</h4>
                <p className="text-sm text-blue-700">수집된 데이터를 바탕으로 비개발자용 리포트를 작성합니다.</p>
              </div>
            </div>
            <Button onClick={handleGenerate} disabled={!canGenerate || generating || syncing} className="gap-2">
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              리포트 생성하기
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
