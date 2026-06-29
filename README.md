# ClientBrief

> GitHub PR · Issue · Review · Comment 데이터를 기반으로
> **비개발자도 읽기 쉬운 주간 개발 리포트**를 자동 생성하고,
> 검토 → 승인 → 이메일 발송까지 한 번에 처리하는 SaaS.

PM·대표·고객사에게 "이번 주 뭐 했는지"를 매주 손으로 정리해 보내던 시간을 없애는 것이 목표입니다.

---

## 🌟 주요 기능

| 영역 | 기능 |
|------|------|
| **데이터 수집** | GitHub OAuth 연결 후 선택한 레포의 PR / Issue / Review / Comment 자동 수집 |
| **민감정보 마스킹** | 수집 시 API 키, 토큰, 비밀번호 등 의심 패턴을 `[REDACTED]`로 자동 치환 |
| **AI 리포트 생성** | OpenAI `gpt-4o-mini` 기반으로 7개 섹션 구조의 주간 리포트 자동 작성 |
| **검토 / 수정** | Markdown 에디터로 직접 수정 가능, 원본 PR·Issue 링크 사이드바 제공 |
| **승인 워크플로우** | `draft → approved → sent` 상태 머신 |
| **이메일 발송** | Resend 연동(미설정 시 mock 모드), 발송 결과 `EmailDelivery`에 기록 |
| **다인 조직** | Organization · Member · Role 기반 멀티 테넌트 구조 (1 user 1 org가 MVP 기본) |

---

## 🧱 기술 스택

- **Framework**: Next.js 14 (App Router) · React 18 · TypeScript 5
- **DB / ORM**: PostgreSQL · Prisma 5
- **인증**: NextAuth.js (Credentials Provider, JWT 세션)
- **UI**: Tailwind CSS · Radix UI · lucide-react
- **AI**: OpenAI Chat Completions API
- **메일**: Resend API
- **유효성 검사**: Zod 4

---

## 📁 프로젝트 구조

```
src/
├── app/
│   ├── (dashboard)/            # 로그인 후 진입하는 대시보드 영역
│   │   ├── dashboard/          # 메인 대시보드
│   │   ├── reports/            # 리포트 목록 · 신규 · 상세
│   │   ├── repositories/       # 레포지토리 선택 관리
│   │   └── settings/           # GitHub 연동 / 위험 구역
│   ├── api/
│   │   ├── auth/               # NextAuth, 회원가입
│   │   ├── organizations/      # 조직 CRUD
│   │   ├── github/             # OAuth 연결, 콜백, sync, 레포 목록
│   │   ├── reports/            # 목록, 상세, 생성, 승인, 발송
│   │   ├── repositories/select/
│   │   └── settings/disconnect-github/
│   ├── login/  signup/  onboarding/
│   ├── layout.tsx · page.tsx · providers.tsx
├── components/
│   ├── layout/sidebar.tsx
│   └── ui/                     # button, card, input, badge, ...
└── lib/
    ├── auth.ts                 # requireAuth / requireOrganization 헬퍼
    ├── authOptions.ts          # NextAuth 설정 (route 분리)
    ├── api.ts                  # handleApiError — 모든 API 라우트 공통 에러 처리
    ├── prisma.ts
    ├── encryption.ts           # AES-256-GCM (GitHub 토큰 저장용)
    ├── oauthState.ts           # OAuth state HMAC 서명 / 검증
    ├── markdown.ts             # 메일 발송용 safe-HTML 변환
    ├── github.ts               # GitHub API 클라이언트 + sanitize
    └── utils.ts
prisma/
└── schema.prisma               # User · Organization · Repository · GitHubEvent · Report · EmailDelivery ...
```

---

## 🗄 데이터 모델 한눈에

```
User ─owns─ Organization ─has── OrganizationMember
                  │
                  ├── GitHubInstallation  (암호화된 access token 보관)
                  ├── Repository          (isSelected 플래그로 리포트 대상 관리)
                  ├── GitHubEvent         (PR / Issue / Review / Comment 원천)
                  └── Report ─sources── ReportSource ─→ GitHubEvent
                              │
                              └── EmailDelivery
```

자세한 필드는 [`prisma/schema.prisma`](prisma/schema.prisma) 참고.

---

## 🚀 빠른 시작

### 1. 사전 준비

- Node.js 20+
- PostgreSQL 14+ (로컬 또는 Supabase, Neon, Railway 등)
- GitHub OAuth App (Client ID / Secret)
- OpenAI API Key
- Resend API Key (선택 — 없으면 메일은 mock 발송)

### 2. 설치

```bash
git clone <your-fork-or-repo>
cd ClientBrief
npm install
```

### 3. 환경 변수

프로젝트 루트에 `.env` 파일을 만들고 아래 항목을 채워주세요.

```env
# DB
DATABASE_URL="postgresql://user:password@localhost:5432/clientbrief"

# NextAuth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="openssl rand -base64 32 로 생성"

# GitHub OAuth (https://github.com/settings/developers 에서 발급)
GITHUB_CLIENT_ID="..."
GITHUB_CLIENT_SECRET="..."
# Authorization callback URL: http://localhost:3000/api/github/callback

# 토큰 암호화 키 (반드시 32바이트 = 64 hex chars)
# 예: openssl rand -hex 32
ENCRYPTION_KEY="64자리 hex 문자열"

# OpenAI
OPENAI_API_KEY="sk-..."

# 이메일 (선택)
RESEND_API_KEY="re_..."
EMAIL_FROM="reports@yourdomain.com"
```

