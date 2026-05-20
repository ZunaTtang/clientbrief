import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { prisma } from "@/lib/prisma";

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export async function getSession() {
  return await getServerSession(authOptions);
}

export async function getCurrentUser() {
  const session = await getSession();
  if (!session?.user?.email) return null;

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    include: {
      ownedOrganizations: true,
      memberships: {
        include: {
          organization: true,
        },
      },
    },
  });

  return user;
}

export async function getCurrentOrganization() {
  const user = await getCurrentUser();
  if (!user) return null;

  if (user.ownedOrganizations.length > 0) {
    return user.ownedOrganizations[0];
  }

  if (user.memberships.length > 0) {
    return user.memberships[0].organization;
  }

  return null;
}

export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("로그인이 필요합니다.", 401);
  }
  return user;
}

export async function requireOrganization() {
  const user = await requireAuth();
  const org =
    user.ownedOrganizations[0] ?? user.memberships[0]?.organization ?? null;
  if (!org) {
    throw new AuthError("조직 정보를 찾을 수 없습니다.", 400);
  }
  return { user, organization: org };
}
