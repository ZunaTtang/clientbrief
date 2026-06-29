import { NextRequest, NextResponse } from "next/server";
import { GitHubEvent } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { z } from "zod";

const generateUserSchema = z.object({
  githubUsername: z.string().min(1).max(80),
  periodStart: z.string(),
  periodEnd: z.string(),
  collectTypes: z.array(z.string()).optional(),
});

const MAX_EVENTS_FOR_LLM = 200;

const ROLE_LABEL: Record<string, string> = {
  author_pr: "내가 만든 PR",
  author_issue: "내가 만든 Issue",
  commenter: "내가 코멘트한 항목",
  reviewed_by: "내가 리뷰한 PR",
  author_commit: "내가 만든 commit",
};

export async function POST(request: NextRequest) {
  try {
    const { user, organization } = await requireOrganization();
    const body = await request.json();
    const { githubUsername, periodStart, periodEnd, collectTypes } =
      generateUserSchema.parse(body);

    const start = new Date(periodStart);
    const end = new Date(periodEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      return NextResponse.json({ error: "기간이 올바르지 않습니다." }, { status: 400 });
    }

    const events = await prisma.gitHubEvent.findMany({
      where: {
        organizationId: organization.id,
        githubUsername,
        updatedAtExternal: { gte: start, lte: end },
        ...(collectTypes?.length ? { userRole: { in: collectTypes } } : {}),
      },
      orderBy: { updatedAtExternal: "desc" },
      take: MAX_EVENTS_FOR_LLM,
    });

    if (events.length === 0) {
      return NextResponse.json(
        { error: "해당 기간에 수집된 활동 데이터가 없습니다." },
        { status: 400 }
      );
    }

    const nonCommitEvents = events.filter((e: GitHubEvent) => e.type !== "commit");
    const commitEvents = events.filter((e: GitHubEvent) => e.type === "commit");

    const llmEvents = nonCommitEvents.map((e: GitHubEvent) => ({
      role: e.userRole,
      roleLabel: e.userRole ? ROLE_LABEL[e.userRole] : null,
      type: e.type,
      repo: e.repoFullName,
      title: e.title,
      state: e.state,
      url: e.url,
      labels: e.labelsJson ? safeParseArray(e.labelsJson) : [],
      body: e.body ? e.body.substring(0, 300) + "..." : null,
      updatedAt: e.updatedAtExternal,
      mergedAt: e.mergedAt,
    }));

    // commit은 repo별로 요약 (LLM 토큰 절약 + 노이즈 감소)
    const commitsByRepo = new Map<string, GitHubEvent[]>();
    for (const c of commitEvents) {
      const key = c.repoFullName ?? "(unknown)";
      if (!commitsByRepo.has(key)) commitsByRepo.set(key, []);
      commitsByRepo.get(key)!.push(c);
    }

    const llmCommitSummaries = Array.from(commitsByRepo.entries()).map(([repo, list]) => {
      const sorted = list.sort(
        (a, b) => (b.updatedAtExternal?.getTime() ?? 0) - (a.updatedAtExternal?.getTime() ?? 0)
      );
      const sampleMessages = sorted.slice(0, 8).map((c) => c.title ?? "");
      const firstAt = sorted[sorted.length - 1]?.updatedAtExternal;
      const lastAt = sorted[0]?.updatedAtExternal;
      return {
        repo,
        commitCount: list.length,
        firstAt,
        lastAt,
        sampleMessages,
      };
    });

    const llmData = {
      events: llmEvents,
      commitsByRepo: llmCommitSummaries,
    };

    const systemPrompt = `너는 비개발자용 개발 진행 리포트를 작성하는 전문 PM 어시스턴트다.
너의 역할은 GitHub PR, Issue, Review, Comment 데이터를 읽고 고객사, 대표, PM이 이해하기 쉬운 주간 개발 리포트로 변환하는 것이다.
이번 리포트는 특정 개발자(${githubUsername})의 GitHub 계정 활동 기준이다.
여러 레포지토리에 걸친 활동이 포함될 수 있다. 레포지토리 이름은 명시해라.
코드 리뷰를 하지 마라.
개발자를 평가하지 마라.
근거 없는 내용을 만들어내지 마라.
기술 용어는 가능하면 쉬운 비즈니스/기능 중심 표현으로 바꿔라.
불확실한 내용은 명확히 불확실하다고 표현해라.
모든 주요 항목에는 가능한 경우 원본 PR 또는 Issue 링크를 포함해라.
민감 정보, 토큰, secret, password, API key, 내부 보안 정보는 절대 포함하지 마라.`;

    const startDate = start.toISOString().split("T")[0];
    const endDate = end.toISOString().split("T")[0];

    const userPrompt = `다음은 ${githubUsername}의 ${startDate}부터 ${endDate}까지 GitHub 활동 데이터다.

[events 배열]은 PR / Issue / Review / Comment 활동이며 각 항목의 role 의미:
- author_pr: 본인이 만든 PR
- author_issue: 본인이 만든 Issue
- commenter: 본인이 코멘트한 PR/Issue
- reviewed_by: 본인이 리뷰한 PR

[commitsByRepo 배열]은 repo 단위로 묶인 commit 통계다:
- repo: 레포지토리 전체 이름
- commitCount: 해당 기간 내 commit 총 개수
- firstAt / lastAt: 첫 / 마지막 commit 시각
- sampleMessages: 대표 commit 메시지 첫 줄 (최대 8개)

이 데이터를 바탕으로 비개발자용 주간 활동 리포트를 작성해라.
commit이 많은 repo는 "어떤 작업을 했는지" 메시지 패턴을 보고 한 줄로 요약해라 (예: "ytdlp-live-gui에 STT 관련 18 commit").

출력 형식:
Markdown으로 작성해라.
반드시 아래 섹션을 포함해라.

# ${githubUsername} 님의 주간 활동 리포트

기간: ${startDate} ~ ${endDate}

## 1. 이번 주 전체 요약
3~5문장으로 어떤 일을 했는지 요약해라. 어떤 레포지토리에서 어떤 종류의 활동이 많았는지 짚어줘라.

## 2. 완료한 작업
merged된 PR이나 closed된 Issue를 정리해라. 각 항목에는 레포지토리 이름과 링크를 포함해라.

## 3. 진행 중인 작업
아직 open 상태인 PR/Issue를 정리해라.

## 4. 코드 리뷰 활동
reviewed_by 역할로 참여한 PR을 정리해라. 어떤 종류의 리뷰였는지 톤만 간단히 짚어라.

## 5. 코멘트로 기여한 부분
commenter 역할로 참여한 항목을 간단히 정리해라.

## 6. Commit 활동 요약
commitsByRepo 데이터를 사용해 repo별 commit 흐름을 한 줄씩 정리해라. PR을 안 거치고 직접 push한 작업들이 여기 들어간다. 각 repo의 sampleMessages를 보고 어떤 주제의 작업이었는지 한 줄로 표현해라 (예: "ytdlp-live-gui (private, 18 commit) — STT 추출 기능 추가, 라이브 녹화 정리"). commitsByRepo가 비어 있으면 "이번 주 commit 활동은 없습니다." 라고 작성해라.

## 7. 지연/리스크
오래 열려 있는 PR, 막혀 있어 보이는 항목이 있으면 언급해라. 단정하지 말고 "가능성", "확인 필요" 형태로 표현해라.

## 8. 참고 PR / Issue
이번 리포트에 사용된 주요 PR/Issue 링크를 목록으로 정리해라.

GitHub 활동 데이터:
${JSON.stringify(llmData)}`;

    const openAiKey = process.env.OPENAI_API_KEY;
    if (!openAiKey) {
      return NextResponse.json(
        { error: "AI 리포트 생성이 구성되지 않았습니다." },
        { status: 500 }
      );
    }

    const openAiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.3,
      }),
    });

    if (!openAiRes.ok) {
      const errorText = await openAiRes.text();
      console.error("OpenAI API error:", openAiRes.status, errorText);
      return NextResponse.json(
        { error: "AI 리포트 생성에 실패했습니다." },
        { status: 502 }
      );
    }

    const aiData = await openAiRes.json();
    const markdownContent: string | undefined = aiData.choices?.[0]?.message?.content;
    if (!markdownContent) {
      return NextResponse.json({ error: "AI 응답이 비어 있습니다." }, { status: 502 });
    }

    const report = await prisma.report.create({
      data: {
        organizationId: organization.id,
        scope: "user",
        githubUsername,
        collectTypesJson: collectTypes ? JSON.stringify(collectTypes) : null,
        title: `주간 활동 리포트 - ${githubUsername}`,
        periodStart: start,
        periodEnd: end,
        status: "draft",
        contentMarkdown: markdownContent,
        createdByUserId: user.id,
        reportSources: {
          create: events.map((e: GitHubEvent) => ({
            githubEventId: e.id,
            sourceType: e.type,
            sourceUrl: e.url,
            label: `[${e.repoFullName ?? ""}] ${e.title ?? e.type}`.trim(),
          })),
        },
      },
    });

    return NextResponse.json({ success: true, reportId: report.id });
  } catch (error) {
    return handleApiError(error, "리포트 생성 중 오류가 발생했습니다.");
  }
}

function safeParseArray(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
