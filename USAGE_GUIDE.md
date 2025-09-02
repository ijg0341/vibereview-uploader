# VibeReview Uploader 사용법 가이드

## 🎯 시작하기 전에

VibeReview Uploader는 Claude Code 세션 파일을 VibeReview API 서버에 자동으로 업로드하는 CLI 도구입니다.

### 준비 사항
- Node.js 18 이상
- VibeReview API 서버 접근 권한
- Claude Code 사용 경험 (세션 파일 생성용)

## 🚀 설치 및 초기 설정

### 1단계: 설치
```bash
# ✅ NPM에서 전역 설치 (배포 완료!)
npm install -g vibereview-uploader

# 설치 확인
vibe-uploader --version

# 또는 개발 환경에서 빌드
git clone https://github.com/SecondTeam/vibereview-uploader.git
cd vibereview-uploader
npm install
npm run build
```

### 2단계: 초기 설정
```bash
vibe-uploader init
```
- VibeReview API 서버 URL 설정
- Claude Code 프로젝트 폴더 경로 설정 (기본: `~/.claude/projects`)
- 자동 업로드 옵션 설정

### 3단계: 로그인
```bash
vibe-uploader login
```
- API Key 입력 (VibeReview 웹사이트에서 발급)
- 인증 정보 자동 저장

## 📤 업로드 방법

### 전체 세션 업로드 (추천)
```bash
# 모든 Claude Code 세션 파일 한 번에 업로드
vibe-uploader upload-all

# 최근 24시간 파일만 업로드
vibe-uploader upload-all --recent 24h

# 최근 7일 파일만 업로드  
vibe-uploader upload-all --recent 7d

# 미리보기 모드 (실제 업로드 안함)
vibe-uploader upload-all --dry-run
```

### 개별 파일 업로드
```bash
# 특정 파일 업로드
vibe-uploader upload path/to/session.jsonl

# 강제 업로드 (검증 실패 파일도 업로드)
vibe-uploader upload session.jsonl --force
```

### 대량 파일 업로드
```bash
# 다른 디렉토리 지정
vibe-uploader upload-all --directory ~/my-claude-sessions

# 검증 실패 파일도 포함
vibe-uploader upload-all --force
```

## ⚙️ 설정 관리

### 현재 설정 확인
```bash
vibe-uploader config
```

### 설정 변경
```bash
# 서버 URL 변경
vibe-uploader config --server-url https://your-api.vibereview.com

# Claude Code 경로 변경
vibe-uploader config --claude-path ~/custom/claude/path

# 자동 업로드 활성화/비활성화
vibe-uploader config --auto-upload true
```

## 📊 상태 모니터링

### 전체 상태 확인
```bash
vibe-uploader status
```
표시 내용:
- 업로드 통계
- 마지막 업로드 시간
- 서버 연결 상태
- 인증 상태

### 업로드 히스토리
```bash
vibe-uploader history
```

### 상세 로그
```bash
# 최근 50개 로그 표시
vibe-uploader logs

# 최근 100개 로그 표시
vibe-uploader logs --tail 100
```

### 인증 상태 확인
```bash
vibe-uploader auth
```

## 🔧 일반적인 사용 시나리오

### 시나리오 1: 처음 사용하는 경우
```bash
# 1. 초기 설정
vibe-uploader init

# 2. 로그인
vibe-uploader login

# 3. 전체 세션 업로드
vibe-uploader upload-all

# 4. 상태 확인
vibe-uploader status
```

### 시나리오 2: 정기적인 업로드
```bash
# 최근 작업한 세션만 업로드
vibe-uploader upload-all --recent 1d

# 상태 확인
vibe-uploader status
```

### 시나리오 3: 팀 설정 변경
```bash
# 새로운 서버로 변경
vibe-uploader config --server-url https://new-server.com

# 재로그인
vibe-uploader logout
vibe-uploader login
```

## 🗂️ 지원하는 파일 형식

자동으로 감지되는 Claude Code 세션 파일:
- `session-YYYY-MM-DD-*.jsonl`
- `*.claude-session.jsonl`
- `claude-session-*.jsonl`
- `*-session-*.jsonl`

