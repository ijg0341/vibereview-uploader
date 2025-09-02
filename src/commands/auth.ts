import chalk from 'chalk';
import boxen from 'boxen';
import inquirer from 'inquirer';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';

export class AuthCommand {
  private auth?: AuthManager;
  private config: ConfigManager;
  private logger: Logger;

  constructor() {
    this.config = new ConfigManager();
    this.logger = new Logger();
    
    // Auth manager will be created when needed
  }
  
  private getAuthManager(): AuthManager {
    if (!this.auth) {
      // Check if server is configured
      if (!this.config.isServerConfigured()) {
        console.error(chalk.red('❌ 서버가 설정되지 않았습니다'));
        console.error(chalk.yellow('💡 먼저 초기 설정을 실행하세요: vibe-uploader init'));
        process.exit(1);
      }
      
      this.auth = new AuthManager(this.config, this.logger);
    }
    return this.auth;
  }

  /**
   * Handle login command
   */
  async login(): Promise<void> {
    try {
      console.log(chalk.blue('🔐 로그인 방법을 선택하세요'));
      
      const auth = this.getAuthManager();
      
      // Check if already authenticated
      if (auth.isAuthenticated()) {
        const user = auth.getCurrentUser();
        console.log(chalk.yellow(`⚠️  이미 로그인되어 있습니다: ${user?.email}`));
        console.log(chalk.gray('다른 계정으로 로그인하려면 먼저 로그아웃하세요: vibe-uploader logout'));
        return;
      }

      // Choose authentication method
      const authChoice = await inquirer.prompt([
        {
          type: 'list',
          name: 'method',
          message: '인증 방법을 선택하세요:',
          choices: [
            { name: '🌐 OAuth (Google/GitHub 브라우저 로그인)', value: 'oauth' },
            { name: '🔑 API Key (서버에서 발급받은 키)', value: 'apikey' }
          ]
        }
      ]);

      let user: any;

      if (authChoice.method === 'oauth') {
        // OAuth flow
        const providerChoice = await inquirer.prompt([{
          type: 'list',
          name: 'provider',
          message: 'OAuth 제공자를 선택하세요:',
          choices: [
            { name: 'Google', value: 'google' },
            { name: 'GitHub', value: 'github' }
          ]
        }]);

        user = await auth.loginWithOAuth(providerChoice.provider);

      } else {
        // API key flow
        const apiKeyInput = await inquirer.prompt([{
          type: 'password',
          name: 'apiKey',
          message: 'API Key를 입력하세요:',
          mask: '*',
          validate: (input: string) => {
            if (!input.trim()) {
              return 'API Key를 입력해주세요';
            }
            return true;
          }
        }]);

        user = await auth.loginWithApiKey(apiKeyInput.apiKey);
      }
      
      // Success message
      const successMessage = `✅ 로그인 성공!\n\n👤 사용자: ${user.email}\n🎯 Claude Code 세션 업로드 준비 완료`;
      
      console.log(boxen(successMessage, {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'green'
      }));

      console.log(chalk.blue('💡 다음 단계:'));
      console.log(chalk.gray('  • vibe-uploader watch          # 자동 감시 시작'));
      console.log(chalk.gray('  • vibe-uploader upload <file>  # 수동 업로드'));
      console.log(chalk.gray('  • vibe-uploader status         # 상태 확인'));

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ 로그인 실패: ${errorMessage}`));
      
      if (errorMessage.includes('Server URL not configured')) {
        console.log(chalk.yellow('💡 먼저 초기 설정을 실행하세요: vibe-uploader init'));
      } else if (errorMessage.includes('API key')) {
        console.log(chalk.yellow('💡 API Key가 올바른지 확인해주세요'));
      } else if (errorMessage.includes('callback')) {
        console.log(chalk.yellow('💡 다시 시도하거나 인터넷 연결을 확인해주세요'));
      }
      
      process.exit(1);
    }
  }

  /**
   * Handle logout command
   */
  async logout(): Promise<void> {
    try {
      console.log(chalk.blue('🔓 Logging out...'));

      const auth = this.getAuthManager();
      if (!auth.isAuthenticated()) {
        console.log(chalk.yellow('⚠️  You are not currently logged in'));
        return;
      }

      const user = auth.getCurrentUser();
      await auth.logout();

      console.log(chalk.green(`✅ Successfully logged out from ${user?.email}`));
      console.log(chalk.gray('💡 Run "vibe-uploader login" to authenticate again'));

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Logout failed: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Handle auth status command
   */
  async status(): Promise<void> {
    try {
      const auth = this.getAuthManager();
      const authStatus = auth.getAuthStatus();
      const isAuthenticated = auth.isAuthenticated();

      const statusColor = isAuthenticated ? 'green' : 'red';
      const statusIcon = isAuthenticated ? '✅' : '❌';

      console.log(chalk.blue('🔐 Authentication Status:'));
      console.log();

      // Display status in a formatted way
      Object.entries(authStatus).forEach(([key, value]) => {
        const coloredValue = key === 'Status' 
          ? chalk[statusColor](value)
          : chalk.gray(value);
        
        console.log(`  ${key.padEnd(12)}: ${coloredValue}`);
      });

      console.log();

      if (isAuthenticated) {
        console.log(boxen(`${statusIcon} You are logged in and ready to use VibeReview!`, {
          padding: 1,
          borderStyle: 'round',
          borderColor: 'green'
        }));
      } else {
        console.log(boxen(`${statusIcon} You need to login first\n\nRun: vibe-uploader login`, {
          padding: 1,
          borderStyle: 'round',
          borderColor: 'red'
        }));
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to get auth status: ${errorMessage}`));
      process.exit(1);
    }
  }
}