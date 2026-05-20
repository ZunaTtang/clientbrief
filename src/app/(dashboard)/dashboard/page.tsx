"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  PlusCircle,
  GitBranch,
  FileBarChart,
  CheckCircle2,
  AlertCircle,
  Send,
  Clock,
  ArrowRight,
} from "lucide-react";
import { statusLabel, statusColor, formatDateRange } from "@/lib/utils";

interface OrgData {
  organization: {
    id: string;
    name: string;
    githubInstallations: { id: string; githubAccountName: string }[];
    repositories: { id: string; name: string; fullName: string }[];
  } | null;
}

interface ReportItem {
  id: string;
  title: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  repository?: { name: string } | null;
}

export default function DashboardPage() {
  const router = useRouter();
  const [orgData, setOrgData] = useState<OrgData | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        const [orgRes, reportsRes] = await Promise.all([
          fetch("/api/organizations"),
          fetch("/api/reports?limit=5"),
        ]);

        if (orgRes.ok) {
          const data = await orgRes.json();
          setOrgData(data);
          if (!data.organization) {
            router.push("/onboarding");
            return;
          }
        }

        if (reportsRes.ok) {
          const data = await reportsRes.json();
          setReports(data.reports || []);
        }
      } catch (error) {
        console.error("Dashboard fetch error:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm text-gray-500">대시보드 로딩 중...</p>
        </div>
      </div>
    );
  }

  const org = orgData?.organization;
  const githubConnected = org?.githubInstallations && org.githubInstallations.length > 0;
  const selectedRepos = org?.repositories || [];

  const stats = {
    total: reports.length,
    draft: reports.filter((r) => r.status === "draft").length,
    sent: reports.filter((r) => r.status === "sent").length,
    approved: reports.filter((r) => r.status === "approved").length,
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">대시보드</h1>
          <p className="text-gray-500 mt-1">
            {org?.name && <span className="font-medium text-gray-700">{org.name}</span>}
            {org?.name && " · "}
            개발 리포트를 생성하고 관리하세요
          </p>
        </div>
        <Link href="/reports/new">
          <Button size="lg" className="gap-2">
            <PlusCircle className="w-5 h-5" />
            새 리포트 생성
          </Button>
        </Link>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="hover:shadow-lg transition-shadow">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">전체 리포트</p>
                <p className="text-3xl font-bold text-gray-900 mt-1">{stats.total}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center">
                <FileBarChart className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-lg transition-shadow">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">초안</p>
                <p className="text-3xl font-bold text-amber-600 mt-1">{stats.draft}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center">
                <Clock className="w-6 h-6 text-amber-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-lg transition-shadow">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">승인됨</p>
                <p className="text-3xl font-bold text-blue-600 mt-1">{stats.approved}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-lg transition-shadow">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">발송 완료</p>
                <p className="text-3xl font-bold text-emerald-600 mt-1">{stats.sent}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center">
                <Send className="w-6 h-6 text-emerald-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Reports */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">최근 리포트</CardTitle>
                <CardDescription>최근 생성된 리포트 목록</CardDescription>
              </div>
              <Link href="/reports">
                <Button variant="ghost" size="sm" className="gap-1">
                  전체 보기 <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {reports.length === 0 ? (
                <div className="text-center py-12">
                  <FileBarChart className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">아직 생성된 리포트가 없습니다.</p>
                  <Link href="/reports/new">
                    <Button variant="outline" className="mt-4 gap-2">
                      <PlusCircle className="w-4 h-4" />
                      첫 리포트 만들기
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {reports.map((report) => (
                    <Link
                      key={report.id}
                      href={`/reports/${report.id}`}
                      className="flex items-center justify-between p-4 rounded-lg border border-gray-100 hover:border-blue-200 hover:bg-blue-50/30 transition-all group"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate group-hover:text-blue-700">
                          {report.title}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          {formatDateRange(report.periodStart, report.periodEnd)}
                          {report.repository && ` · ${report.repository.name}`}
                        </p>
                      </div>
                      <Badge className={statusColor(report.status)}>
                        {statusLabel(report.status)}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Quick Status */}
        <div className="space-y-6">
          {/* GitHub Status */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">GitHub 연결</CardTitle>
            </CardHeader>
            <CardContent>
              {githubConnected ? (
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">연결됨</p>
                    <p className="text-xs text-gray-500">
                      {org?.githubInstallations[0]?.githubAccountName}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center">
                      <AlertCircle className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">미연결</p>
                      <p className="text-xs text-gray-500">GitHub를 연결해주세요</p>
                    </div>
                  </div>
                  <Link href="/settings">
                    <Button variant="outline" size="sm" className="w-full gap-2">
                      <GitBranch className="w-4 h-4" />
                      GitHub 연결하기
                    </Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Selected Repos */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-lg">선택된 레포지토리</CardTitle>
              <Link href="/repositories">
                <Button variant="ghost" size="sm">관리</Button>
              </Link>
            </CardHeader>
            <CardContent>
              {selectedRepos.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-4">
                  선택된 레포지토리가 없습니다.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedRepos.slice(0, 5).map((repo) => (
                    <div
                      key={repo.id}
                      className="flex items-center gap-2 p-2 rounded-md bg-gray-50"
                    >
                      <GitBranch className="w-4 h-4 text-gray-400" />
                      <span className="text-sm text-gray-700 truncate">{repo.fullName}</span>
                    </div>
                  ))}
                  {selectedRepos.length > 5 && (
                    <p className="text-xs text-gray-400 text-center">
                      +{selectedRepos.length - 5}개 더
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
