"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileText, Building2, GitBranch, CheckCircle2, ArrowRight, Loader2 } from "lucide-react";

type Step = "org" | "github" | "done";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("org");
  const [orgName, setOrgName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: orgName }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && data.organization) {
          // Already has org, skip to next step
          setStep("github");
          return;
        }
        setError(data.error || "조직 생성에 실패했습니다.");
        return;
      }

      setStep("github");
    } catch {
      setError("조직 생성 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleConnectGitHub = () => {
    // GitHub OAuth 연결 (Phase 2에서 구현)
    window.location.href = `/api/github/connect`;
  };

  const handleSkipGitHub = () => {
    setStep("done");
  };

  const handleGoToDashboard = () => {
    router.push("/dashboard");
  };

  const steps = [
    { key: "org", label: "조직 생성", icon: Building2 },
    { key: "github", label: "GitHub 연결", icon: GitBranch },
    { key: "done", label: "완료", icon: CheckCircle2 },
  ];

  const currentIdx = steps.findIndex((s) => s.key === step);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg animate-fade-in">
        {/* Logo */}
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center">
            <FileText className="w-6 h-6 text-white" />
          </div>
          <span className="text-xl font-bold text-gray-900">ClientBrief</span>
        </div>

        {/* Progress Steps */}
        <div className="flex items-center justify-center mb-8">
          {steps.map((s, i) => (
            <div key={s.key} className="flex items-center">
              <div className="flex flex-col items-center">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                    i <= currentIdx
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200 text-gray-400"
                  }`}
                >
                  <s.icon className="w-5 h-5" />
                </div>
                <span
                  className={`text-xs mt-1.5 ${
                    i <= currentIdx ? "text-blue-600 font-medium" : "text-gray-400"
                  }`}
                >
                  {s.label}
                </span>
              </div>
              {i < steps.length - 1 && (
                <div
                  className={`w-16 h-0.5 mx-2 mb-5 ${
                    i < currentIdx ? "bg-blue-600" : "bg-gray-200"
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Step Content */}
        {step === "org" && (
          <Card className="border-0 shadow-lg animate-slide-up">
            <CardHeader className="text-center">
              <CardTitle className="text-xl">조직 만들기</CardTitle>
              <CardDescription>
                팀 또는 회사 이름으로 조직을 생성하세요.
                <br />
                리포트는 조직 단위로 관리됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateOrg} className="space-y-4">
                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                    {error}
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="orgName">조직 이름</Label>
                  <Input
                    id="orgName"
                    placeholder="예: 우리 팀, ABC 스타트업"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full gap-2" size="lg" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      생성 중...
                    </>
                  ) : (
                    <>
                      조직 생성
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {step === "github" && (
          <Card className="border-0 shadow-lg animate-slide-up">
            <CardHeader className="text-center">
              <CardTitle className="text-xl">GitHub 연결</CardTitle>
              <CardDescription>
                GitHub 계정을 연결하면 PR, Issue 데이터를 읽어올 수 있습니다.
                <br />
                <span className="text-emerald-600 font-medium">읽기 전용 권한</span>만 사용합니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-4 rounded-lg bg-blue-50 border border-blue-100">
                <h4 className="text-sm font-medium text-blue-800 mb-2">연결 시 접근 가능한 데이터:</h4>
                <ul className="text-sm text-blue-700 space-y-1">
                  <li>• Pull Request (제목, 상태, 라벨, 리뷰)</li>
                  <li>• Issue (제목, 상태, 라벨, 코멘트)</li>
                  <li>• Repository 목록 (이름, URL)</li>
                </ul>
                <p className="text-xs text-blue-600 mt-2">
                  ※ 코드 내용, 커밋 diff는 접근하지 않습니다.
                </p>
              </div>
              <Button onClick={handleConnectGitHub} className="w-full gap-2" size="lg">
                <GitBranch className="w-5 h-5" />
                GitHub 연결하기
              </Button>
              <Button
                onClick={handleSkipGitHub}
                variant="ghost"
                className="w-full"
              >
                나중에 연결하기
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "done" && (
          <Card className="border-0 shadow-lg animate-slide-up">
            <CardHeader className="text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              </div>
              <CardTitle className="text-xl">설정 완료!</CardTitle>
              <CardDescription>
                이제 GitHub 데이터를 기반으로 주간 개발 리포트를 자동 생성할 수 있습니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={handleGoToDashboard}
                className="w-full gap-2"
                size="lg"
              >
                대시보드로 이동
                <ArrowRight className="w-4 h-4" />
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