지원 형식:
- **JSONL**: Line-delimited JSON (주 형식)
- **JSON**: 표준 JSON 배열
- 자동 형식 감지

## 📋 업로드되는 데이터

각 세션 파일에서 추출되는 정보:
- **세션 정보**: 시작/종료 시간, 작업 디렉토리, 도구 이름
- **상호작용**: 프롬프트, 응답, 토큰 수
- **사용 통계**: 총 토큰, 상호작용 수, 세션 지속 시간
- **사용된 도구**: Claude Code 도구 목록 (Read, Write, Bash 등)

## ⚠️ 문제 해결

### 인증 오류
```bash
# 설정 확인
echo $SUPABASE_URL
echo $SUPABASE_ANON_KEY

# 재로그인
vibe-uploader logout
vibe-uploader login
```

### 파일을 찾을 수 없는 경우
```bash
# Claude Code 경로 확인
vibe-uploader config

# 경로 업데이트
vibe-uploader config --claude-path ~/.claude/projects
```

### 업로드 실패
```bash
# 상태 및 로그 확인
vibe-uploader status
vibe-uploader logs --tail 20

# 강제 업로드 시도
vibe-uploader upload session.jsonl --force
```

### 서버 연결 문제
```bash
# 서버 URL 확인
vibe-uploader config

# 새로운 서버 URL 설정
vibe-uploader config --server-url https://correct-server.com
```

## 🔒 보안 및 개인정보

- **안전한 인증**: API 키 기반 인증, 비밀번호 저장 없음
- **토큰 관리**: JWT 토큰을 시스템 키체인에 안전하게 저장
- **파일 검증**: 민감한 정보 패턴 자동 스캔
- **팀 격리**: 행 수준 보안으로 팀 데이터 분리

## 💡 팁 및 모범 사례

### 효율적인 사용법
1. **정기적인 업로드**: `upload-all --recent 1d`로 매일 업로드
2. **미리보기 사용**: 대량 업로드 전 `--dry-run`으로 확인
3. **로그 모니터링**: 문제 발생 시 `vibe-uploader logs` 확인

### 자동화 설정
```bash
# 일일 업로드 cron 작업 (예시)
0 9 * * * /usr/local/bin/vibe-uploader upload-all --recent 1d
```

### 성능 최적화
- 대용량 파일은 개별 업로드 권장
- 네트워크 상태 확인 후 대량 업로드 실행
- 실패한 파일은 `--force` 옵션으로 재시도

## 🛠️ 개발자 정보

### 설정 파일 위치
- **macOS**: `~/.config/configstore/vibereview-uploader.json`
- **Linux**: `~/.config/configstore/vibereview-uploader.json`
- **Windows**: `%APPDATA%\configstore\vibereview-uploader.json`

### 디버그 모드
```bash
NODE_ENV=development vibe-uploader upload-all
```

### 빌드 명령어
```bash
npm run build     # TypeScript 빌드
npm run dev       # 개발 모드 실행
npm test          # 테스트 실행
npm run package   # 독립 실행 파일 생성
```

## 📞 지원 및 피드백

- **NPM 패키지**: https://www.npmjs.com/package/vibereview-uploader
- **GitHub 저장소**: https://github.com/SecondTeam/vibereview-uploader
- **버그 리포트**: [GitHub Issues](https://github.com/SecondTeam/vibereview-uploader/issues)
- **기능 요청**: [GitHub Discussions](https://github.com/SecondTeam/vibereview-uploader/discussions)
- **Claude Code 문서**: https://docs.anthropic.com/claude-code

## 🎉 NPM 배포 완료!

**vibereview-uploader** v1.0.0이 npm에 성공적으로 배포되었습니다!

### 🚀 간편한 설치
```bash
npm install -g vibereview-uploader
vibe-uploader --help
```

### 📊 패키지 정보
- **패키지명**: vibereview-uploader
- **버전**: 1.0.0
- **크기**: 55.5 kB
- **제작**: SecondTeam

---

*이 가이드는 VibeReview Uploader v1.0.0 (NPM 배포 버전)을 기준으로 작성되었습니다.*