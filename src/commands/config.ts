import chalk from 'chalk';
import boxen from 'boxen';
import inquirer from 'inquirer';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { ConfigManager } from '../utils/config-manager.js';
import { AuthManager } from '../utils/auth-manager.js';
import { Logger } from '../utils/logger.js';

export interface ConfigOptions {
  serverUrl?: string;
  claudePath?: string;
  autoUpload?: string;
}

export class ConfigCommand {
  private config: ConfigManager;
  private auth?: AuthManager;
  private logger: Logger;

  constructor() {
    this.config = new ConfigManager();
    this.logger = new Logger();
    
    try {
      this.auth = new AuthManager(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_ANON_KEY,
        this.config,
        this.logger
      );
    } catch (error) {
      // Auth manager not available - continue without it
      this.logger.warn('Auth manager not available (missing Supabase config)');
    }
  }

  /**
   * Handle config command
   */
  async manageConfig(options: ConfigOptions = {}): Promise<void> {
    try {
      // If no options provided, show current configuration
      if (Object.keys(options).length === 0) {
        await this.showConfig();
        return;
      }

      // Update configuration based on provided options
      await this.updateConfig(options);

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Config operation failed: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Show current configuration
   */
  private async showConfig(): Promise<void> {
    console.log(chalk.blue('⚙️  Current Configuration'));
    console.log();

    const displayConfig = this.config.getDisplayConfig();
    
    // Display configuration in a formatted way
    Object.entries(displayConfig).forEach(([key, value]) => {
      const formattedKey = key.padEnd(15);
      let coloredValue: string;
      
      if (key === 'Authenticated') {
        coloredValue = value === 'yes' ? chalk.green(value) : chalk.red(value);
      } else if (key === 'Auto Upload') {
        coloredValue = value === 'enabled' ? chalk.green(value) : chalk.yellow(value);
      } else if (key === 'User' && value === 'not logged in') {
        coloredValue = chalk.red(value);
      } else {
        coloredValue = chalk.gray(value);
      }
      
      console.log(`  ${formattedKey}: ${coloredValue}`);
    });

    // Show additional information
    console.log();
    console.log(chalk.blue('📁 Paths & Files'));
    console.log(`  Config File    : ${chalk.gray(this.getConfigFilePath())}`);
    console.log(`  Log Directory  : ${chalk.gray(this.getLogDirectoryPath())}`);
    
    // Check Claude path accessibility
    const claudePath = this.config.getClaudePath();
    const claudePathStatus = this.checkPathAccess(claudePath);
    const statusColor = claudePathStatus.accessible ? 'green' : 'red';
    const statusIcon = claudePathStatus.accessible ? '✅' : '❌';
    
    console.log(`  Claude Path    : ${chalk.gray(claudePath)} ${chalk[statusColor](statusIcon)}`);
    
    if (!claudePathStatus.accessible) {
      console.log(chalk.yellow(`                   ⚠️  ${claudePathStatus.error}`));
    }

    // Show interactive options
    console.log();
    const shouldConfigure = await inquirer.prompt([{
      type: 'confirm',
      name: 'configure',
      message: 'Would you like to modify the configuration?',
      default: false
    }]);

    if (shouldConfigure.configure) {
      await this.interactiveConfig();
    }
  }

  /**
   * Interactive configuration
   */
  private async interactiveConfig(): Promise<void> {
    console.log(chalk.blue('\n🔧 Interactive Configuration'));
    
    const currentConfig = this.config.getDisplayConfig();
    
    const answers = await inquirer.prompt([
      {
        type: 'input',
        name: 'serverUrl',
        message: 'Server URL:',
        default: currentConfig['Server URL'],
        validate: (input: string) => {
          if (!input.trim()) return 'Server URL is required';
          if (!input.startsWith('http')) return 'Server URL must start with http:// or https://';
          return true;
        }
      },
      {
        type: 'input',
        name: 'claudePath',
        message: 'Claude Projects Path:',
        default: currentConfig['Claude Path'] as string,
        validate: (input: string) => {
          if (!input.trim()) return 'Claude path is required';
          const expandedPath = input.replace('~', os.homedir());
          return true; // We'll create the directory if it doesn't exist
        }
      },
      {
        type: 'confirm',
        name: 'autoUpload',
        message: 'Enable automatic upload?',
        default: currentConfig['Auto Upload'] === 'enabled'
      }
    ]);

    // Apply changes
    await this.updateConfig({
      serverUrl: answers.serverUrl,
      claudePath: answers.claudePath.replace('~', os.homedir()),
      autoUpload: answers.autoUpload.toString()
    });

    console.log(chalk.green('\n✅ Configuration updated successfully!'));
  }

  /**
   * Update configuration with provided options
   */
  private async updateConfig(options: ConfigOptions): Promise<void> {
    console.log(chalk.blue('⚙️  Updating configuration...'));
    
    let changes: string[] = [];

    // Update server URL
    if (options.serverUrl) {
      const currentUrl = this.config.getServerUrl();
      if (options.serverUrl !== currentUrl) {
        this.config.setServerUrl(options.serverUrl);
        changes.push(`Server URL: ${options.serverUrl}`);
      }
    }

    // Update Claude path
    if (options.claudePath) {
      const expandedPath = options.claudePath.replace('~', os.homedir());
      const currentPath = this.config.getClaudePath();
      
      if (expandedPath !== currentPath) {
        // Validate and create directory if needed
        await this.ensureDirectoryExists(expandedPath);
        this.config.setClaudePath(expandedPath);
        changes.push(`Claude Path: ${expandedPath}`);
      }
    }

    // Update auto-upload setting
    if (options.autoUpload !== undefined) {
      const enabled = options.autoUpload.toLowerCase() === 'true';
      const currentSetting = this.config.isAutoUploadEnabled();
      
      if (enabled !== currentSetting) {
        this.config.setAutoUpload(enabled);
        changes.push(`Auto Upload: ${enabled ? 'enabled' : 'disabled'}`);
      }
    }

    // Show what changed
    if (changes.length > 0) {
      console.log(chalk.green('✅ Configuration updated:'));
      changes.forEach(change => {
        console.log(chalk.gray(`  • ${change}`));
      });
      
      this.logger.info('Configuration updated', { changes });
    } else {
      console.log(chalk.yellow('⚠️  No changes made to configuration'));
    }
  }

  /**
   * Ensure directory exists and is accessible
   */
  private async ensureDirectoryExists(dirPath: string): Promise<void> {
    try {
      if (!fs.existsSync(dirPath)) {
        console.log(chalk.yellow(`📁 Creating directory: ${dirPath}`));
        fs.mkdirSync(dirPath, { recursive: true });
      }

      // Test write access
      const testFile = path.join(dirPath, '.vibe-uploader-test');
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      
    } catch (error) {
      throw new Error(`Cannot create or access directory: ${dirPath}. Check permissions.`);
    }
  }

  /**
   * Check if a path is accessible
   */
  private checkPathAccess(dirPath: string): { accessible: boolean; error?: string } {
    try {
      if (!fs.existsSync(dirPath)) {
        return { accessible: false, error: 'Directory does not exist' };
      }

      const stats = fs.statSync(dirPath);
      if (!stats.isDirectory()) {
        return { accessible: false, error: 'Path is not a directory' };
      }

      // Test read access
      fs.readdirSync(dirPath);

      // Test write access
      const testFile = path.join(dirPath, '.vibe-uploader-test');
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);

      return { accessible: true };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { 
        accessible: false, 
        error: `Access error: ${errorMessage}` 
      };
    }
  }

  /**
   * Get config file path
   */
  private getConfigFilePath(): string {
    // This is implementation-specific to configstore
    return path.join(os.homedir(), '.config', 'configstore', 'vibereview-uploader.json');
  }

  /**
   * Get log directory path
   */
  private getLogDirectoryPath(): string {
    return path.join(os.homedir(), '.vibereview-uploader', 'logs');
  }

  /**
   * Reset configuration to defaults
   */
  async resetConfig(): Promise<void> {
    const confirmed = await inquirer.prompt([{
      type: 'confirm',
      name: 'reset',
      message: chalk.yellow('⚠️  This will reset all configuration to defaults. Continue?'),
      default: false
    }]);

    if (!confirmed.reset) {
      console.log(chalk.gray('Reset cancelled'));
      return;
    }

    this.config.clear();
    console.log(chalk.green('✅ Configuration reset to defaults'));
    
    this.logger.info('Configuration reset to defaults');
  }

  /**
   * Export configuration for backup
   */
  exportConfig(): void {
    const config = this.config.getConfig();
    const exportData = {
      ...config,
      exportedAt: new Date().toISOString(),
      version: '1.0.0'
    };

    // Remove sensitive data
    if (exportData.auth) {
      delete exportData.auth.token;
    }

    const exportPath = path.join(process.cwd(), 'vibereview-config-export.json');
    fs.writeFileSync(exportPath, JSON.stringify(exportData, null, 2));

    console.log(chalk.green(`✅ Configuration exported to: ${exportPath}`));
    console.log(chalk.yellow('⚠️  Note: Authentication tokens are not included in the export'));
  }
}