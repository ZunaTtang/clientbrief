"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { GitBranch, Calendar, Loader2, Sparkles, RefreshCw, FileText } from "lucide-react";
import { getDefaultPeriod, formatDateRange } from "@/lib/utils";

interface Repository {
  id: string;
  name: string;
  fullName: string;
}

export default function NewReportPage() {
  const router = useRouter();
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [period] = useState(getDefaultPeriod());
  
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [generating, setGenerating] = useState(false);
  
  const [syncResult, setSyncResult] = useState<{ success: boolean; message: string; count?: number } | null>(null);

  useEffect(() => {
    async function fetchRepos() {
      try {
        const res = await fetch("/api/organizations");
        if (res.ok) {
          const data = await res.json();
          const repos = data.organization?.repositories || [];
          setRepositories(repos);
          if (repos.length > 0) {
            setSelectedRepoId(repos[0].id);
          }
        }
      } catch (error) {
        console.error("Failed to fetch repos", error);
      } finally {
        setLoadingRepos(false);
      }
    }
    fetchRepos();
  }, []);

  const handleSyncData = async () => {
    if (!selectedRepoId) return;
    
    setSyncing(true);
    setSyncResult(null);
    
    try {
      const res = await fetch("/api/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId: selectedRepoId, days: 7 }),
      });
      
      const data = await res.json();
      
      if (res.ok) {
        setSyncResult({ success: true, message: data.message, count: data.syncedCount });
      } else {
        setSyncResult({ success: false, message: data.error || "동기화 실패" });
      }
    } catch {
      setSyncResult({ success: false, message: "동기화 중 오류가 발생했습니다." });
    } finally {
      setSyncing(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!selectedRepoId) return;
    
    setGenerating(true);
    
    try {
      const res = await fetch("/api/reports/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repositoryId: selectedRepoId,
          periodStart: period.start.toISOString(),
          periodEnd: period.end.toISOString(),
        }),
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

  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">새 리포트 생성</h1>
        <p className="text-gray-500 mt-1">
          GitHub 데이터를 기반으로 비개발자 친화적인 주간 리포트를 생성합니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">1. 기본 설정</CardTitle>
          <CardDescription>리포트를 생성할 대상과 기간을 확인하세요.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <Label>대상 레포지토리</Label>
            {repositories.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">
                선택된 레포지토리가 없습니다. <a href="/repositories" className="underline font-medium">레포지토리 관리</a>에서 먼저 선택해주세요.
              </div>
            ) : (
              <div className="grid gap-2">
                {repositories.map(repo => (
                  <label 
                    key={repo.id}
                    className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                      selectedRepoId === repo.id 
                        ? "border-blue-600 bg-blue-50/50" 
                        : "border-gray-200 hover:bg-gray-50"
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

          <div className="space-y-3">
            <Label>리포트 기간</Label>
            <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg bg-gray-50">
              <Calendar className="w-5 h-5 text-gray-500" />
              <span className="text-gray-700 font-medium">
                {formatDateRange(period.start, period.end)} (최근 7일)
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">2. 데이터 수집 및 리포트 생성</CardTitle>
          <CardDescription>최신 GitHub 데이터를 가져온 후 AI 리포트를 생성합니다.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between p-4 bg-gray-50 border border-gray-200 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-gray-600" />
                </div>
                <div>
                  <h4 className="font-medium text-gray-900">GitHub 데이터 가져오기</h4>
                  <p className="text-sm text-gray-500">최근 7일간의 PR, 이슈, 코멘트를 수집합니다.</p>
                </div>
              </div>
              <Button 
                variant="outline" 
                onClick={handleSyncData} 
                disabled={!selectedRepoId || syncing || generating}
              >
                {syncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                데이터 수집
              </Button>
            </div>
            
            {syncResult && (
              <div className={`p-3 rounded-md text-sm ${syncResult.success ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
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
              <Button 
                onClick={handleGenerateReport} 
                disabled={!selectedRepoId || generating || syncing || !syncResult?.success}
                className="gap-2"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                리포트 생성하기
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
