"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { GitBranch, Building2, Trash2, Unlink, Loader2, AlertTriangle } from "lucide-react";
import { useSession } from "next-auth/react";

interface OrgData {
  id: string;
  name: string;
  githubInstallations: { id: string; githubAccountName: string; createdAt: string }[];
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const [org, setOrg] = useState<OrgData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    async function fetchOrg() {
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
    }
    fetchOrg();
  }, []);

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

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const isConnected = org?.githubInstallations && org.githubInstallations.length > 0;
  const githubAccount = isConnected ? org.githubInstallations[0] : null;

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
                <p className="text-sm text-amber-700">
                  데이터를 수집하려면 GitHub 계정을 연결해야 합니다.
                </p>
              </div>
              <Button onClick={handleConnectGitHub} className="gap-2">
                <GitBranch className="w-4 h-4" />
                GitHub 연결
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="text-lg text-red-600">위험 구역</CardTitle>
          <CardDescription>데이터 삭제 및 계정 탈퇴 등의 복구할 수 없는 작업입니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 gap-2">
            <Trash2 className="w-4 h-4" />
            모든 데이터 삭제 요청
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
