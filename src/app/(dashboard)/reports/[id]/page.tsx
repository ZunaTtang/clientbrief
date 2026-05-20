"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Edit, Save, CheckCircle2, Send, Loader2, Link as LinkIcon } from "lucide-react";
import { statusLabel, statusColor, formatDateRange } from "@/lib/utils";

interface Report {
  id: string;
  title: string;
  status: string;
  contentMarkdown: string;
  periodStart: string;
  periodEnd: string;
  repository?: { name: string };
  reportSources: { id: string; sourceType: string; sourceUrl: string; label: string }[];
}

export default function ReportDetailPage() {
  const params = useParams();
  const router = useRouter();
  
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [saving, setSaving] = useState(false);
  
  // Email state
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [sending, setSending] = useState(false);

  const fetchReport = useCallback(async () => {
    try {
      const res = await fetch(`/api/reports/${params.id}`);
      if (res.ok) {
        const data = await res.json();
        setReport(data.report);
        setEditContent(data.report.contentMarkdown);
        setEditTitle(data.report.title);
      }
    } catch (error) {
      console.error("Failed to fetch report", error);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/reports/${report?.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, contentMarkdown: editContent }),
      });
      if (res.ok) {
        setReport(prev => prev ? { ...prev, title: editTitle, contentMarkdown: editContent } : null);
        setIsEditing(false);
      } else {
        alert("저장에 실패했습니다.");
      }
    } catch {
      alert("오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!confirm("리포트를 승인하시겠습니까? 승인 후에는 이메일 발송이 가능합니다.")) return;
    
    try {
      const res = await fetch(`/api/reports/${report?.id}/approve`, { method: "POST" });
      if (res.ok) {
        fetchReport();
      }
    } catch {
      alert("승인 중 오류가 발생했습니다.");
    }
  };

  const handleSend = async () => {
    if (!emailInput) {
      alert("수신자 이메일을 입력해주세요.");
      return;
    }
    
    setSending(true);
    const emails = emailInput.split(",").map(e => e.trim()).filter(e => e);
    
    try {
      const res = await fetch(`/api/reports/${report?.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipients: emails }),
      });
      
      const data = await res.json();
      if (res.ok) {
        alert(`${data.successCount}건의 이메일이 발송되었습니다.`);
        setShowEmailForm(false);
        fetchReport(); // Refresh status
      } else {
        alert(data.error || "발송 실패");
      }
    } catch {
      alert("이메일 발송 중 오류가 발생했습니다.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">리포트를 찾을 수 없습니다.</p>
        <Button variant="link" onClick={() => router.back()}>뒤로 가기</Button>
      </div>
    );
  }

  const isDraft = report.status === "draft";
  const isApproved = report.status === "approved" || report.status === "sent";

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl mx-auto pb-24">
      {/* Header Area */}
      <div className="flex items-center gap-4 text-gray-500 hover:text-gray-900 cursor-pointer w-fit transition-colors" onClick={() => router.back()}>
        <ArrowLeft className="w-4 h-4" />
        <span className="text-sm font-medium">목록으로</span>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          {isEditing ? (
            <Input 
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="text-xl font-bold w-full max-w-md h-10 border-blue-300 focus-visible:ring-blue-500"
            />
          ) : (
            <h1 className="text-2xl font-bold text-gray-900">{report.title}</h1>
          )}
          <div className="flex items-center gap-3 mt-2 text-sm text-gray-500">
            <Badge className={statusColor(report.status)}>{statusLabel(report.status)}</Badge>
            <span>•</span>
            <span>{formatDateRange(report.periodStart, report.periodEnd)}</span>
            {report.repository && (
              <>
                <span>•</span>
                <span>{report.repository.name}</span>
              </>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 w-full sm:w-auto">
          {isEditing ? (
            <>
              <Button variant="outline" onClick={() => setIsEditing(false)} disabled={saving}>취소</Button>
              <Button onClick={handleSave} disabled={saving} className="bg-blue-600">
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                저장
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setIsEditing(true)}>
                <Edit className="w-4 h-4 mr-2" />
                수정
              </Button>
              {isDraft && (
                <Button onClick={handleApprove} className="bg-emerald-600 hover:bg-emerald-700">
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  승인
                </Button>
              )}
              {isApproved && (
                <Button onClick={() => setShowEmailForm(!showEmailForm)} className="bg-blue-600 hover:bg-blue-700">
                  <Send className="w-4 h-4 mr-2" />
                  발송
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Email Send Form (Expandable) */}
      {showEmailForm && (
        <Card className="border-blue-200 bg-blue-50/30 animate-slide-up">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg text-blue-900">리포트 이메일 발송</CardTitle>
            <CardDescription>쉼표(,)로 구분하여 여러 수신자를 입력할 수 있습니다.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3">
              <div className="flex-1 space-y-1">
                <Label htmlFor="email" className="sr-only">수신자 이메일</Label>
                <Input 
                  id="email" 
                  placeholder="ceo@company.com, pm@client.com" 
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="bg-white border-blue-200 focus-visible:ring-blue-500"
                />
              </div>
              <Button onClick={handleSend} disabled={sending} className="bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap">
                {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                발송하기
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Content & Sources Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Report Content */}
        <div className="lg:col-span-3">
          <Card className="min-h-[500px] shadow-sm border-gray-200">
            <CardContent className="p-8">
              {isEditing ? (
                <Textarea 
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="min-h-[500px] font-mono text-sm leading-relaxed p-4 border-blue-200 focus-visible:ring-blue-500"
                  placeholder="마크다운 형식으로 작성하세요..."
                />
              ) : (
                <div className="report-content">
                  <ReactMarkdown>{report.contentMarkdown}</ReactMarkdown>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* References Sidebar */}
        <div className="lg:col-span-1 space-y-6 lg:sticky lg:top-8">
          <Card className="shadow-sm border-gray-200 bg-gray-50/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                <LinkIcon className="w-4 h-4 text-gray-500" />
                참고 데이터 소스
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-[600px] overflow-y-auto pr-2">
              {report.reportSources.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">연결된 소스가 없습니다.</p>
              ) : (
                <ul className="space-y-3">
                  {report.reportSources.map(source => (
                    <li key={source.id} className="text-xs">
                      <div className="flex items-start gap-2">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal bg-white whitespace-nowrap">
                          {source.sourceType === 'pull_request' ? 'PR' : source.sourceType === 'issue' ? 'Issue' : 'Comment'}
                        </Badge>
                        <a 
                          href={source.sourceUrl || "#"} 
                          target="_blank" 
                          rel="noreferrer"
                          className="text-gray-700 hover:text-blue-600 hover:underline leading-tight break-all"
                        >
                          {source.label || "링크 확인"}
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