> ⚠️ `ENCRYPTION_KEY`를 운영 환경에서 바꾸면 기존에 저장된 GitHub 토큰은 복호화할 수 없습니다.

### 4. DB 마이그레이션 & Prisma Client 생성

```bash
npx prisma migrate dev --name init
npx prisma generate
```

### 5. 개발 서버 실행

```bash
npm run dev
# → http://localhost:3000
```

---

## 🧭 사용 흐름

1. **회원가입 / 로그인** — 이메일·비밀번호 (bcrypt, 12 rounds)
2. **온보딩** — 조직 생성 → GitHub 연결
3. **레포지토리 선택** — `/repositories` 에서 리포트 대상 체크
4. **데이터 수집** — `/reports/new` → "데이터 수집" 버튼 (`POST /api/github/sync`)
5. **AI 리포트 생성** — 같은 화면의 "리포트 생성하기" (`POST /api/reports/generate`)
6. **검토 / 수정** — `/reports/{id}` 에서 Markdown 직접 편집
7. **승인** — 상태가 `draft` → `approved`
8. **이메일 발송** — 수신자 입력 후 발송, 상태가 `sent`로 전환

---

## 📜 npm 스크립트

| 명령 | 설명 |
|------|------|
| `npm run dev` | 개발 서버 실행 |
| `npm run build` | 프로덕션 빌드 |
| `npm run start` | 빌드 결과 서빙 |
| `npm run lint` | ESLint 실행 |
| `npx prisma studio` | DB GUI |
| `npx prisma migrate dev` | DB 스키마 변경 적용 |

---

## 🛡 로컬 보안 옵션 (선택)

기본 설정은 빠른 개발을 위해 모든 네트워크 인터페이스에 바인딩하지만, 카페·공유 와이파이 등 공유 네트워크에서는 다음 옵션으로 로컬 PC 외부 접근을 차단할 수 있습니다.

### A. 서버를 loopback에만 바인딩

```bash
# 기본 (모든 인터페이스 0.0.0.0)
npm run dev

# loopback 전용 (LAN 노출 X)
npm run dev:safe
```

`dev:safe`는 `next dev -H 127.0.0.1` 와 동일합니다. 같은 와이파이의 다른 기기에서 접근이 차단됩니다.

### Docker Postgres도 loopback에만 노출하기

기존 컨테이너를 재생성해주세요.

```bash
docker stop clientbrief-pg && docker rm clientbrief-pg
docker run -d --name clientbrief-pg \
  -e POSTGRES_PASSWORD=clientbrief \
  -e POSTGRES_USER=clientbrief \
  -e POSTGRES_DB=clientbrief \
  -p 127.0.0.1:5432:5432 \
  postgres:16
```

`-p 127.0.0.1:5432:5432` 가 핵심입니다. LAN 노출이 차단됩니다.

### B. GitHub repo를 private으로 (선택)

이 프로젝트의 GitHub repo가 public이면 코드(스키마, 시크릿 관리 방식 등)가 인터넷에 공개됩니다. `.env`는 `.gitignore`로 안전하지만, 코드 공개가 부담스럽다면:

1. GitHub repo 페이지 → **Settings**
2. 맨 아래 **Danger Zone** → **Change visibility** → **Make private**

### .env 보호 체크리스트

- `.env`가 `.gitignore`에 포함되어 있는지 (이 프로젝트는 OK)
- OneDrive·Dropbox·iCloud 동기화 폴더가 `.env`를 가져가지 않도록
- 운영 환경에서는 `ENCRYPTION_KEY`를 별도 시크릿 매니저(예: Vercel, Doppler, AWS Secrets Manager)에서 주입

---

## 🔒 보안 구현 메모

- **GitHub access token**은 `lib/encryption.ts` (AES-256-GCM)로 암호화 후 DB 저장
- **OAuth state**는 `lib/oauthState.ts`에서 HMAC-SHA256으로 서명, 10분 만료, 세션 email과 매칭 검증 → CSRF / account hijack 방지
- **권한 검증**은 `requireAuth` / `requireOrganization` 헬퍼로 통일 → 모든 라우트에서 `report.organizationId === currentOrg.id` 매칭 강제 (IDOR 방지)
- **이메일 HTML**은 `lib/markdown.ts`에서 `<script>`, `<iframe>`, 이벤트 핸들러 속성, `javascript:` URL 등을 제거
- **민감 패턴 마스킹**: PR/Issue 본문에 `api_key`, `Bearer ...`, `ghp_...`, `sk-...`, RSA private key 등이 보이면 `[REDACTED]` 처리 후 저장 (`lib/github.ts` `sanitizeText`)
- **에러 메시지 일원화**: `lib/api.ts` `handleApiError`가 내부 에러를 콘솔로만 로깅하고, 사용자에겐 미리 정의한 메시지만 반환

---

## 🛣 로드맵 (다음 개선 후보)

- [ ] GitHub Sync 비동기화 — 큰 레포에서 Vercel 10초 timeout 회피 (queue / cron)
- [ ] GitHub App 전환 — 현재 OAuth `repo` scope를 좁혀서 권한 최소화
- [ ] DOMPurify 기반 sanitizer로 강화
- [ ] `EmailRecipient` 모델 활용한 수신자 관리 UI
- [ ] Toast (Radix) 로 `alert()` 대체
- [ ] `GitHubEvent.updatedAtExternal`, `Report(organizationId, status)` 인덱스 추가
- [ ] 리포트 자동 생성 스케줄러 (매주 월요일 09:00 자동 draft 생성)
- [ ] 다국어 (i18n)

---

## 📝 라이선스

내부 프로젝트 — 별도 명시되기 전까지 외부 배포 금지.
