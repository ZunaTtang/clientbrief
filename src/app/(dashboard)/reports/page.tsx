"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileBarChart, Filter, Search, PlusCircle, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { statusLabel, statusColor, formatDateRange, formatDate } from "@/lib/utils";

interface Report {
  id: string;
  title: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  repository?: { name: string, fullName: string };
}

export default function ReportsArchivePage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => {
    async function fetchReports() {
      try {
        const url = statusFilter !== "all" 
          ? `/api/reports?status=${statusFilter}` 
          : "/api/reports";
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          setReports(data.reports || []);
        }
      } catch (error) {
        console.error("Failed to fetch reports", error);
      } finally {
        setLoading(false);
      }
    }
    fetchReports();
  }, [statusFilter]);

  const filteredReports = reports.filter(r => 
    r.title.toLowerCase().includes(search.toLowerCase()) ||
    r.repository?.fullName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">리포트 아카이브</h1>
          <p className="text-gray-500 mt-1">생성된 모든 개발 리포트를 관리하고 조회합니다.</p>
        </div>
        <Link href="/reports/new">
          <Button className="gap-2 w-full sm:w-auto">
            <PlusCircle className="w-4 h-4" />
            새 리포트 만들기
          </Button>
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input 
            placeholder="제목 또는 레포지토리 검색..." 
            className="pl-9 bg-gray-50/50"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-gray-400 ml-2" />
          <select 
            className="h-10 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all cursor-pointer"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">모든 상태</option>
            <option value="draft">초안 (Draft)</option>
            <option value="approved">승인됨 (Approved)</option>
            <option value="sent">발송 완료 (Sent)</option>
          </select>
        </div>
      </div>

      {/* Report List */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : filteredReports.length === 0 ? (
        <Card className="border-dashed border-2">
          <CardContent className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <FileBarChart className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-1">리포트가 없습니다</h3>
            <p className="text-gray-500 mb-6 max-w-md">
              {search || statusFilter !== "all" 
                ? "검색 조건에 맞는 리포트를 찾을 수 없습니다."
                : "아직 생성된 리포트가 없습니다. 새 리포트를 만들어 프로젝트의 진행 상황을 공유해보세요."}
            </p>
            {!(search || statusFilter !== "all") && (
              <Link href="/reports/new">
                <Button>첫 리포트 생성하기</Button>
              </Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filteredReports.map(report => (
            <Link key={report.id} href={`/reports/${report.id}`}>
              <Card className="hover:shadow-md transition-all hover:border-blue-200 group cursor-pointer">
                <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="text-lg font-semibold text-gray-900 group-hover:text-blue-700 transition-colors truncate">
                        {report.title}
                      </h3>
                      <Badge className={statusColor(report.status)}>{statusLabel(report.status)}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-500">
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
                        {report.repository?.fullName || "레포지토리 없음"}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
                        기간: {formatDateRange(report.periodStart, report.periodEnd)}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
                        생성일: {formatDate(report.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:block">
                    <span className="text-sm font-medium mr-2">상세 보기</span>
                    →
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
