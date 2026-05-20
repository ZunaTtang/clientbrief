import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

const ALLOWED_STATUSES = new Set(["all", "draft", "approved", "sent", "failed"]);
const MAX_LIMIT = 100;

export async function GET(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();

    const { searchParams } = new URL(request.url);
    const rawLimit = searchParams.get("limit");
    const status = searchParams.get("status");

    const limit =
      rawLimit && !Number.isNaN(parseInt(rawLimit))
        ? Math.min(Math.max(parseInt(rawLimit), 1), MAX_LIMIT)
        : undefined;

    const where: Record<string, unknown> = { organizationId: organization.id };
    if (status && status !== "all" && ALLOWED_STATUSES.has(status)) {
      where.status = status;
    }

    const reports = await prisma.report.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        repository: { select: { name: true, fullName: true } },
      },
    });

    return NextResponse.json({ reports });
  } catch (error) {
    return handleApiError(error, "리포트 목록을 불러오는 중 오류가 발생했습니다.");
  }
}
