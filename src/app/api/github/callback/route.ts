import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { encrypt } from "@/lib/encryption";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { verifyOAuthState } from "@/lib/oauthState";

const baseUrl = () => process.env.NEXTAUTH_URL ?? "";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!code || !state) {
    return NextResponse.redirect(`${baseUrl()}/settings?error=github_auth_failed`);
  }

  // 현재 세션의 사용자만이 자기 조직에 토큰을 연결할 수 있도록 강제
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.redirect(`${baseUrl()}/login?error=github_session_required`);
  }

  const verified = verifyOAuthState(state, session.user.email);
  if (!verified.ok) {
    return NextResponse.redirect(
      `${baseUrl()}/settings?error=github_state_invalid`
    );
  }

  try {
    // Exchange code for access token
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = await tokenRes.json();

    if (tokenData.error || !tokenData.access_token) {
      console.error("GitHub token error:", tokenData?.error ?? "unknown");
      return NextResponse.redirect(`${baseUrl()}/settings?error=github_token_failed`);
    }

    const accessToken = tokenData.access_token as string;

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
      },
    });
    const githubUser = await userRes.json();

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { ownedOrganizations: true },
    });

    if (!user || user.ownedOrganizations.length === 0) {
      return NextResponse.redirect(`${baseUrl()}/onboarding?error=no_org`);
    }

    const org = user.ownedOrganizations[0];
    const encryptedToken = encrypt(accessToken);

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.gitHubInstallation.findFirst({
        where: { organizationId: org.id },
      });
      if (existing) {
        await tx.gitHubInstallation.update({
          where: { id: existing.id },
          data: {
            accessTokenEncrypted: encryptedToken,
            githubAccountId: String(githubUser.id),
            githubAccountName: githubUser.login,
          },
        });
      } else {
        await tx.gitHubInstallation.create({
          data: {
            organizationId: org.id,
            accessTokenEncrypted: encryptedToken,
            githubAccountId: String(githubUser.id),
            githubAccountName: githubUser.login,
          },
        });
      }
    });

    return NextResponse.redirect(`${baseUrl()}/repositories?connected=true`);
  } catch (error) {
    console.error("GitHub callback error:", error);
    return NextResponse.redirect(`${baseUrl()}/settings?error=github_callback_failed`);
  }
}
