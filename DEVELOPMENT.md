# VibeReview Uploader CLI 개발 가이드

## API 문서 참조

### vibereview-api 문서 위치
- **로컬 파일**: `/Users/goalle/vibework/vibereview/vibereview-api/docs/api`
- **Swagger UI**: API 서버 실행 후 `{서버URL}/docs/` 경로
- **예시**: `https://vibereview-api-production.up.railway.app/docs/`

### 주요 API 엔드포인트

#### 인증 관련
- `POST /api/api-keys/verify` - API key 검증
  ```json
  Request: { "api_key": "your-api-key" }
  Response: { "success": true, "user": {...} }
  ```

#### 파일 업로드
- `POST /api/upload/file` - 단일 파일 업로드
- `POST /api/upload/batch` - 배치 파일 업로드  
- `GET /api/upload/status/{fileId}` - 업로드 상태 확인

#### 시스템
- `GET /health` - 서버 헬스체크
- `GET /api/info` - 서버 정보 및 지원 기능

## 개발 및 테스트

### 로컬 개발
```bash
# CLI 개발 모드 실행
npm run dev -- <command>

# 예시
npm run dev init
npm run dev login
npm run dev status
```

### 글로벌 링크 테스트
```bash
# 로컬 패키지를 글로벌로 링크
npm link

# 테스트
vibe-uploader --help
vibe-uploader init
```

### 디버깅
- 로그 파일: `~/.vibereview-uploader/logs/uploader.log`
- 설정 파일: `~/.config/configstore/vibereview-uploader.json`

## API 서버 연동 체크리스트

1. **서버 실행 확인**: `GET {서버}/health` 응답 200
2. **API 문서 확인**: `{서버}/docs/` 접근 가능
3. **API key 생성**: VibeReview 웹에서 API key 발급
4. **인증 테스트**: `POST /api/api-keys/verify` 성공
5. **업로드 테스트**: `POST /api/upload/file` 성공