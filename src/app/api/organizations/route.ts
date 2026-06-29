import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { z } from "zod";

const orgSchema = z.object({
  name: z.string().min(1, "조직 이름을 입력해주세요.").max(100),
});

const orgPatchSchema = z.object({
  reportVisibility: z.enum(["all", "public", "private"]).optional(),
});

// 조직 생성
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const validated = orgSchema.parse(body);

    const existingOrg = await prisma.organization.findFirst({
      where: { ownerId: user.id },
    });
    if (existingOrg) {
      return NextResponse.json(
        { error: "이미 조직을 소유하고 있습니다.", organization: existingOrg },
        { status: 409 }
      );
    }

    const organization = await prisma.organization.create({
      data: {
        name: validated.name,
        ownerId: user.id,
        members: {
          create: {
            userId: user.id,
            role: "owner",
          },
        },
      },
      include: { members: true },
    });

    return NextResponse.json({ organization }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "조직 생성 중 오류가 발생했습니다.");
  }
}

// 조직 정보 조회
export async function GET() {
  try {
    const user = await requireAuth();

    const fullUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        ownedOrganizations: {
          include: {
            members: { include: { user: { select: { id: true, email: true, name: true } } } },
            githubInstallations: { select: { id: true, githubAccountName: true, createdAt: true } },
            repositories: { where: { isSelected: true }, select: { id: true, name: true, fullName: true } },
          },
        },
      },
    });

    const organization = fullUser?.ownedOrganizations[0] ?? null;
    return NextResponse.json({ organization });
  } catch (error) {
    return handleApiError(error, "조직 정보를 불러오는 중 오류가 발생했습니다.");
  }
}

// 조직 설정 변경
export async function PATCH(request: NextRequest) {
  try {
    const { organization } = await requireOrganization();
    const body = await request.json();
    const parsed = orgPatchSchema.parse(body);

    const updated = await prisma.organization.update({
      where: { id: organization.id },
      data: {
        ...(parsed.reportVisibility !== undefined ? { reportVisibility: parsed.reportVisibility } : {}),
      },
    });
    return NextResponse.json({ success: true, organization: updated });
  } catch (error) {
    return handleApiError(error, "조직 설정을 변경하는 중 오류가 발생했습니다.");
  }
}
