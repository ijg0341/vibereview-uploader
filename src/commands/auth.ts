import chalk from 'chalk';
import boxen from 'boxen';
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
      try {
        this.auth = new AuthManager(
          process.env.SUPABASE_URL,
          process.env.SUPABASE_ANON_KEY,
          this.config,
          this.logger
        );
      } catch (error) {
        console.error(chalk.red('❌ Configuration Error'));
        console.error(chalk.yellow('Please set the following environment variables:'));
        console.error(chalk.gray('  export SUPABASE_URL="your-supabase-url"'));
        console.error(chalk.gray('  export SUPABASE_ANON_KEY="your-supabase-anon-key"'));
        process.exit(1);
      }
    }
    return this.auth;
  }

  /**
   * Handle login command
   */
  async login(provider: 'google' | 'github' = 'google'): Promise<void> {
    try {
      console.log(chalk.blue('🔐 Starting authentication...'));
      
      const auth = this.getAuthManager();
      
      // Check if already authenticated
      if (auth.isAuthenticated()) {
        const user = auth.getCurrentUser();
        console.log(chalk.yellow(`⚠️  Already logged in as: ${user?.email}`));
        console.log(chalk.gray('Run "vibe-uploader logout" first if you want to switch accounts'));
        return;
      }

      // Attempt login
      const user = await auth.login(provider);
      
      // Success message
      const successMessage = `✅ Login successful!\n\n👤 User: ${user.email}\n🎯 Ready to upload Claude Code sessions`;
      
      console.log(boxen(successMessage, {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'green'
      }));

      console.log(chalk.blue('💡 Next steps:'));
      console.log(chalk.gray('  • Run "vibe-uploader watch" to start monitoring'));
      console.log(chalk.gray('  • Run "vibe-uploader upload <file>" to upload manually'));
      console.log(chalk.gray('  • Run "vibe-uploader config" to view settings'));

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Login failed: ${errorMessage}`));
      
      if (errorMessage.includes('Supabase')) {
        console.log(chalk.yellow('💡 Make sure your Supabase credentials are configured correctly'));
      } else if (errorMessage.includes('callback')) {
        console.log(chalk.yellow('💡 Try running the command again or check your internet connection'));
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