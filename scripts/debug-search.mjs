// Diagnose user sync 0 results
import crypto from "crypto";
import fs from "fs";
import { PrismaClient } from "@prisma/client";

// minimal .env loader
const envText = fs.readFileSync(".env", "utf8");
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/i);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

const prisma = new PrismaClient();

const ALGORITHM = "aes-256-gcm";
function decrypt(encryptedText) {
  const key = Buffer.from(process.env.ENCRYPTION_KEY, "hex");
  const [iv, tag, encrypted] = encryptedText.split(":").map((s, i) =>
    i < 2 ? Buffer.from(s, "hex") : s
  );
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

(async () => {
  const install = await prisma.gitHubInstallation.findFirst({
    orderBy: { createdAt: "desc" },
  });
  if (!install?.accessTokenEncrypted) {
    console.log("❌ no installation");
    process.exit(1);
  }

  console.log("저장된 GitHub 계정명:", JSON.stringify(install.githubAccountName));
  console.log("Account ID:", install.githubAccountId);

  const token = decrypt(install.accessTokenEncrypted);
  const login = install.githubAccountName;

  // 1. token 자체 검증 - 본인 정보 조회
  console.log("\n--- 1. token으로 /user 호출 ---");
  const userRes = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const userJson = await userRes.json();
  console.log("login:", userJson.login, "/ id:", userJson.id, "/ public_repos:", userJson.public_repos);

  // 2. since 계산
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const sinceStr = since.toISOString().split("T")[0];
  console.log("\nsince (7일 전):", sinceStr);

  // 3. search query 4종을 직접 호출
  const queries = [
    `author:${login} type:pr updated:>=${sinceStr}`,
    `author:${login} type:issue updated:>=${sinceStr}`,
    `commenter:${login} updated:>=${sinceStr}`,
    `reviewed-by:${login} type:pr updated:>=${sinceStr}`,
  ];

  for (const q of queries) {
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=5`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    const data = await res.json();
    console.log(`\n--- query: ${q}`);
    console.log("status:", res.status, "/ total_count:", data.total_count, "/ items:", data.items?.length ?? 0);
    if (data.items?.length) {
      data.items.slice(0, 3).forEach((it) => {
        console.log(`  [${it.pull_request ? "PR" : "Issue"}] ${it.title} (${it.html_url})`);
      });
    } else if (data.message) {
      console.log("  message:", data.message);
    }
  }

  // 4. visibility별 활동 카운트
  console.log("\n--- 4. visibility별 본인 PR/Issue 카운트 (기간 무시) ---");
  const variants = [
    { label: "전체 (public + private)", q: `author:${login}` },
    { label: "public만", q: `author:${login} is:public` },
    { label: "private만", q: `author:${login} is:private` },
  ];
  for (const v of variants) {
    const r = await fetch(
      `https://api.github.com/search/issues?q=${encodeURIComponent(v.q)}&per_page=5`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } }
    );
    const d = await r.json();
    console.log(`  ${v.label}: total=${d.total_count}`);
    if (d.items?.length) {
      d.items.slice(0, 3).forEach((it) => {
        const repo = it.repository_url.split("/repos/")[1];
        console.log(`    [${it.pull_request ? "PR" : "Issue"}] ${repo} #${it.number} | ${it.updated_at.split("T")[0]} | ${it.title}`);
      });
    }
  }

  // 5. 토큰으로 접근 가능한 private repo 카운트
  console.log("\n--- 5. 토큰으로 보이는 repo (visibility별) ---");
  for (const vis of ["all", "public", "private"]) {
    const r = await fetch(
      `https://api.github.com/user/repos?visibility=${vis}&per_page=1&affiliation=owner,collaborator,organization_member`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } }
    );
    const linkHeader = r.headers.get("link") ?? "";
    const lastPageMatch = linkHeader.match(/page=(\d+)>; rel="last"/);
    const total = lastPageMatch ? parseInt(lastPageMatch[1], 10) : (await r.json()).length;
    console.log(`  visibility=${vis}: ~${total} repos`);
  }

  // 6. 조직 멤버십 확인
  console.log("\n--- 6. 토큰이 보는 조직 목록 ---");
  const orgRes = await fetch("https://api.github.com/user/orgs", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const orgs = await orgRes.json();
  if (Array.isArray(orgs) && orgs.length) {
    orgs.forEach((o) => console.log(`  - ${o.login} (id: ${o.id})`));
  } else {
    console.log("  (없음 또는 SSO 승인 필요)");
  }

  // 7. private repo 목록 + 각 repo의 최근 push 시각
  console.log("\n--- 7. 토큰으로 보이는 private repo 목록 ---");
  const privReposRes = await fetch(
    "https://api.github.com/user/repos?visibility=private&affiliation=owner,collaborator,organization_member&per_page=50&sort=updated",
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } }
  );
  const privRepos = await privReposRes.json();
  if (Array.isArray(privRepos) && privRepos.length) {
    privRepos.forEach((r) => {
      console.log(`  - ${r.full_name}`);
      console.log(`      pushed_at: ${r.pushed_at}  updated_at: ${r.updated_at}`);
    });
  } else {
    console.log("  (없음)");
  }

  // 8. 기간별 본인 활동 매트릭스 (실제 우리 코드가 던지는 query와 동일)
  console.log("\n--- 8. 기간 × visibility 매트릭스 (author:USER type:pr OR issue) ---");
  const periods = [7, 30, 90, 365];
  for (const days of periods) {
    const s = new Date();
    s.setDate(s.getDate() - days);
    const sStr = s.toISOString().split("T")[0];
    const counts = {};
    for (const vis of ["", " is:public", " is:private"]) {
      const q = `author:${login} updated:>=${sStr}${vis}`;
      const r = await fetch(
        `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=1`,
        { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } }
      );
      const d = await r.json();
      counts[vis || "all"] = d.total_count ?? 0;
    }
    console.log(`  최근 ${String(days).padStart(3)}일: all=${counts.all}  public=${counts[" is:public"]}  private=${counts[" is:private"]}`);
  }

  // 9. 현재 organization.reportVisibility 설정값
  console.log("\n--- 9. DB에 저장된 reportVisibility 설정 ---");
  const org = await prisma.organization.findFirst();
  console.log(`  organization "${org?.name}" reportVisibility: ${org?.reportVisibility}`);

  await prisma.$disconnect();
})().catch((e) => {
  console.error("ERR:", e);
  process.exit(1);
});
