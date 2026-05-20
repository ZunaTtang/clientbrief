import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

export async function POST() {
  try {
    const { organization } = await requireOrganization();

    await prisma.$transaction([
      prisma.gitHubInstallation.deleteMany({
        where: { organizationId: organization.id },
      }),
      prisma.repository.updateMany({
        where: { organizationId: organization.id },
        data: { isSelected: false },
      }),
    ]);

    return NextResponse.json({ success: true, message: "GitHub 연결이 해제되었습니다." });
  } catch (error) {
    return handleApiError(error, "GitHub 연결 해제 중 오류가 발생했습니다.");
  }
}
