import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import {
  fetchPullRequests,
  fetchIssues,
  fetchPRReviews,
  fetchPRComments,
  fetchIssueComments,
  sanitizeText,
} from "@/lib/github";
import { z } from "zod";

const syncSchema = z.object({
  repositoryId: z.string().min(1, "레포지토리 ID가 필요합니다."),
  days: z.number().int().min(1, "기간은 1일 이상이어야 합니다.").max(365, "기간은 최대 365일입니다.").optional(),
});

interface EventData {
  externalId: string;
  parentExternalId?: string;
  type: string;
  title?: string | null;
  body?: string | null;
  url?: string | null;
  author?: string | null;
  state?: string | null;
  labelsJson?: string | null;
  assigneesJson?: string | null;
  reviewersJson?: string | null;
  milestoneJson?: string | null;
  rawJson?: string | null;
  createdAtExternal?: Date | null;
  updatedAtExternal?: Date | null;
  mergedAt?: Date | null;
}

export async function POST(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();

    const body = await request.json();
    const { repositoryId, days = 7 } = syncSchema.parse(body);

    const repo = await prisma.repository.findFirst({
      where: { id: repositoryId, organizationId: organization.id },
    });
    if (!repo) {
      return NextResponse.json({ error: "접근할 수 없는 레포지토리입니다." }, { status: 403 });
    }

    const installation = await prisma.gitHubInstallation.findFirst({
      where: { organizationId: organization.id },
      orderBy: { createdAt: "desc" },
    });

    if (!installation?.accessTokenEncrypted) {
      return NextResponse.json({ error: "GitHub 연결이 필요합니다." }, { status: 400 });
    }

    const token = decrypt(installation.accessTokenEncrypted);
    const since = new Date();
    since.setDate(since.getDate() - days);

    const prs = await fetchPullRequests(repo.owner, repo.name, token, since);
    const issues = await fetchIssues(repo.owner, repo.name, token, since);

    let syncedCount = 0;

    for (const pr of prs) {
      await upsertEvent(organization.id, repo.id, {
        externalId: `pr-${pr.id}`,
        type: "pull_request",
        title: pr.title,
        body: pr.body,
        url: pr.html_url,
        author: pr.user?.login,
        state: pr.state,
        labelsJson: JSON.stringify(pr.labels.map((l) => l.name)),
        assigneesJson: JSON.stringify(pr.assignees.map((a) => a.login)),
        reviewersJson: JSON.stringify(pr.requested_reviewers.map((r) => r.login)),
        milestoneJson: pr.milestone ? JSON.stringify({ title: pr.milestone.title }) : null,
        rawJson: null,
        createdAtExternal: new Date(pr.created_at),
        updatedAtExternal: new Date(pr.updated_at),
        mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
      });
      syncedCount++;

      const reviews = await fetchPRReviews(repo.owner, repo.name, pr.number, token);
      for (const review of reviews) {
        if (!review.body) continue;
        await upsertEvent(organization.id, repo.id, {
          externalId: `review-${review.id}`,
          parentExternalId: `pr-${pr.id}`,
          type: "review",
          body: review.body,
          url: review.html_url,
          author: review.user?.login,
          state: review.state,
          rawJson: null,
          createdAtExternal: new Date(review.submitted_at),
          updatedAtExternal: new Date(review.submitted_at),
        });
        syncedCount++;
      }

      const comments = await fetchPRComments(repo.owner, repo.name, pr.number, token);
      for (const comment of comments) {
        await upsertEvent(organization.id, repo.id, {
          externalId: `comment-${comment.id}`,
          parentExternalId: `pr-${pr.id}`,
          type: "comment",
          body: comment.body,
          url: comment.html_url,
          author: comment.user?.login,
          state: "published",
          rawJson: null,
          createdAtExternal: new Date(comment.created_at),
          updatedAtExternal: new Date(comment.updated_at),
        });
        syncedCount++;
      }
    }

    for (const issue of issues) {
      await upsertEvent(organization.id, repo.id, {
        externalId: `issue-${issue.id}`,
        type: "issue",
        title: issue.title,
        body: issue.body,
        url: issue.html_url,
        author: issue.user?.login,
        state: issue.state,
        labelsJson: JSON.stringify(issue.labels.map((l) => l.name)),
        assigneesJson: JSON.stringify(issue.assignees.map((a) => a.login)),
        milestoneJson: issue.milestone ? JSON.stringify({ title: issue.milestone.title }) : null,
        rawJson: null,
        createdAtExternal: new Date(issue.created_at),
        updatedAtExternal: new Date(issue.updated_at),
      });
      syncedCount++;

      if (issue.comments > 0) {
        const comments = await fetchIssueComments(repo.owner, repo.name, issue.number, token);
        for (const comment of comments) {
          await upsertEvent(organization.id, repo.id, {
            externalId: `comment-${comment.id}`,
            parentExternalId: `issue-${issue.id}`,
            type: "comment",
            body: comment.body,
            url: comment.html_url,
            author: comment.user?.login,
            state: "published",
            rawJson: null,
            createdAtExternal: new Date(comment.created_at),
            updatedAtExternal: new Date(comment.updated_at),
          });
          syncedCount++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `${syncedCount}개의 GitHub 이벤트를 동기화했습니다.`,
      syncedCount,
    });
  } catch (error) {
    return handleApiError(error, "데이터 동기화 중 오류가 발생했습니다.");
  }
}

async function upsertEvent(organizationId: string, repositoryId: string, data: EventData) {
  const sanitizedTitle = data.title ? sanitizeText(data.title) : null;
  const sanitizedBody = data.body ? sanitizeText(data.body) : null;

  return prisma.gitHubEvent.upsert({
    where: {
      organizationId_externalId: {
        organizationId,
        externalId: data.externalId,
      },
    },
    update: {
      title: sanitizedTitle,
      body: sanitizedBody,
      state: data.state,
      labelsJson: data.labelsJson,
      assigneesJson: data.assigneesJson,
      reviewersJson: data.reviewersJson,
      milestoneJson: data.milestoneJson,
      updatedAtExternal: data.updatedAtExternal,
      mergedAt: data.mergedAt,
    },
    create: {
      organizationId,
      repositoryId,
      externalId: data.externalId,
      parentExternalId: data.parentExternalId,
      type: data.type,
      title: sanitizedTitle,
      body: sanitizedBody,
      url: data.url,
      author: data.author,
      state: data.state,
      labelsJson: data.labelsJson,
      assigneesJson: data.assigneesJson,
      reviewersJson: data.reviewersJson,
      milestoneJson: data.milestoneJson,
      rawJson: data.rawJson,
      createdAtExternal: data.createdAtExternal,
      updatedAtExternal: data.updatedAtExternal,
      mergedAt: data.mergedAt,
    },
  });
}
