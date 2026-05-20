import { NextRequest, NextResponse } from "next/server";
import { requireOrganization } from "@/lib/auth";
import { encrypt } from "@/lib/encryption";
import { createOAuthState } from "@/lib/oauthState";
import { handleApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// GitHub OAuth 연결 시작
export async function GET() {
  try {
    const { user } = await requireOrganization();

    const clientId = process.env.GITHUB_CLIENT_ID;
    if (!clientId) {
      return NextResponse.json(
        { error: "GitHub 설정이 완료되지 않았습니다." },
        { status: 500 }
      );
    }

    const redirectUri = `${process.env.NEXTAUTH_URL}/api/github/callback`;
    const scope = "read:org repo";
    const state = createOAuthState(user.email);

    const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}`;

    return NextResponse.redirect(githubAuthUrl);
  } catch (error) {
    return handleApiError(error, "GitHub 연결 중 오류가 발생했습니다.");
  }
}

const manualTokenSchema = z.object({
  token: z.string().min(10, "GitHub 토큰을 입력해주세요."),
  accountName: z.string().max(100).optional(),
});

// POST: Manual token 설정 (개발/테스트용)
export async function POST(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();
    const body = await request.json();
    const { token, accountName } = manualTokenSchema.parse(body);

    const encryptedToken = encrypt(token);
    const existing = await prisma.gitHubInstallation.findFirst({
      where: { organizationId: organization.id },
    });

    if (existing) {
      await prisma.gitHubInstallation.update({
        where: { id: existing.id },
        data: {
          accessTokenEncrypted: encryptedToken,
          githubAccountName: accountName || "GitHub User",
        },
      });
    } else {
      await prisma.gitHubInstallation.create({
        data: {
          organizationId: organization.id,
          accessTokenEncrypted: encryptedToken,
          githubAccountName: accountName || "GitHub User",
        },
      });
    }

    return NextResponse.json({ success: true, message: "GitHub가 연결되었습니다." });
  } catch (error) {
    return handleApiError(error, "GitHub 연결 중 오류가 발생했습니다.");
  }
}
