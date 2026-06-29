import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth";

export function handleApiError(error: unknown, fallbackMessage: string) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    console.warn("Validation failed:", error.issues);
    const path = first?.path?.length ? `[${first.path.join(".")}] ` : "";
    return NextResponse.json(
      { error: `${path}${first?.message ?? "잘못된 요청입니다."}` },
      { status: 400 }
    );
  }
  console.error(fallbackMessage, error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
