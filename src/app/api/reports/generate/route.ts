import { NextRequest, NextResponse } from "next/server";
import { GitHubEvent } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { z } from "zod";

const generateSchema = z.object({
  repositoryId: z.string().min(1, "레포지토리 ID가 필요합니다."),
  periodStart: z.string().datetime().or(z.string()),
  periodEnd: z.string().datetime().or(z.string()),
});

const MAX_EVENTS_FOR_LLM = 200;

export async function POST(request: NextRequest) {
  try {
    const { user, organization } = await requireOrganization();

    const body = await request.json();
    const { repositoryId, periodStart, periodEnd } = generateSchema.parse(body);

    const repo = await prisma.repository.findFirst({
      where: { id: repositoryId, organizationId: organization.id },
    });
    if (!repo) {
      return NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 });
    }

    const start = new Date(periodStart);
    const end = new Date(periodEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      return NextResponse.json({ error: "기간이 올바르지 않습니다." }, { status: 400 });
    }

    const events = await prisma.gitHubEvent.findMany({
      where: {
        organizationId: organization.id,
        repositoryId: repo.id,
        updatedAtExternal: { gte: start, lte: end },
      },
      orderBy: { updatedAtExternal: "desc" },
      take: MAX_EVENTS_FOR_LLM,
    });

    if (events.length === 0) {
      return NextResponse.json(
        { error: "해당 기간에 수집된 GitHub 활동 데이터가 없습니다." },
        { status: 400 }
      );
    }

    const llmData = events.map((e: GitHubEvent) => ({
      type: e.type,
      title: e.title,
      state: e.state,
      url: e.url,
      labels: e.labelsJson ? safeParseArray(e.labelsJson) : [],
      body: e.body ? e.body.substring(0, 300) + "..." : null,
      updatedAt: e.updatedAtExternal,
      mergedAt: e.mergedAt,
    }));

    const systemPrompt = `너는 비개발자용 개발 진행 리포트를 작성하는 전문 PM 어시스턴트다.
너의 역할은 GitHub PR, Issue, Review, Comment 데이터를 읽고 고객사, 대표, PM이 이해하기 쉬운 주간 개발 리포트로 변환하는 것이다.
코드 리뷰를 하지 마라.
개발자를 평가하지 마라.
개인별 생산성을 비교하지 마라.
근거 없는 내용을 만들어내지 마라.
기술 용어는 가능하면 쉬운 비즈니스/기능 중심 표현으로 바꿔라.
불확실한 내용은 명확히 불확실하다고 표현해라.
모든 주요 항목에는 가능한 경우 원본 PR 또는 Issue 링크를 포함해라.
민감 정보, 토큰, secret, password, API key, 내부 보안 정보는 절대 포함하지 마라.`;

    const startDate = start.toISOString().split("T")[0];
    const endDate = end.toISOString().split("T")[0];

    const userPrompt = `다음은 ${repo.name} 프로젝트의 ${startDate}부터 ${endDate}까지 GitHub 활동 데이터다.
이 데이터를 바탕으로 비개발자용 주간 개발 리포트를 작성해라.

출력 형식:
Markdown으로 작성해라.
반드시 아래 섹션을 포함해라.

# 주간 개발 리포트 - ${repo.name}

기간: ${startDate} ~ ${endDate}

## 1. 이번 주 전체 요약
3~5문장으로 전체 상황을 요약해라.

## 2. 완료된 작업
완료되었거나 merged된 작업을 사용자 친화적인 표현으로 정리해라. 각 항목에는 관련 PR/Issue 링크를 포함해라.

## 3. 진행 중인 작업
아직 open 상태이거나 review 중인 작업을 정리해라. 현재 상태와 남은 확인 사항을 설명해라.

## 4. 지연/리스크
blocked, changes requested, 오래 열린 PR, unresolved comment, QA 필요, 결정 필요 사항을 정리해라. 단정하지 말고 "가능성", "확인 필요" 형태로 표현해라.

## 5. 확인이 필요한 사항
PM, 고객사, 대표가 결정하거나 확인해야 할 사항이 있으면 정리해라. 없으면 "현재 별도 확인이 필요한 항목은 발견되지 않았습니다."라고 작성해라.

## 6. 다음 주 예상 작업
현재 진행 중인 PR/Issue를 바탕으로 다음 주 예상 작업을 정리해라. 근거가 부족하면 추측하지 말고 보수적으로 작성해라.

## 7. 참고 PR / Issue
이번 리포트에 사용된 주요 PR/Issue 링크를 목록으로 정리해라.

GitHub 데이터:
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
        repositoryId: repo.id,
        title: `주간 개발 리포트 - ${repo.name}`,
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
            label: e.title || e.type,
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
