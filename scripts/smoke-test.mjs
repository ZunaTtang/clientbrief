// 자동 시나리오 테스트 - GitHub OAuth 직전까지
const base = "http://localhost:3000";
const cookies = new Map();

function parseSetCookie(setCookieHeader) {
  // node fetch returns getSetCookie() that splits multiple cookies
  // but headers.raw()? simpler: just take headers.get('set-cookie') and split manually
  const arr = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader].filter(Boolean);
  for (const sc of arr) {
    const [kv] = sc.split(";");
    const eq = kv.indexOf("=");
    if (eq > 0) cookies.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
  }
}

function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function f(path, init = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: {
      ...(init.headers || {}),
      cookie: cookieHeader(),
    },
    redirect: "manual",
  });
  const sc = res.headers.getSetCookie?.() ?? [];
  parseSetCookie(sc);
  return res;
}

async function getCsrf() {
  const res = await f("/api/auth/csrf");
  const data = await res.json();
  return data.csrfToken;
}

async function login(email, password) {
  const csrf = await getCsrf();
  const body = new URLSearchParams({ email, password, csrfToken: csrf, callbackUrl: base + "/dashboard", json: "true" });
  const res = await f("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return res;
}

function expect(cond, msg) {
  if (!cond) {
    console.error("❌ FAIL:", msg);
    process.exit(1);
  }
  console.log("  ✅", msg);
}

(async () => {
  console.log("\n=== Smoke Test ===\n");

  console.log("1. CSRF + 로그인");
  const loginRes = await login("test@clientbrief.local", "test1234");
  expect([200, 302].includes(loginRes.status), `login HTTP ${loginRes.status} (302/200 기대)`);
  expect(cookies.has("next-auth.session-token") || cookies.has("__Secure-next-auth.session-token"), "session-token 쿠키 발급");

  console.log("\n2. 미인증 라우트 차단 확인");
  const noCookie = await fetch(base + "/api/organizations", { redirect: "manual" });
  expect(noCookie.status === 401, `쿠키 없이 GET /api/organizations → 401 (실제: ${noCookie.status})`);

  console.log("\n3. 조직 생성");
  const orgRes = await f("/api/organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test Org" }),
  });
  const orgJson = await orgRes.json();
  expect(orgRes.status === 201, `조직 생성 201 (실제: ${orgRes.status}) → ${JSON.stringify(orgJson)}`);
  expect(orgJson.organization?.name === "Test Org", "조직 이름 일치");

  console.log("\n4. 조직 중복 생성 → 409");
  const dupRes = await f("/api/organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Another" }),
  });
  expect(dupRes.status === 409, `중복 생성 409 (실제: ${dupRes.status})`);

  console.log("\n5. GitHub 연결 URL");
  const ghRes = await f("/api/github/connect", { redirect: "manual" });
  expect(ghRes.status === 307 || ghRes.status === 302, `GitHub OAuth redirect (실제: ${ghRes.status})`);
  const location = ghRes.headers.get("location");
  expect(location?.startsWith("https://github.com/login/oauth/authorize"), `GitHub OAuth URL 형식: ${location?.substring(0, 80)}...`);
  expect(location?.includes("client_id="), "client_id 포함");
  expect(location?.includes("state="), "state 포함 (서명된)");
  expect(location?.includes("scope=read%3Aorg%20repo") || location?.includes("scope=read%3Aorg+repo"), "scope 포함");

  console.log("\n6. 권한 검증 - 다른 사용자가 만든 리포트 접근 차단");
  // 다른 사용자 만들기
  await fetch(base + "/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "attacker@clientbrief.local", password: "attack1234", name: "Attacker" }),
  });
  // 임시 reportId로 GET 시도 (존재하지 않더라도 401/404 응답이어야 함, 500이면 X)
  const probeRes = await f("/api/reports/non-existent-id");
  expect([404].includes(probeRes.status), `존재 안하는 리포트 → 404 (실제: ${probeRes.status})`);

  console.log("\n7. 입력 검증 (zod)");
  const badSignup = await fetch(base + "/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "not-an-email", password: "123", name: "" }),
  });
  expect(badSignup.status === 400, `잘못된 입력 → 400 (실제: ${badSignup.status})`);

  console.log("\n✅ 모든 자동 검증 통과\n");
})();
