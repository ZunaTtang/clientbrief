import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { z } from "zod";

async function loadOwnedReport(id: string, organizationId: string) {
  const report = await prisma.report.findFirst({
    where: { id, organizationId },
    include: {
      repository: true,
      reportSources: {
        select: { id: true, sourceType: true, sourceUrl: true, label: true },
      },
    },
  });
  return report;
}

export async function GET(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { organization } = await requireOrganization();
    const report = await loadOwnedReport(params.id, organization.id);
    if (!report) {
      return NextResponse.json({ error: "리포트를 찾을 수 없습니다." }, { status: 404 });
    }
    return NextResponse.json({ report });
  } catch (error) {
    return handleApiError(error, "리포트 조회 중 오류가 발생했습니다.");
  }
}

const patchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  contentMarkdown: z.string().max(100_000).optional(),
});

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { organization } = await requireOrganization();
    const existing = await prisma.report.findFirst({
      where: { id: params.id, organizationId: organization.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "리포트를 찾을 수 없습니다." }, { status: 404 });
    }

    const body = await request.json();
    const { title, contentMarkdown } = patchSchema.parse(body);

    const report = await prisma.report.update({
      where: { id: existing.id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(contentMarkdown !== undefined ? { contentMarkdown } : {}),
      },
    });

    return NextResponse.json({ success: true, report });
  } catch (error) {
    return handleApiError(error, "리포트 수정 중 오류가 발생했습니다.");
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { organization } = await requireOrganization();
    const existing = await prisma.report.findFirst({
      where: { id: params.id, organizationId: organization.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "리포트를 찾을 수 없습니다." }, { status: 404 });
    }

    await prisma.report.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "리포트 삭제 중 오류가 발생했습니다.");
  }
}
