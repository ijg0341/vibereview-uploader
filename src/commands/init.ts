import chalk from 'chalk';
import boxen from 'boxen';
import inquirer from 'inquirer';
import axios from 'axios';
import os from 'os';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';

export class InitCommand {
  private config: ConfigManager;
  private logger: Logger;

  constructor() {
    this.config = new ConfigManager();
    this.logger = new Logger();
  }

  /**
   * Initialize VibeReview Uploader setup
   */
  async init(): Promise<void> {
    try {
      console.log(boxen(`🎯 VibeReview Uploader 초기 설정\n\nvibereview-api 서버에 연결하여\nClaude Code 세션을 자동 업로드합니다.`, {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'blue'
      }));

      // Check if already configured
      if (this.config.isServerConfigured()) {
        const shouldReconfigure = await inquirer.prompt([{
          type: 'confirm',
          name: 'reconfigure',
          message: '이미 설정된 서버가 있습니다. 다시 설정하시겠습니까?',
          default: false
        }]);

        if (!shouldReconfigure.reconfigure) {
          console.log(chalk.yellow('설정이 취소되었습니다.'));
          return;
        }
      }

      // Get server URL
      const serverConfig = await inquirer.prompt([
        {
          type: 'input',
          name: 'serverUrl',
          message: 'vibereview-api 서버 URL을 입력하세요:',
          default: 'https://api.vibereview.com',
          validate: (input: string) => {
            if (!input.trim()) {
              return '서버 URL을 입력해주세요';
            }
            if (!input.startsWith('http://') && !input.startsWith('https://')) {
              return 'URL은 http:// 또는 https://로 시작해야 합니다';
            }
            return true;
          },
          filter: (input: string) => {
            return input.trim().replace(/\/+$/, ''); // Remove trailing slashes
          }
        }
      ]);

      // Test server connectivity
      console.log(chalk.blue('🔍 서버 연결을 확인하고 있습니다...'));
      
      const serverTest = await this.testServerConnection(serverConfig.serverUrl);
      
      if (!serverTest.success) {
        console.log(chalk.red(`❌ 서버 연결 실패: ${serverTest.error}`));
        
        const shouldContinue = await inquirer.prompt([{
          type: 'confirm',
          name: 'continue',
          message: '서버 연결에 실패했지만 설정을 저장하시겠습니까?',
          default: false
        }]);
        
        if (!shouldContinue.continue) {
          console.log(chalk.yellow('설정이 취소되었습니다.'));
          return;
        }
      } else {
        console.log(chalk.green(`✅ 서버 연결 성공! (v${serverTest.version || 'unknown'})`));
      }

      // Save server configuration
      this.config.setServerUrl(serverConfig.serverUrl);

      // Configure Claude path
      const claudeConfig = await inquirer.prompt([
        {
          type: 'input',
          name: 'claudePath',
          message: 'Claude Code 프로젝트 폴더 경로:',
          default: this.config.getClaudePath(),
          validate: (input: string) => {
            if (!input.trim()) {
              return 'Claude 폴더 경로를 입력해주세요';
            }
            return true;
          },
          filter: (input: string) => {
            return input.trim().replace('~', os.homedir());
          }
        }
      ]);

      this.config.setClaudePath(claudeConfig.claudePath);

      // Configure auto upload
      const uploadConfig = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'autoUpload',
          message: '새로운 세션 파일을 자동으로 업로드하시겠습니까?',
          default: true
        }
      ]);

      this.config.setAutoUpload(uploadConfig.autoUpload);

      // Show final configuration
      console.log(chalk.green('\n✅ 초기 설정이 완료되었습니다!'));
      console.log();
      
      const finalConfig = this.config.getDisplayConfig();
      Object.entries(finalConfig).forEach(([key, value]) => {
        console.log(`  ${key.padEnd(15)}: ${chalk.gray(value)}`);
      });

      // Show next steps
      console.log();
      console.log(chalk.blue('📋 다음 단계:'));
      console.log(chalk.gray('  1. vibe-uploader login     # 인증 (OAuth 또는 API 키)'));
      console.log(chalk.gray('  2. vibe-uploader watch     # 자동 감시 시작'));
      console.log(chalk.gray('  3. vibe-uploader status    # 상태 확인'));

      this.logger.info('Initialization completed', { 
        serverUrl: serverConfig.serverUrl,
        claudePath: claudeConfig.claudePath,
        autoUpload: uploadConfig.autoUpload
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ 초기 설정 실패: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Test server connection and capabilities
   */
  private async testServerConnection(serverUrl: string): Promise<{
    success: boolean;
    version?: string;
    authMethods?: string[];
    error?: string;
  }> {
    try {
      // Test health endpoint
      const response = await axios.get(`${serverUrl}/health`, {
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (response.status !== 200) {
        return {
          success: false,
          error: `서버가 HTTP ${response.status}을 반환했습니다`
        };
      }

      // Get server info if available
      let version: string | undefined;
      let authMethods: string[] | undefined;

      try {
        const infoResponse = await axios.get(`${serverUrl}/api/info`, {
          timeout: 5000
        });
        
        version = infoResponse.data.version;
        authMethods = infoResponse.data.authMethods;
      } catch (error) {
        // Info endpoint might not exist - that's okay
      }

      return {
        success: true,
        version,
        authMethods
      };

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          return { success: false, error: '서버에 연결할 수 없습니다 (연결 거부됨)' };
        } else if (error.code === 'ENOTFOUND') {
          return { success: false, error: '서버 주소를 찾을 수 없습니다' };
        } else if (error.code === 'ECONNABORTED') {
          return { success: false, error: '서버 응답 시간이 초과되었습니다' };
        } else if (error.response) {
          return { success: false, error: `서버 오류: ${error.response.status}` };
        }
      }
      
      return {
        success: false,
        error: error instanceof Error ? error.message : '알 수 없는 오류'
      };
    }
  }

  /**
   * Reset configuration (for troubleshooting)
   */
  async reset(): Promise<void> {
    try {
      console.log(chalk.yellow('⚠️  모든 설정을 초기화합니다.'));
      
      const confirmed = await inquirer.prompt([{
        type: 'confirm',
        name: 'reset',
        message: '정말로 모든 설정을 삭제하시겠습니까? (인증 정보 포함)',
        default: false
      }]);

      if (!confirmed.reset) {
        console.log(chalk.gray('초기화가 취소되었습니다.'));
        return;
      }

      this.config.clear();
      console.log(chalk.green('✅ 모든 설정이 초기화되었습니다.'));
      console.log(chalk.blue('💡 vibe-uploader init 명령어로 다시 설정할 수 있습니다.'));
      
      this.logger.info('Configuration reset completed');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ 초기화 실패: ${errorMessage}`));
      process.exit(1);
    }
  }
}