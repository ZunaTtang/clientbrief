"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  GitBranch,
  Building2,
  Trash2,
  Unlink,
  Loader2,
  AlertTriangle,
  Eye,
  ShieldCheck,
  Activity,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { useSession } from "next-auth/react";

type Visibility = "all" | "public" | "private";

interface OrgData {
  id: string;
  name: string;
  reportVisibility: Visibility;
  githubInstallations: { id: string; githubAccountName: string; createdAt: string }[];
}

interface TokenDiagnostics {
  login: string;
  publicRepos: number;
  privateReposVisible: number;
  organizations: { login: string; id: number }[];
  scopes: string[];
  rateLimit: {
    core: { remaining: number; limit: number };
    search: { remaining: number; limit: number };
  } | null;
}

const VISIBILITY_OPTIONS: { key: Visibility; label: string; description: string }[] = [
  { key: "all", label: "공개 + 비공개 모두", description: "토큰 권한 범위 내 모든 활동을 수집합니다." },
  { key: "public", label: "공개 레포만", description: "비공개 활동은 리포트에서 제외합니다." },
  { key: "private", label: "비공개 레포만", description: "공개 활동은 리포트에서 제외합니다." },
];

export default function SettingsPage() {
  const { data: session } = useSession();
  const [org, setOrg] = useState<OrgData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState<Visibility | null>(null);

  // 진단
  const [diag, setDiag] = useState<TokenDiagnostics | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const fetchOrg = useCallback(async () => {
    try {
      const res = await fetch("/api/organizations");
      if (res.ok) {
        const data = await res.json();
        setOrg(data.organization);
      }
    } catch (error) {
      console.error("Failed to fetch org", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrg();
  }, [fetchOrg]);

  const isConnected = !!(org?.githubInstallations && org.githubInstallations.length > 0);

  const loadDiagnostics = useCallback(async () => {
    if (!isConnected) return;
    setDiagLoading(true);
    setDiagError(null);
    try {
      const res = await fetch("/api/github/diagnostic");
      const data = await res.json();
      if (res.ok) {
        setDiag(data.diagnostics);
      } else {
        setDiagError(data.error || "진단 정보를 가져오는 데 실패했습니다.");
      }
    } catch {
      setDiagError("진단 정보 호출 중 오류가 발생했습니다.");
    } finally {
      setDiagLoading(false);
    }
  }, [isConnected]);

  useEffect(() => {
    if (isConnected && !diag) {
      loadDiagnostics();
    }
  }, [isConnected, diag, loadDiagnostics]);

  const handleDisconnectGitHub = async () => {
    if (!confirm("정말 GitHub 연결을 해제하시겠습니까? 데이터 수집이 중단됩니다.")) return;
    setDisconnecting(true);
    try {
      const res = await fetch("/api/settings/disconnect-github", { method: "POST" });
      if (res.ok) {
        alert("GitHub 연결이 해제되었습니다.");
        window.location.reload();
      } else {
        alert("연결 해제에 실패했습니다.");
      }
    } catch {
      alert("오류가 발생했습니다.");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleConnectGitHub = () => {
    window.location.href = `/api/github/connect`;
  };

  const handleChangeVisibility = async (next: Visibility) => {
    if (!org || org.reportVisibility === next) return;
    setSavingVisibility(next);
    try {
      const res = await fetch("/api/organizations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportVisibility: next }),
      });
      if (res.ok) {
        setOrg({ ...org, reportVisibility: next });
      } else {
        alert("설정 변경에 실패했습니다.");
      }
    } catch {
      alert("설정 변경 중 오류가 발생했습니다.");
    } finally {
      setSavingVisibility(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const githubAccount = isConnected ? org!.githubInstallations[0] : null;
  const currentVisibility: Visibility = org?.reportVisibility ?? "all";

  return (
    <div className="space-y-6 animate-fade-in max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">설정</h1>
        <p className="text-gray-500 mt-1">조직 및 계정 연동 설정을 관리합니다.</p>
      </div>

      {/* Organization Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-gray-500" />
            <CardTitle className="text-lg">조직 설정</CardTitle>
          </div>
          <CardDescription>현재 소속된 조직 정보입니다.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 max-w-md">
            <Label htmlFor="orgName">조직 이름</Label>
            <Input id="orgName" value={org?.name || ""} readOnly className="bg-gray-50" />
          </div>
          <div className="space-y-2 max-w-md">
            <Label htmlFor="ownerEmail">소유자</Label>
            <Input id="ownerEmail" value={session?.user?.email || ""} readOnly className="bg-gray-50" />
          </div>
        </CardContent>
      </Card>

      {/* Report Visibility */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Eye className="w-5 h-5 text-gray-500" />
            <CardTitle className="text-lg">리포트 수집 범위</CardTitle>
          </div>
          <CardDescription>
            &quot;내 GitHub 활동&quot; 리포트에서 어떤 가시성의 활동을 포함할지 선택합니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {VISIBILITY_OPTIONS.map((opt) => {
              const selected = currentVisibility === opt.key;
              const saving = savingVisibility === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleChangeVisibility(opt.key)}
                  disabled={saving}
                  className={`w-full flex items-start gap-3 p-4 border rounded-lg text-left transition-colors ${
                    selected ? "border-blue-600 bg-blue-50/50" : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <div
                    className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                      selected ? "border-blue-600" : "border-gray-300"
                    }`}
                  >
                    {selected && <div className="w-2 h-2 rounded-full bg-blue-600" />}
                  </div>
                  <div className="flex-1">
                    <div className={`font-medium ${selected ? "text-blue-900" : "text-gray-900"}`}>
                      {opt.label}
                    </div>
                    <div className="text-sm text-gray-500 mt-0.5">{opt.description}</div>
                  </div>
                  {saving && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-500 mt-3">
            ※ 비공개 활동을 가져오려면 GitHub OAuth에 <code className="px-1 bg-gray-100 rounded">repo</code> scope가 필요합니다 (현재 부여됨).
          </p>
        </CardContent>
      </Card>

      {/* GitHub Integration */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-gray-500" />
            <CardTitle className="text-lg">GitHub 연동</CardTitle>
          </div>
          <CardDescription>리포트 생성을 위한 GitHub 계정 연결을 관리합니다.</CardDescription>
        </CardHeader>
        <CardContent>
          {isConnected ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 border border-gray-200 rounded-lg gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span className="font-medium text-gray-900">연결됨</span>
                </div>
                <p className="text-sm text-gray-600">
                  계정: <span className="font-medium text-gray-900">{githubAccount?.githubAccountName}</span>
                </p>
              </div>
              <Button
                variant="destructive"
                onClick={handleDisconnectGitHub}
                disabled={disconnecting}
                className="gap-2"
              >
                {disconnecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlink className="w-4 h-4" />}
                연결 해제
              </Button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-amber-50 border border-amber-200 rounded-lg gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1 text-amber-800">
                  <AlertTriangle className="w-4 h-4" />
                  <span className="font-medium">연결되지 않음</span>
                </div>
                <p className="text-sm text-amber-700">데이터를 수집하려면 GitHub 계정을 연결해야 합니다.</p>
              </div>
              <Button onClick={handleConnectGitHub} className="gap-2">
                <GitBranch className="w-4 h-4" />
                GitHub 연결
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* GitHub Access Diagnostics */}
      {isConnected && (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-gray-500" />
                <CardTitle className="text-lg">GitHub 접근 진단</CardTitle>
              </div>
              <CardDescription className="mt-1">
                현재 토큰으로 볼 수 있는 범위입니다. 특정 조직 활동이 누락되면 여기서 확인할 수 있습니다.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadDiagnostics}
              disabled={diagLoading}
              className="gap-2"
            >
              {diagLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              새로고침
            </Button>
          </CardHeader>
          <CardContent>
            {diagError ? (
              <div className="p-3 rounded-md text-sm bg-red-50 text-red-700">{diagError}</div>
            ) : !diag ? (
              <div className="text-sm text-gray-500">정보를 불러오는 중...</div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Stat icon={<Activity className="w-4 h-4 text-blue-600" />} label="GitHub 로그인" value={diag.login} />
                  <Stat
                    icon={<GitBranch className="w-4 h-4 text-emerald-600" />}
                    label="공개 레포"
                    value={String(diag.publicRepos)}
                  />
                  <Stat
                    icon={<GitBranch className="w-4 h-4 text-amber-600" />}
                    label="접근 가능한 비공개 레포"
                    value={String(diag.privateReposVisible)}
                  />
                  <Stat
                    icon={<Building2 className="w-4 h-4 text-indigo-600" />}
                    label="접근 가능한 조직"
                    value={String(diag.organizations.length)}
                  />
                </div>

                <div>
                  <div className="text-sm font-medium text-gray-700 mb-2">OAuth scopes</div>
                  <div className="flex flex-wrap gap-1.5">
                    {diag.scopes.length === 0 ? (
                      <span className="text-xs text-gray-500">(scope 정보 없음)</span>
                    ) : (
                      diag.scopes.map((s) => (
                        <span key={s} className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                          {s}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-sm font-medium text-gray-700 mb-2">접근 가능한 조직</div>
                  {diag.organizations.length === 0 ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800 flex gap-2">
                      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <div>
                        토큰으로 보이는 조직이 없습니다. 특정 조직의 private repo 활동을 수집하려면 해당 조직 관리자에게{" "}
                        <strong>OAuth App approval</strong>을 요청해야 합니다.
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {diag.organizations.map((o) => (
                        <span
                          key={o.id}
                          className="inline-flex items-center gap-1.5 text-sm px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {o.login}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {diag.rateLimit && (
                  <div className="grid grid-cols-2 gap-3">
                    <RateLimit
                      label="GitHub API (core)"
                      remaining={diag.rateLimit.core.remaining}
                      limit={diag.rateLimit.core.limit}
                    />
                    <RateLimit
                      label="Search API"
                      remaining={diag.rateLimit.search.remaining}
                      limit={diag.rateLimit.search.limit}
                    />
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Danger Zone */}
      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="text-lg text-red-600">위험 구역</CardTitle>
          <CardDescription>데이터 삭제 및 계정 탈퇴 등의 복구할 수 없는 작업입니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 gap-2"
          >
            <Trash2 className="w-4 h-4" />
            모든 데이터 삭제 요청
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="p-3 rounded-lg border border-gray-200 bg-white">
      <div className="flex items-center gap-1.5 text-xs text-gray-500">
        {icon}
        <span>{label}</span>
      </div>
      <div className="mt-1 text-base font-semibold text-gray-900 truncate" title={value}>
        {value}
      </div>
    </div>
  );
}

function RateLimit({ label, remaining, limit }: { label: string; remaining: number; limit: number }) {
  const pct = limit > 0 ? Math.round((remaining / limit) * 100) : 0;
  const color = pct > 50 ? "bg-emerald-500" : pct > 20 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="p-3 rounded-lg border border-gray-200">
      <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
        <span>{label}</span>
        <span>
          {remaining} / {limit}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
