"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { GitBranch, Search, Loader2, RefreshCw } from "lucide-react";

interface Repository {
  id: string;
  name: string;
  fullName: string;
  isSelected: boolean;
}

export default function RepositoriesPage() {
  const searchParams = useSearchParams();
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  const fetchRepositories = async () => {
    try {
      const res = await fetch("/api/github/repositories");
      if (res.ok) {
        const data = await res.json();
        setRepositories(data.repositories || []);
      }
    } catch (error) {
      console.error("Failed to fetch repos:", error);
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchRepositories();
    if (searchParams.get("connected") === "true") {
      setMessage({ type: "success", text: "GitHub 연동이 완료되었습니다." });
    }
  }, [searchParams]);

  const handleSync = async () => {
    setSyncing(true);
    setMessage({ type: "", text: "" });
    await fetchRepositories();
    setMessage({ type: "success", text: "레포지토리 목록을 동기화했습니다." });
  };

  const toggleSelect = (id: string) => {
    setRepositories(repositories.map(repo => 
      repo.id === id ? { ...repo, isSelected: !repo.isSelected } : repo
    ));
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage({ type: "", text: "" });
    try {
      const selectedIds = repositories.filter(r => r.isSelected).map(r => r.id);
      const res = await fetch("/api/repositories/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryIds: selectedIds })
      });
      
      if (res.ok) {
        setMessage({ type: "success", text: "선택한 레포지토리가 저장되었습니다." });
      } else {
        setMessage({ type: "error", text: "저장에 실패했습니다." });
      }
    } catch {
      setMessage({ type: "error", text: "오류가 발생했습니다." });
    } finally {
      setSaving(false);
    }
  };

  const filteredRepos = repositories.filter(repo => 
    repo.fullName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fade-in max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">레포지토리 관리</h1>
        <p className="text-gray-500 mt-1">
          리포트 생성에 사용할 레포지토리를 선택하세요. 선택된 레포지토리의 데이터만 수집됩니다.
        </p>
      </div>

      {message.text && (
        <div className={`p-4 rounded-lg text-sm border ${message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {message.text}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex-1">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input 
                placeholder="레포지토리 검색..." 
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleSync} disabled={syncing || loading}>
              <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
              목록 동기화
            </Button>
            <Button onClick={handleSave} disabled={saving || loading}>
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              변경사항 저장
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-4" />
              레포지토리를 불러오는 중...
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <GitBranch className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p>레포지토리가 없습니다.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[60vh] overflow-y-auto">
              {filteredRepos.map((repo) => (
                <div 
                  key={repo.id} 
                  className={`flex items-center p-4 hover:bg-gray-50 transition-colors cursor-pointer ${repo.isSelected ? 'bg-blue-50/30' : ''}`}
                  onClick={() => toggleSelect(repo.id)}
                >
                  <div className="flex items-center h-5 mr-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      id={`repo-${repo.id}`} 
                      checked={repo.isSelected}
                      onCheckedChange={() => toggleSelect(repo.id)}
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${repo.isSelected ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                      <GitBranch className="w-4 h-4" />
                    </div>
                    <div>
                      <label htmlFor={`repo-${repo.id}`} className="text-sm font-medium text-gray-900 cursor-pointer">
                        {repo.fullName}
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
