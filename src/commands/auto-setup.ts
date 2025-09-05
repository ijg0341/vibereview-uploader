import chalk from 'chalk';
import boxen from 'boxen';
import inquirer from 'inquirer';
import crypto from 'crypto';
import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs/promises';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';
import { InitCommand } from './init.js';
import { ClaudeDetector } from '../utils/claude-detector.js';
import { Uploader } from '../utils/uploader.js';

interface AutoSetupOptions {
  name: string;
  serverUrl?: string;
}

export class AutoSetupCommand {
  private config: ConfigManager;
  private logger: Logger;
  private init: InitCommand;
  private uploader?: Uploader;

  constructor() {
    this.config = new ConfigManager();
    this.logger = new Logger();
    this.init = new InitCommand();
  }

  /**
   * Perform complete auto setup: signup -> config -> login -> 24h upload
   */
  async run(options: AutoSetupOptions): Promise<void> {
    try {
      console.log(boxen(`🚀 VibeReview 자동 설정\n\n모든 과정을 한 번에 수행합니다:\n• 회원가입 (더미 정보)\n• API 서버 연결\n• API 키 자동 발급\n• 자동 로그인\n• 24시간 내 파일 업로드`, {
        padding: 1,
        margin: 1,
        borderStyle: 'double',
        borderColor: 'cyan'
      }));

      // Step 1: 사용자 이름 확인
      console.log(chalk.blue('\n📝 Step 1: 사용자 정보 확인'));
      console.log(chalk.gray(`사용자 이름: ${options.name}`));

      // Step 2: API 서버 설정
      console.log(chalk.blue('\n🔧 Step 2: API 서버 설정'));
      await this.setupServer(options.serverUrl);

      // Step 3: 회원가입 및 API 키 발급
      console.log(chalk.blue('\n👤 Step 3: 회원가입 및 API 키 발급'));
      const apiKey = await this.signupAndGetApiKey(options.name);

      // Step 4: 자동 로그인
      console.log(chalk.blue('\n🔐 Step 4: 자동 로그인'));
      await this.autoLogin(apiKey, options.name);

      // Step 5: 24시간 내 파일 업로드
      console.log(chalk.blue('\n📤 Step 5: 24시간 내 파일 업로드'));
      await this.upload24Hours();

      // 완료 메시지
      console.log(boxen(`🎉 자동 설정이 완료되었습니다!\n\n✅ 회원가입 완료\n✅ API 키 발급 완료\n✅ 로그인 완료\n✅ 24시간 내 파일 업로드 완료\n\n이제 새로운 Claude Code 세션이 자동으로 업로드됩니다.`, {
        padding: 1,
        margin: 1,
        borderStyle: 'double',
        borderColor: 'green'
      }));

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ 자동 설정 실패: ${errorMessage}`));
      console.log(chalk.yellow('\n💡 개별 명령어로 수동 설정을 시도해보세요:'));
      console.log(chalk.gray('  vibe-uploader init     # 서버 설정'));
      console.log(chalk.gray('  vibe-uploader login    # 로그인'));
      console.log(chalk.gray('  vibe-uploader upload   # 파일 업로드'));
      process.exit(1);
    }
  }

  /**
   * Setup server configuration
   */
  private async setupServer(serverUrl?: string): Promise<void> {
    const url = serverUrl || 'https://api.vibereview.com';
    
    console.log(chalk.gray(`서버 URL: ${url}`));
    
    // Use the existing init command logic but skip prompts
    this.config.setServerUrl(url);
    this.config.setClaudePath(this.config.getClaudePath()); // Use default
    this.config.setAutoUpload(true);
    
    console.log(chalk.green('✅ 서버 설정 완료'));
  }

  /**
   * Signup with dummy data and get API key
   */
  private async signupAndGetApiKey(name: string): Promise<string> {
    try {
      // Generate dummy email and password
      const timestamp = Date.now();
      const randomId = crypto.randomBytes(4).toString('hex');
      // Clean name for email format: only alphanumeric characters
      const cleanName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const dummyEmail = `${cleanName || 'user'}${randomId}@vibereview-dummy.com`;
      const dummyPassword = crypto.randomBytes(16).toString('hex');

      console.log(chalk.gray(`더미 이메일: ${dummyEmail}`));
      console.log(chalk.gray('더미 비밀번호: (자동 생성됨)'));

      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('서버 URL이 설정되지 않았습니다');
      }

      // Real API signup
      console.log(chalk.blue('🔄 회원가입 진행 중...'));
      
      const signupResponse = await axios.post(`${serverUrl}/api/auth/signup`, {
        email: dummyEmail,
        password: dummyPassword,
        full_name: name
      }, {
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (!signupResponse.data.success) {
        throw new Error(signupResponse.data.message || 'Signup failed');
      }

      console.log(chalk.green('✅ 회원가입 완료'));

      // Login to get JWT token
      console.log(chalk.blue('🔄 로그인 중...'));
      const loginResponse = await axios.post(`${serverUrl}/api/auth/login`, {
        email: dummyEmail,
        password: dummyPassword
      }, {
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (!loginResponse.data.success) {
        throw new Error(loginResponse.data.message || 'Login failed');
      }

      const jwtToken = loginResponse.data.data.access_token;
      console.log(chalk.green('✅ 로그인 완료'));

      // Create API key
      console.log(chalk.blue('🔄 API 키 발급 중...'));
      const apiKeyResponse = await axios.post(`${serverUrl}/api/api-keys`, {
        name: `Auto Setup Key - ${name}`,
        description: '자동 설정으로 생성된 API 키'
      }, {
        headers: {
          'Authorization': `Bearer ${jwtToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (!apiKeyResponse.data.success) {
        throw new Error(apiKeyResponse.data.message || 'API key creation failed');
      }

      const apiKey = apiKeyResponse.data.data.api_key;
      
      console.log(chalk.green('✅ API 키 자동 발급 완료'));
      console.log(chalk.gray(`API 키: ${apiKey.substring(0, 16)}...`));

      return apiKey;

    } catch (error) {
      if (axios.isAxiosError(error)) {
        const errorMessage = error.response?.data?.message || error.message;
        throw new Error(`회원가입 실패: ${errorMessage}`);
      }
      throw new Error(`회원가입 실패: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Auto login with API key
   */
  private async autoLogin(apiKey: string, userName: string): Promise<void> {
    try {
      if (!this.config.isServerConfigured()) {
        throw new Error('서버가 설정되지 않았습니다');
      }

      const auth = new AuthManager(this.config, this.logger);
      
      console.log(chalk.blue('🔄 API 키로 자동 로그인 중...'));
      
      // Store the API key first
      this.config.setApiKey(apiKey);
      
      // Verify API key by trying to use it
      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('서버 URL이 설정되지 않았습니다');
      }

      const verifyResponse = await axios.post(`${serverUrl}/api/api-keys/verify`, {
        api_key: apiKey
      }, {
        timeout: 5000,
        validateStatus: (status) => status < 500
      });

      if (!verifyResponse.data.success) {
        throw new Error('API 키 인증에 실패했습니다');
      }

      // Create user object from API response
      const userData = verifyResponse.data.data;
      const user = {
        id: userData.user_id,
        email: userData.name || `user-${userData.user_id.slice(0, 8)}`,
        name: userName
      };
      
      // Store the credentials
      this.config.setUser(user);
      this.config.set('auth.method', 'apikey');
      
      console.log(chalk.green('✅ 자동 로그인 완료'));
      console.log(chalk.gray(`사용자 인증 완료: ${user.email}`));

    } catch (error) {
      if (axios.isAxiosError(error)) {
        const errorMessage = error.response?.data?.message || error.message;
        throw new Error(`자동 로그인 실패: ${errorMessage}`);
      }
      throw new Error(`자동 로그인 실패: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Upload files created within the last 24 hours
   */
  private async upload24Hours(): Promise<void> {
    try {
      const detector = new ClaudeDetector();
      
      console.log(chalk.blue('🔍 24시간 내 Claude Code 세션 검색 중...'));
      
      // Get Claude path
      const claudePath = this.config.getClaudePath();
      if (!claudePath) {
        throw new Error('Claude 경로가 설정되지 않았습니다');
      }

      // Find recent sessions (within 24 hours)
      const recentSessions = detector.findRecentSessionFiles('24h', claudePath);

      if (recentSessions.length === 0) {
        console.log(chalk.yellow('⚠️  24시간 내 새로운 Claude Code 세션이 없습니다'));
        console.log(chalk.gray('새로운 세션이 생성되면 자동으로 업로드됩니다.'));
        return;
      }

      console.log(chalk.green(`✅ ${recentSessions.length}개의 최근 세션을 찾았습니다`));

      const serverUrl = this.config.getServerUrl();
      const apiKey = this.config.getApiKey();
      
      if (!serverUrl || !apiKey) {
        throw new Error('서버 URL 또는 API 키가 설정되지 않았습니다');
      }

      // Upload each recent session
      let successCount = 0;
      for (const sessionFile of recentSessions) {
        try {
          console.log(chalk.blue(`📤 업로드 중: ${sessionFile.split('/').pop()}`));
          
          // Real file upload
          const formData = new FormData();
          
          // Read file and append to FormData
          const fileBuffer = await fs.readFile(sessionFile);
          formData.append('file', fileBuffer, {
            filename: sessionFile.split('/').pop(),
            contentType: 'application/jsonl'
          });
          
          // Add metadata
          const projectPath = sessionFile.replace(/\/[^\/]*$/, ''); // Remove filename to get project path
          formData.append('metadata', JSON.stringify({
            project_path: projectPath,
            tool_name: 'claude-code'
          }));

          const uploadResponse = await axios.post(`${serverUrl}/api/upload/file`, formData, {
            headers: {
              'Authorization': `ApiKey ${apiKey}`,
              ...formData.getHeaders()
            },
            timeout: 30000,
            validateStatus: (status) => status < 500
          });

          console.log(chalk.gray(`  Upload Response: ${JSON.stringify(uploadResponse.data, null, 2)}`));
          
          if (!uploadResponse.data.success) {
            throw new Error(uploadResponse.data.message || 'Upload failed');
          }
          
          successCount++;
          console.log(chalk.green(`✅ 업로드 완료: ${sessionFile.split('/').pop()}`));
          
        } catch (error) {
          let errorMsg = 'Unknown error';
          
          if (axios.isAxiosError(error)) {
            if (error.response) {
              // 서버 응답이 있는 경우
              console.log(chalk.gray(`  Status: ${error.response.status}`));
              console.log(chalk.gray(`  Response: ${JSON.stringify(error.response.data, null, 2)}`));
              errorMsg = error.response.data?.message || `HTTP ${error.response.status}`;
            } else if (error.request) {
              // 요청이 만들어졌지만 응답이 없는 경우
              errorMsg = '서버 응답 없음 (네트워크 오류)';
            } else {
              // 요청 설정 중 오류
              errorMsg = error.message;
            }
          } else if (error instanceof Error) {
            errorMsg = error.message;
          }
          
          console.log(chalk.red(`❌ 업로드 실패: ${sessionFile.split('/').pop()} - ${errorMsg}`));
        }
      }

      console.log(chalk.green(`\n🎉 업로드 완료: ${successCount}/${recentSessions.length} 파일`));

      if (successCount < recentSessions.length) {
        console.log(chalk.yellow('💡 일부 파일 업로드에 실패했습니다. 수동으로 다시 시도해보세요.'));
      }

    } catch (error) {
      throw new Error(`24시간 업로드 실패: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}