# VibeReview Uploader CLI 계획서

## 📋 프로젝트 개요

vibereview-uploader는 Claude Code 세션 파일(.jsonl)을 바이브리뷰 플랫폼으로 자동 업로드하는 npm 패키지입니다. 

**MVP 버전**: Claude Code 전용 지원
**향후 확장**: Codex, Gemini CLI, Cursor 등 다른 바이브코딩 도구 지원 예정

Claude Code가 `~/.claude/projects/` 폴더에 저장하는 세션 파일들을 자동 감지하여 팀 대시보드로 업로드합니다.

## 🎯 기존 vs 새 구조 비교

### 기존 vibe-uploader (구버전)
- 자체 API 서버 및 프로젝트 관리
- API 키 기반 인증
- 복잡한 프로젝트 생성/관리 API

### 새 vibereview-uploader (현재 프로젝트)
- **vibereview-api** 기존 업로드 API 활용
- **Supabase Auth JWT** 토큰 인증
- **working_directory** 기반 자동 프로젝트 구분
- **Database Trigger** 자동 정규화 (이미 구현됨)

## 🏗️ 아키텍처 설계

### CLI 도구 구조
```
vibereview-uploader (npm package)
├── CLI Interface (commander.js)
├── File Watcher (chokidar)
├── HTTP Client (fetch/axios)
├── Config Manager (JWT 토큰 관리)
└── Auth Manager (Supabase Auth)
```

### 데이터 플로우
```
1. Claude Code 세션 완료
   ↓
2. .jsonl 파일 생성 감지 (chokidar)
   ↓  
3. 파일 검증 및 메타데이터 추출
   ↓
4. vibereview-api로 업로드 (JWT 인증)
   ↓
5. 자동 정규화 및 통계 업데이트 (기존 시스템)
```

## 🚀 주요 기능 명세

### 1. 인증 시스템
```bash
# Supabase Auth 로그인 (브라우저 기반)
vibe-uploader login

# 토큰 상태 확인  
vibe-uploader auth status

# 로그아웃
vibe-uploader logout
```

### 2. Claude Code 세션 감시 (단순 업로드만)
```bash
# Claude Code 세션 폴더 자동 감시 (기본: ~/.claude/projects/)
vibe-uploader watch

# 백그라운드 실행  
vibe-uploader watch --daemon

# 감시 중지
vibe-uploader stop
```

**Claude Code 파일 구조:**
```
~/.claude/projects/
├── session-2025-01-15-14-30.jsonl
├── session-2025-01-15-16-45.jsonl  
├── session-2025-01-16-09-15.jsonl
└── ...
```

### 3. 수동 업로드
```bash
# 단일 파일 업로드
vibe-uploader upload ~/.claude/projects/session-2025-01-15.jsonl

# 폴더 내 모든 세션 파일
vibe-uploader upload ~/.claude/projects --all

# 최근 세션만 업로드  
vibe-uploader upload --recent 24h
```

### 4. 설정 관리
```bash
# 설정 확인
vibe-uploader config

# 서버 URL 설정
vibe-uploader config --server-url https://your-api.com

# Claude 폴더 경로 설정 (기본값 자동 감지)
vibe-uploader config --claude-path ~/.claude

# 자동 업로드 활성화/비활성화
vibe-uploader config --auto-upload true
```

### 5. 상태 확인 (업로드 통계만)
```bash
# 오늘의 업로드 통계
vibe-uploader status

# 업로드 히스토리
vibe-uploader history

# 상세 로그 (에러 디버깅용)
vibe-uploader logs --tail 50
```

## 🛠️ 기술 스택 및 의존성

### 핵심 의존성
```json
{
  "dependencies": {
    "commander": "^11.0.0",          // CLI 프레임워크
    "chokidar": "^3.5.3",           // 파일 시스템 감시
    "axios": "^1.6.0",              // HTTP 클라이언트
    "@supabase/supabase-js": "^2.38.0", // Supabase Auth
    "configstore": "^6.0.0",       // 설정 저장
    "ora": "^7.0.1",                // 로딩 스피너
    "chalk": "^5.3.0",              // 컬러 출력
    "boxen": "^7.1.1",              // 박스 출력
    "inquirer": "^9.2.0",           // 인터랙티브 프롬프트
    "form-data": "^4.0.0",          // 파일 업로드
    "mime-types": "^2.1.35",        // MIME 타입 감지
    "node-notifier": "^10.0.1"      // 데스크톱 알림
  }
}
```

### 개발 의존성
```json
{
  "devDependencies": {
    "@types/node": "^20.8.0",
    "@types/mime-types": "^2.1.4",
    "typescript": "^5.2.0",
    "tsx": "^4.0.0",
    "vitest": "^0.34.0",
    "pkg": "^5.8.1"                 // 바이너리 빌드용
  }
}
```

