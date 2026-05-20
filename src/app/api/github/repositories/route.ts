import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import { fetchRepositories } from "@/lib/github";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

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
    const githubRepos = await fetchRepositories(token);

    for (const repo of githubRepos) {
      await prisma.repository.upsert({
        where: {
          organizationId_githubRepoId: {
            organizationId: organization.id,
            githubRepoId: String(repo.id),
          },
        },
        update: {
          name: repo.name,
          fullName: repo.full_name,
          owner: repo.owner?.login || "",
          url: repo.html_url,
        },
        create: {
          organizationId: organization.id,
          githubRepoId: String(repo.id),
          name: repo.name,
          fullName: repo.full_name,
          owner: repo.owner?.login || "",
          url: repo.html_url,
          isSelected: false,
        },
      });
    }

    const repositories = await prisma.repository.findMany({
      where: { organizationId: organization.id },
      orderBy: [{ isSelected: "desc" }, { updatedAt: "desc" }],
    });

    return NextResponse.json({ repositories });
  } catch (error) {
    return handleApiError(error, "레포지토리를 불러오는 중 오류가 발생했습니다.");
  }
}
