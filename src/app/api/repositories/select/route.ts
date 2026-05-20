import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { z } from "zod";

const selectSchema = z.object({
  repositoryIds: z.array(z.string().min(1)).max(500),
});

export async function POST(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();
    const body = await request.json();
    const { repositoryIds } = selectSchema.parse(body);

    await prisma.$transaction([
      prisma.repository.updateMany({
        where: { organizationId: organization.id },
        data: { isSelected: false },
      }),
      prisma.repository.updateMany({
        where: {
          organizationId: organization.id,
          id: { in: repositoryIds },
        },
        data: { isSelected: true },
      }),
    ]);

    return NextResponse.json({ success: true, message: "레포지토리 선택이 저장되었습니다." });
  } catch (error) {
    return handleApiError(error, "레포지토리 선택 저장 중 오류가 발생했습니다.");
  }
}