## 📁 디렉토리 구조

```
vibereview-uploader/
├── src/
│   ├── commands/
│   │   ├── auth.ts             # 로그인/로그아웃 명령
│   │   ├── upload.ts           # 업로드 명령
│   │   ├── watch.ts            # 파일 감시 명령
│   │   ├── config.ts           # 설정 관리 명령
│   │   └── status.ts           # 상태/히스토리 명령
│   ├── utils/
│   │   ├── auth-manager.ts     # Supabase Auth 관리
│   │   ├── file-watcher.ts     # 파일 감시 로직
│   │   ├── uploader.ts         # 업로드 로직
│   │   ├── config-manager.ts   # 설정 저장/로드
│   │   ├── logger.ts           # 로깅 시스템
│   │   └── claude-detector.ts  # Claude Code 파일 감지
│   ├── types/
│   │   ├── config.ts           # 설정 타입
│   │   ├── upload.ts           # 업로드 관련 타입
│   │   └── claude.ts           # Claude Code 타입
│   ├── cli.ts                  # CLI 진입점
│   └── index.ts                # 라이브러리 진입점
├── tests/                      # 테스트 파일들
├── docs/                       # 사용자 문서
├── package.json
├── tsconfig.json
└── README.md
```

## 🔧 핵심 구현 로직

### 1. Supabase Auth 통합
```typescript
// 브라우저 기반 로그인
async function authenticateUser() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google', // 또는 email/password
    options: {
      redirectTo: 'http://localhost:3333/auth/callback'
    }
  })
  
  // JWT 토큰을 안전하게 저장
  configManager.setToken(data.session.access_token)
}
```

### 2. Claude Code 세션 파일 감지
```typescript
// Claude Code 기본 세션 폴더
const CLAUDE_PROJECTS_PATH = path.join(os.homedir(), '.claude', 'projects')

// Claude Code 세션 파일 패턴
const CLAUDE_SESSION_PATTERNS = [
  /session-\d{4}-\d{2}-\d{2}.*\.jsonl$/,     // session-2025-01-15-14-30.jsonl
  /.*\.claude-session\.jsonl$/,               // project.claude-session.jsonl
  /claude-session-.*\.jsonl$/                 // claude-session-abc123.jsonl
]

// 프로젝트별 파일 감시
chokidar.watch(`${CLAUDE_PROJECTS_PATH}/**/*.jsonl`, {
  ignoreInitial: false,
  awaitWriteFinish: {
    stabilityThreshold: 2000,  // 파일 쓰기 완료 대기
    pollInterval: 100
  }
}).on('add', async (filePath) => {
  // 단순히 파일만 업로드 (프로젝트 구분 없이)
  await uploadClaudeSession(filePath)
})
```

### 3. API 연동
```typescript
// vibereview-api 업로드 엔드포인트 사용
async function uploadFile(filePath: string) {
  const formData = new FormData()
  formData.append('file', fs.createReadStream(filePath))
  formData.append('tool_name', 'claude-code')
  formData.append('session_date', extractDateFromPath(filePath))
  
  const response = await axios.post(
    `${serverUrl}/api/upload/file`,
    formData,
    {
      headers: {
        'Authorization': `Bearer ${jwt_token}`,
        'Content-Type': 'multipart/form-data'
      }
    }
  )
}
```

## 📦 NPM 패키지 설정

### package.json 구성
```json
{
  "name": "vibereview-uploader",
  "version": "1.0.0",
  "description": "Claude Code session uploader for VibeReview",
  "main": "dist/index.js",
  "bin": {
    "vibe-uploader": "dist/cli.js"
  },
  "type": "module",
  "engines": {
    "node": ">=18.0.0"
  },
  "keywords": ["claude-code", "ai", "analytics", "cli"],
  "repository": "https://github.com/your-org/vibereview-uploader"
}
```

### 빌드 및 배포
```bash
# TypeScript 빌드
npm run build

# 바이너리 패키징 (선택사항)
npm run package

# NPM 배포
npm publish

# 글로벌 설치
npm install -g vibereview-uploader
```

## 🎯 사용자 경험 (UX)

### 초기 설정 플로우
```bash
# 1. 설치
npm install -g vibereview-uploader

# 2. 로그인 (브라우저 자동 오픈)
vibe-uploader login
# → 브라우저에서 Supabase Auth 로그인  
# → CLI에서 "Login successful!" 메시지

# 3. 설정 확인 (Claude 폴더 자동 감지)
vibe-uploader config
# Claude Path: ~/.claude/projects/
# Server: https://your-api.vibereview.com
# User: goalle@example.com
# Auto-upload: enabled

# 4. Claude Code 세션 감시 시작
vibe-uploader watch
# Watching: ~/.claude/projects/
# Waiting for new Claude Code sessions...
```

