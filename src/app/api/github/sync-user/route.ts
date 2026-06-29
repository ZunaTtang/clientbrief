import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import {
  fetchUserActivity,
  fetchUserCommits,
  sanitizeText,
  type UserActivityType,
  type Visibility,
} from "@/lib/github";
import { z } from "zod";

const TYPE_VALUES = [
  "author_pr",
  "author_issue",
  "commenter",
  "reviewed_by",
  "author_commit",
] as const;

const syncUserSchema = z.object({
  types: z
    .array(z.enum(TYPE_VALUES))
    .min(1, "수집할 항목을 한 개 이상 선택해주세요."),
  days: z.number().int().min(1, "기간은 1일 이상이어야 합니다.").max(365, "기간은 최대 365일입니다.").optional(),
  githubUsername: z.string().min(1).max(80).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();
    const body = await request.json();
    const { types, days = 7, githubUsername: overrideLogin } = syncUserSchema.parse(body);

    const installation = await prisma.gitHubInstallation.findFirst({
      where: { organizationId: organization.id },
      orderBy: { createdAt: "desc" },
    });
    if (!installation?.accessTokenEncrypted) {
      return NextResponse.json({ error: "GitHub 연결이 필요합니다." }, { status: 400 });
    }

    const login = overrideLogin || installation.githubAccountName;
    if (!login) {
      return NextResponse.json(
        { error: "GitHub 사용자명을 확인할 수 없습니다." },
        { status: 400 }
      );
    }

    const token = decrypt(installation.accessTokenEncrypted);
    const since = new Date();
    since.setDate(since.getDate() - days);

    const visibility = (organization.reportVisibility ?? "all") as Visibility;
    const issueRoles = (types as UserActivityType[]).filter((t) => t !== "author_commit");
    const wantCommits = (types as UserActivityType[]).includes("author_commit");

    const activity = issueRoles.length
      ? await fetchUserActivity(token, login, since, issueRoles, visibility)
      : [];
    const commits = wantCommits
      ? await fetchUserCommits(token, login, since, visibility)
      : [];

    let syncedCount = 0;
    for (const item of activity) {
      await prisma.gitHubEvent.upsert({
        where: {
          organizationId_externalId: {
            organizationId: organization.id,
            externalId: item.externalId,
          },
        },
        update: {
          repoFullName: item.repoFullName,
          githubUsername: login,
          userRole: item.userRole,
          title: sanitizeText(item.title),
          body: item.body ? sanitizeText(item.body) : null,
          state: item.state,
          author: item.author,
          labelsJson: JSON.stringify(item.labels),
          assigneesJson: JSON.stringify(item.assignees),
          milestoneJson: item.milestone ? JSON.stringify({ title: item.milestone }) : null,
          updatedAtExternal: item.updatedAt,
          mergedAt: item.mergedAt,
        },
        create: {
          organizationId: organization.id,
          externalId: item.externalId,
          repoFullName: item.repoFullName,
          githubUsername: login,
          userRole: item.userRole,
          type: item.type,
          title: sanitizeText(item.title),
          body: item.body ? sanitizeText(item.body) : null,
          url: item.url,
          author: item.author,
          state: item.state,
          labelsJson: JSON.stringify(item.labels),
          assigneesJson: JSON.stringify(item.assignees),
          milestoneJson: item.milestone ? JSON.stringify({ title: item.milestone }) : null,
          createdAtExternal: item.createdAt,
          updatedAtExternal: item.updatedAt,
          mergedAt: item.mergedAt,
        },
      });
      syncedCount++;
    }

    for (const c of commits) {
      const firstLine = c.message.split("\n")[0];
      await prisma.gitHubEvent.upsert({
        where: {
          organizationId_externalId: {
            organizationId: organization.id,
            externalId: c.externalId,
          },
        },
        update: {
          repoFullName: c.repoFullName,
          githubUsername: login,
          userRole: c.userRole,
          title: sanitizeText(firstLine),
          body: sanitizeText(c.message),
          state: "committed",
          author: c.author,
          updatedAtExternal: c.authoredAt,
        },
        create: {
          organizationId: organization.id,
          externalId: c.externalId,
          repoFullName: c.repoFullName,
          githubUsername: login,
          userRole: c.userRole,
          type: c.type,
          title: sanitizeText(firstLine),
          body: sanitizeText(c.message),
          url: c.url,
          author: c.author,
          state: "committed",
          createdAtExternal: c.authoredAt,
          updatedAtExternal: c.authoredAt,
        },
      });
      syncedCount++;
    }

    return NextResponse.json({
      success: true,
      message: `${syncedCount}개의 활동을 수집했습니다.`,
      syncedCount,
      githubUsername: login,
    });
  } catch (error) {
    return handleApiError(error, "사용자 활동 수집 중 오류가 발생했습니다.");
  }
}
