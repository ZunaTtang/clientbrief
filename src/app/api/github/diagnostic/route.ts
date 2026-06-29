import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { fetchTokenDiagnostics } from "@/lib/github";

export async function GET() {
  try {
    const { organization } = await requireOrganization();
    const installation = await prisma.gitHubInstallation.findFirst({
      where: { organizationId: organization.id },
      orderBy: { createdAt: "desc" },
    });
    if (!installation?.accessTokenEncrypted) {
      return NextResponse.json({ error: "GitHub 연결이 필요합니다." }, { status: 400 });
    }

    const token = decrypt(installation.accessTokenEncrypted);
    const diagnostics = await fetchTokenDiagnostics(token);
    return NextResponse.json({ diagnostics });
  } catch (error) {
    return handleApiError(error, "진단 정보를 불러오는 중 오류가 발생했습니다.");
  }
}
