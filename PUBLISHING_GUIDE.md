# NPM 패키지 배포 가이드

## 🚀 npm에 패키지 배포하기

### 1단계: NPM 계정 준비

```bash
# NPM 계정 생성 (없는 경우)
# https://www.npmjs.com/signup 에서 계정 생성

# NPM에 로그인
npm login

# 로그인 확인
npm whoami
```

### 2단계: 패키지 이름 확인

```bash
# 패키지 이름이 사용 가능한지 확인
npm view @secondteam/vibereview-uploader
```

### 3단계: 최종 테스트

```bash
# 빌드 테스트
npm run build

# 패키지 내용 확인
npm pack --dry-run

# 로컬 테스트 (선택사항)
npm pack
npm install -g vibereview-uploader-1.0.0.tgz
vibe-uploader --help
```

### 4단계: 배포

```bash
# 첫 배포
npm publish

# 이후 버전 업그레이드 시
npm version patch  # 1.0.0 -> 1.0.1
npm version minor  # 1.0.0 -> 1.1.0  
npm version major  # 1.0.0 -> 2.0.0

# 그 후 배포
npm publish
```

## ✅ 배포 전 체크리스트

- [ ] `package.json`에 필수 필드 모두 포함
- [ ] `LICENSE` 파일 존재
- [ ] `README.md` 최신 상태
- [ ] `.npmignore` 설정 완료
- [ ] 빌드 성공 (`npm run build`)
- [ ] 테스트 통과 (`npm test`)
- [ ] NPM 로그인 상태 확인 (`npm whoami`)
- [ ] 패키지 이름 중복 확인

## 🔧 배포 후 작업

### 사용자들이 설치할 수 있도록:
```bash
npm install -g vibereview-uploader
```

### GitHub Release 태그 생성 (권장):
```bash
git tag v1.0.0
git push origin v1.0.0
```

### NPM 패키지 페이지 확인:
`https://www.npmjs.com/package/vibereview-uploader`

## ⚠️ 주의사항

1. **패키지 이름**: `vibereview-uploader`가 이미 사용 중일 수 있음
2. **스코프 사용 권장**: `@vibereview/uploader` 같은 형태
3. **버전 관리**: Semantic Versioning 준수
4. **보안**: 민감한 정보가 포함되지 않았는지 확인

## 🏷️ 스코프 패키지로 배포하기 (권장)

```json
{
  "name": "@vibereview/uploader",
  "version": "1.0.0"
}
```

스코프 패키지 배포:
```bash
# 퍼블릭으로 배포
npm publish --access public

# 프라이빗으로 배포 (유료 계정 필요)
npm publish
```

## 📦 설치 방법 (배포 후)

```bash
# 글로벌 설치
npm install -g vibereview-uploader

# 또는 스코프 패키지인 경우
npm install -g @vibereview/uploader
```

## 🔄 업데이트 배포 과정

```bash
# 1. 코드 변경 후
npm run build
npm test

# 2. 버전 업그레이드
npm version patch

# 3. 배포
npm publish

# 4. Git 태그 푸시
git push origin --tags
```