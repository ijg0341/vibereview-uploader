# VibeReview Uploader CLI

Claude Code session uploader for VibeReview platform - Automatically monitor and upload your Claude Code sessions for team analytics and insights.

## 🚀 Quick Start

### Installation

✅ **Now available on npm:**

```bash
# Install globally from npm
npm install -g vibereview-uploader

# Verify installation
vibe-uploader --version
```

### Initial Setup

1. **초기 설정** (vibereview-api 서버 연결):
   ```bash
   vibe-uploader init
   ```

2. **로그인** (API Key):
   ```bash
   vibe-uploader login
   ```

3. **Claude Code 세션 업로드**:
   ```bash
   vibe-uploader upload-all
   ```

끝! 모든 Claude Code 세션이 VibeReview에 업로드됩니다.

## 📋 Features

- **🔐 간편한 인증**: API Key 기반 인증
- **📤 스마트 업로드**: 자동 파일 검증 및 메타데이터 추출
- **🗂️ 대량 업로드**: 전체 Claude Code 세션 한번에 업로드
- **⚙️ 설정 관리**: 쉬운 초기 설정 및 서버 연결
- **📊 업로드 통계**: 업로드 히스토리 및 통계 추적
- **🛠️ 유연한 업로드**: 개별 파일, 전체, 최근 파일 등 다양한 방식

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
# 로그인 (API Key)
vibe-uploader login

# 인증 상태 확인  
vibe-uploader auth

# 로그아웃
vibe-uploader logout
```

### 파일 업로드

```bash
# 단일 파일 업로드
vibe-uploader upload path/to/session.jsonl

# 전체 Claude 세션 업로드 (추천!)
vibe-uploader upload-all

# 최근 파일만 업로드
vibe-uploader upload-all --recent 24h
vibe-uploader upload-all --recent 7d

# 다른 디렉토리 지정
vibe-uploader upload-all --directory ~/my-claude-sessions

# 업로드할 파일 미리보기 (실제 업로드 안함)
vibe-uploader upload-all --dry-run

# 검증 실패 파일도 강제 업로드
vibe-uploader upload-all --force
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

- **Secure Authentication**: API Key-based authentication, no password storage
- **Token Management**: Credentials stored securely in system config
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
git clone https://github.com/SecondTeam/vibereview-uploader.git
cd vibereview-uploader

# Install dependencies
npm install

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

### Debug Mode

Set `NODE_ENV=development` for verbose logging:

```bash
NODE_ENV=development vibe-uploader upload-all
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

- **NPM Package**: [vibereview-uploader](https://www.npmjs.com/package/vibereview-uploader)
- **GitHub Repository**: [SecondTeam/vibereview-uploader](https://github.com/SecondTeam/vibereview-uploader)
- **Issues & Bug Reports**: [GitHub Issues](https://github.com/SecondTeam/vibereview-uploader/issues)
- **Claude Code Documentation**: [Official Docs](https://docs.anthropic.com/claude-code)