### 일상적인 사용
```bash
# 한번만 실행하면 모든 Claude 프로젝트 감시
vibe-uploader watch --daemon

# 다양한 프로젝트에서 Claude Code 작업
cd ~/workspace/my-project
claude-code "implement user auth"

cd ~/workspace/another-project  
claude-code "fix bug in api"

# 자동 업로드 알림 (단순 업로드)
# ✅ Session uploaded: session-2025-01-15-14-30.jsonl
# ✅ Session uploaded: session-2025-01-15-16-45.jsonl  
# 📊 View dashboard: https://vibereview.com/

# 업로드 통계 확인
vibe-uploader status
# 📈 Today: 5 sessions uploaded
# 🔄 Last upload: 2 minutes ago
# 📁 Total files uploaded: 47
```

## 🔧 구현 우선순위

### Phase 1: 기본 CLI (2주)
- [x] 프로젝트 구조 설계 완료
- [ ] 기본 CLI 프레임워크 (commander.js)
- [ ] 설정 관리 시스템
- [ ] Supabase Auth 통합
- [ ] 단일 파일 업로드 기능

### Phase 2: 자동화 (2주)  
- [ ] 파일 시스템 감시 (chokidar)
- [ ] Claude Code 파일 패턴 인식
- [ ] 백그라운드 데몬 모드
- [ ] 진행률 표시 및 알림

### Phase 3: 고급 기능 (1주)
- [ ] 배치 업로드
- [ ] 상태/히스토리 명령
- [ ] 에러 처리 및 재시도
- [ ] 로깅 시스템

### Phase 4: 배포 준비 (1주)
- [ ] NPM 패키지 최적화
- [ ] 문서 및 예제
- [ ] 바이너리 빌드 (pkg)
- [ ] CI/CD 파이프라인

## 🎨 사용자 인터페이스 디자인

### CLI 출력 스타일
```bash
vibe-uploader watch
┌─────────────────────────────────────────┐
│                                         │
│   🎯 VibeReview Uploader v1.0.0         │
│                                         │
│   📁 Workspace: /Users/goalle/project   │
│   👤 User: goalle@example.com           │
│   🌐 Server: api.vibereview.com         │
│                                         │
└─────────────────────────────────────────┘

🔍 Watching for Claude Code sessions...

⏰ 14:30:15 📄 Detected: session-2025-01-15.jsonl
⏰ 14:30:16 🚀 Uploading... [████████████████████] 100%
⏰ 14:30:17 ✅ Upload successful! 
           📊 Session: 45 prompts, 2,340 tokens
           🔗 View: https://vibereview.com/sessions/abc123
```

### 에러 처리 UX
```bash
❌ Upload failed: Authentication expired
💡 Please run: vibe-uploader login

❌ Upload failed: Network error
🔄 Retrying in 5 seconds... (2/3 attempts)

⚠️  Session file appears corrupted
📁 File: /path/to/session.jsonl
🛠️  Run: vibe-uploader upload --force /path/to/session.jsonl
```

## 📊 현재 바이브리뷰 API 연동

### 사용할 기존 엔드포인트
```typescript
// 1. 파일 업로드
POST /api/upload/file
Content-Type: multipart/form-data
Authorization: Bearer <jwt_token>

// 2. 업로드 상태 확인
GET /api/upload/status/:fileId
Authorization: Bearer <jwt_token>

// 3. 사용자 통계 조회 (선택사항)
GET /api/metadata/stats
Authorization: Bearer <jwt_token>
```

### 인증 플로우
```typescript
// Supabase Auth 사용
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// 로그인
const { data, error } = await supabase.auth.signInWithOAuth({
  provider: 'google'
})

// JWT 토큰 저장
configManager.set('auth.token', data.session.access_token)
configManager.set('auth.user', data.user)
```

## 🔒 보안 고려사항

### 토큰 관리
- OS별 안전한 키체인 저장 (keytar)
- 토큰 만료 감지 및 자동 갱신
- 로그아웃 시 로컬 토큰 완전 삭제

### 파일 보안
- 업로드 전 민감 정보 스캔
- API 키, 비밀번호 패턴 감지
- 사용자 확인 후 업로드

### 네트워크 보안
- HTTPS 강제 사용
- 요청 타임아웃 설정
- 재시도 시 백오프 전략


이 계획으로 현재 바이브리뷰 프로젝트와 완벽하게 통합되는 CLI 도구를 만들 수 있을 것 같습니다!