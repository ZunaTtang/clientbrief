import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

export async function POST(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { organization } = await requireOrganization();
    const existing = await prisma.report.findFirst({
      where: { id: params.id, organizationId: organization.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "리포트를 찾을 수 없습니다." }, { status: 404 });
    }

    const report = await prisma.report.update({
      where: { id: existing.id },
      data: {
        status: "approved",
        approvedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, report });
  } catch (error) {
    return handleApiError(error, "승인 처리 중 오류가 발생했습니다.");
  }
}
