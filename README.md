# VibeReview Uploader CLI

Claude Code session uploader for VibeReview platform - Automatically monitor and upload your Claude Code sessions for team analytics and insights.

## 🚀 Quick Start

### Installation

```bash
npm install -g vibereview-uploader
```

### Initial Setup

1. **초기 설정** (vibereview-api 서버 연결):
   ```bash
   vibe-uploader init
   ```

2. **로그인** (OAuth 또는 API Key):
   ```bash
   vibe-uploader login
   ```

3. **Claude Code 세션 감시 시작**:
   ```bash
   vibe-uploader watch
   ```

끝! Claude Code 세션이 자동으로 VibeReview에 업로드됩니다.

## 📋 Features

- **🔐 유연한 인증**: OAuth (Google/GitHub) 또는 API Key 인증 지원
- **👁️ 자동 감시**: Claude Code 프로젝트 폴더의 새 세션 자동 감지
- **📤 스마트 업로드**: 자동 파일 검증 및 메타데이터 추출
- **🚀 데몬 모드**: 백그라운드 감시 프로세스
- **⚙️ 설정 관리**: 쉬운 초기 설정 및 커스터마이징
- **📊 업로드 통계**: 업로드 히스토리 및 통계 추적
- **🛠️ 수동 업로드**: 개별 파일 또는 배치 업로드

## 🎯 Commands

### 초기 설정

```bash
# 처음 설치 후 필수 실행 (서버 URL 설정)
vibe-uploader init

# 설정 초기화 (문제 해결용)
vibe-uploader config --reset
```

### 인증

```bash
# 로그인 (OAuth 또는 API Key 선택)
vibe-uploader login

# 인증 상태 확인  
vibe-uploader auth

# 로그아웃
vibe-uploader logout
```

### File Monitoring

```bash
# Start watching for new Claude Code sessions (foreground)
vibe-uploader watch

# Start in daemon mode (background)
vibe-uploader watch --daemon

# Stop daemon
vibe-uploader stop
```

### Manual Upload

```bash
# Upload a single session file
vibe-uploader upload path/to/session.jsonl

# Upload all sessions in Claude projects folder
vibe-uploader upload --all

# Upload recent sessions (last 24 hours, 7 days, etc.)
vibe-uploader upload --recent 24h
vibe-uploader upload --recent 7d

# Force upload even if file validation fails
vibe-uploader upload session.jsonl --force
```

### Configuration

```bash
# View current configuration
vibe-uploader config

# Set server URL
vibe-uploader config --server-url https://your-api.vibereview.com

# Set Claude Code projects path (default: ~/.claude/projects)
vibe-uploader config --claude-path ~/my-claude-sessions

# Enable/disable automatic upload
vibe-uploader config --auto-upload true
```

### Status & Monitoring

```bash
# Show overall status and statistics  
vibe-uploader status

# Show upload history
vibe-uploader history

# Show recent logs (default: last 50 entries)
vibe-uploader logs [--tail 100]
```

## 🔧 Configuration

The CLI stores configuration in your system's config directory:
- **macOS**: `~/.config/configstore/vibereview-uploader.json`
- **Linux**: `~/.config/configstore/vibereview-uploader.json`  
- **Windows**: `%APPDATA%\configstore\vibereview-uploader.json`

### Default Settings

```json
{
  "server": {
    "url": "https://api.vibereview.com"
  },
  "claude": {
    "path": "~/.claude/projects"
  },
  "upload": {
    "autoUpload": true
  }
}
```

## 🗂️ Claude Code Session Files

The uploader automatically detects Claude Code session files matching these patterns:

- `session-YYYY-MM-DD-*.jsonl`
- `*.claude-session.jsonl`
- `claude-session-*.jsonl`
- `*-session-*.jsonl`

### Supported Formats

- **JSONL**: Line-delimited JSON (primary format)
- **JSON**: Standard JSON arrays
- **Auto-detection**: Intelligent parsing of different Claude Code formats

## 📊 What Gets Uploaded

For each session file, the following metadata is extracted and uploaded:

- **Session Information**: Start/end time, working directory, tool name
- **Interactions**: Prompts, responses, token counts
- **Usage Statistics**: Total tokens, interaction count, session duration
- **Tools Used**: List of Claude Code tools utilized (Read, Write, Bash, etc.)

## 🔒 Security & Privacy

- **Secure Authentication**: OAuth-based login, no password storage
- **Token Management**: JWT tokens stored securely in system keychain
- **File Validation**: Automatic scanning for sensitive information patterns
- **Team Isolation**: Row-level security ensures team data separation

## 🚧 Development

### Prerequisites

- Node.js 18+
- TypeScript 5+
- Supabase project with authentication configured

### Setup

```bash
# Clone the repository
git clone https://github.com/your-org/vibereview-uploader.git
cd vibereview-uploader

# Install dependencies
npm install

# Set up environment variables
export SUPABASE_URL="your-supabase-url"
export SUPABASE_ANON_KEY="your-supabase-anon-key"

# Build TypeScript
npm run build

# Run in development mode
npm run dev -- --help
```

### Scripts

```bash
npm run build     # Build TypeScript to dist/
npm run dev       # Run with tsx (TypeScript execution)
npm test          # Run tests with vitest
npm run package   # Build standalone binaries with pkg
```

## 📋 Troubleshooting

### Common Issues

**Authentication Errors**
```bash
# Make sure Supabase credentials are set
echo $SUPABASE_URL
echo $SUPABASE_ANON_KEY

# Try logging in again
vibe-uploader logout
vibe-uploader login
```

**File Not Found Errors**
```bash
# Check Claude Code path
vibe-uploader config

# Update if needed
vibe-uploader config --claude-path ~/.claude/projects
```

**Upload Failures**
```bash
# Check authentication and server status
vibe-uploader status

# View recent logs for error details  
vibe-uploader logs --tail 20

# Try manual upload with force flag
vibe-uploader upload session.jsonl --force
```

**Daemon Issues**
```bash
# Check daemon status
vibe-uploader status

# Stop and restart daemon
vibe-uploader stop
vibe-uploader watch --daemon
```

### Debug Mode

Set `NODE_ENV=development` for verbose logging:

```bash
NODE_ENV=development vibe-uploader watch
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Run tests: `npm test`
5. Build: `npm run build`
6. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details.

## 🔗 Links

- [VibeReview Platform](https://vibereview.com)
- [Claude Code Documentation](https://docs.anthropic.com/claude-code)
- [Issues & Bug Reports](https://github.com/your-org/vibereview-uploader/issues)