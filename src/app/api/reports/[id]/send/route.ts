import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganization } from "@/lib/auth";
import { handleApiError } from "@/lib/api";
import { renderSafeMarkdown } from "@/lib/markdown";
import { z } from "zod";

const sendSchema = z.object({
  recipients: z
    .array(z.string().email("올바른 이메일 형식이 아닙니다."))
    .min(1, "수신자를 한 명 이상 입력해주세요.")
    .max(20, "한 번에 최대 20명까지 발송할 수 있습니다."),
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { organization } = await requireOrganization();
    const body = await request.json();
    const { recipients } = sendSchema.parse(body);

    const report = await prisma.report.findFirst({
      where: { id: params.id, organizationId: organization.id },
      include: { organization: true },
    });
    if (!report) {
      return NextResponse.json({ error: "리포트를 찾을 수 없습니다." }, { status: 404 });
    }

    if (report.status === "draft") {
      return NextResponse.json({ error: "승인된 리포트만 발송할 수 있습니다." }, { status: 400 });
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM || "reports@clientbrief.com";

    const safeBody = renderSafeMarkdown(report.contentMarkdown || "");
    const orgName = escapeHtml(report.organization.name);
    const reportTitle = escapeHtml(report.title);

    const fullHtml = `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
        <h2 style="color: #2563eb;">${orgName} - 주간 개발 리포트</h2>
        <div style="padding: 20px; background: #f8fafc; border-radius: 8px; margin-top: 20px;">
          ${safeBody}
        </div>
        <p style="margin-top: 40px; font-size: 12px; color: #64748b; text-align: center;">
          본 메일은 ClientBrief 시스템에 의해 자동 발송되었습니다.
        </p>
      </div>
    `;

    let successCount = 0;
    for (const email of recipients) {
      try {
        if (resendApiKey) {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${resendApiKey}`,
            },
            body: JSON.stringify({
              from: `${report.organization.name} <${fromEmail}>`,
              to: [email],
              subject: reportTitle,
              html: fullHtml,
            }),
          });

          if (!res.ok) {
            const err = await res.text();
            throw new Error(err);
          }

          const data = await res.json();
          await createDeliveryRecord(report.id, email, "sent", data.id);
        } else {
          console.log(`[MOCK EMAIL] Sending to ${email}: ${report.title}`);
          await createDeliveryRecord(report.id, email, "sent", `mock-id-${Date.now()}`);
        }
        successCount++;
      } catch (err) {
        console.error(`Failed to send to ${email}:`, err);
        await createDeliveryRecord(
          report.id,
          email,
          "failed",
          null,
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    if (successCount > 0) {
      await prisma.report.update({
        where: { id: report.id },
        data: { status: "sent", sentAt: new Date() },
      });
    }

    return NextResponse.json({
      success: true,
      message: `${successCount}건의 이메일이 발송되었습니다.`,
      successCount,
    });
  } catch (error) {
    return handleApiError(error, "이메일 발송 중 오류가 발생했습니다.");
  }
}

async function createDeliveryRecord(
  reportId: string,
  email: string,
  status: string,
  msgId: string | null = null,
  error: string | null = null
) {
  return prisma.emailDelivery.create({
    data: {
      reportId,
      recipientEmail: email,
      status,
      providerMessageId: msgId,
      errorMessage: error ? error.substring(0, 200) : null,
      sentAt: status === "sent" ? new Date() : null,
    },
  });
}
