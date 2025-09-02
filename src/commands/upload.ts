import chalk from 'chalk';
import path from 'path';
import fs from 'fs';
import { Uploader } from '../utils/uploader.js';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';
import { ClaudeDetector } from '../utils/claude-detector.js';

export interface UploadOptions {
  all?: boolean;
  recent?: string;
  force?: boolean;
}

export class UploadCommand {
  private uploader: Uploader;
  private auth: AuthManager;
  private config: ConfigManager;
  private logger: Logger;
  private claudeDetector: ClaudeDetector;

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
      console.error(chalk.red('❌ Configuration Error'));
      console.error(chalk.yellow('Please set SUPABASE_URL and SUPABASE_ANON_KEY environment variables'));
      process.exit(1);
    }
    
    this.uploader = new Uploader(this.auth, this.config, this.logger);
    this.claudeDetector = new ClaudeDetector();
  }

  /**
   * Handle upload command
   */
  async upload(file?: string, options: UploadOptions = {}): Promise<void> {
    try {
      // Check authentication
      if (!this.auth.isAuthenticated()) {
        console.error(chalk.red('❌ Not authenticated. Please login first.'));
        console.log(chalk.gray('💡 Run "vibe-uploader login" to authenticate'));
        process.exit(1);
      }

      let filesToUpload: string[] = [];

      if (options.all) {
        // Upload all files in Claude projects directory
        filesToUpload = await this.getAllSessionFiles();
      } else if (options.recent) {
        // Upload recent files
        filesToUpload = await this.getRecentSessionFiles(options.recent);
      } else if (file) {
        // Upload single file
        filesToUpload = await this.getSingleFile(file);
      } else {
        console.error(chalk.red('❌ Please specify a file or use --all option'));
        console.log(chalk.gray('Examples:'));
        console.log(chalk.gray('  vibe-uploader upload session.jsonl'));
        console.log(chalk.gray('  vibe-uploader upload --all'));
        console.log(chalk.gray('  vibe-uploader upload --recent 24h'));
        process.exit(1);
      }

      if (filesToUpload.length === 0) {
        console.log(chalk.yellow('⚠️  No files found to upload'));
        return;
      }

      console.log(chalk.blue(`📤 Uploading ${filesToUpload.length} file(s)...`));
      console.log();

      if (filesToUpload.length === 1) {
        // Single file upload
        await this.uploadSingleFile(filesToUpload[0], options);
      } else {
        // Batch upload
        await this.uploadMultipleFiles(filesToUpload, options);
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Upload failed: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Upload single file with detailed progress
   */
  private async uploadSingleFile(filePath: string, options: UploadOptions): Promise<void> {
    console.log(chalk.blue(`📄 Uploading: ${path.basename(filePath)}`));
    
    const result = await this.uploader.uploadFile(filePath, {
      force: options.force,
      silent: false
    });

    if (result.success) {
      console.log(chalk.green('✅ Upload completed successfully!'));
      
      if (result.sessionStats) {
        console.log();
        console.log(chalk.blue('📊 Session Statistics:'));
        console.log(chalk.gray(`  • Prompts: ${result.sessionStats.promptCount}`));
        console.log(chalk.gray(`  • Tokens: ${result.sessionStats.totalTokens.toLocaleString()}`));
        
        if (result.sessionStats.duration) {
          console.log(chalk.gray(`  • Duration: ${result.sessionStats.duration}`));
        }
      }

      if (result.fileId) {
        console.log(chalk.gray(`  • File ID: ${result.fileId}`));
        console.log(chalk.blue(`  • View at: ${this.config.getServerUrl().replace('/api', '')}`));
      }
    } else {
      throw new Error(result.message);
    }
  }

  /**
   * Upload multiple files with batch processing
   */
  private async uploadMultipleFiles(filePaths: string[], options: UploadOptions): Promise<void> {
    const results = await this.uploader.uploadFiles(filePaths, {
      force: options.force,
      concurrent: 3
    });

    // Summary
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);

    console.log();
    console.log(chalk.blue('📊 Upload Summary:'));
    console.log(chalk.green(`  ✅ Successful: ${successful.length}`));
    
    if (failed.length > 0) {
      console.log(chalk.red(`  ❌ Failed: ${failed.length}`));
      console.log();
      console.log(chalk.red('Failed uploads:'));
      
      failed.forEach((result, index) => {
        const fileName = path.basename(filePaths[results.indexOf(result)]);
        console.log(chalk.gray(`  • ${fileName}: ${result.message}`));
      });
    }

    // Total statistics
    const totalStats = successful.reduce(
      (acc, result) => {
        if (result.sessionStats) {
          acc.prompts += result.sessionStats.promptCount;
          acc.tokens += result.sessionStats.totalTokens;
        }
        return acc;
      },
      { prompts: 0, tokens: 0 }
    );

    if (totalStats.prompts > 0) {
      console.log();
      console.log(chalk.blue('🔢 Total Statistics:'));
      console.log(chalk.gray(`  • Total Prompts: ${totalStats.prompts.toLocaleString()}`));
      console.log(chalk.gray(`  • Total Tokens: ${totalStats.tokens.toLocaleString()}`));
    }

    if (failed.length > 0) {
      process.exit(1);
    }
  }

  /**
   * Get all session files from Claude projects directory
   */
  private async getAllSessionFiles(): Promise<string[]> {
    const claudePath = this.config.getClaudePath();
    console.log(chalk.gray(`📁 Scanning directory: ${claudePath}`));
    
    const sessionFiles = this.claudeDetector.findSessionFiles(claudePath);
    
    if (sessionFiles.length === 0) {
      console.log(chalk.yellow(`⚠️  No Claude session files found in ${claudePath}`));
    } else {
      console.log(chalk.gray(`📄 Found ${sessionFiles.length} session files`));
    }

    return sessionFiles;
  }

  /**
   * Get recent session files within time range
   */
  private async getRecentSessionFiles(duration: string): Promise<string[]> {
    const claudePath = this.config.getClaudePath();
    console.log(chalk.gray(`📁 Scanning for files newer than ${duration} in: ${claudePath}`));
    
    const recentFiles = this.claudeDetector.findRecentSessionFiles(duration, claudePath);
    
    if (recentFiles.length === 0) {
      console.log(chalk.yellow(`⚠️  No recent session files found (last ${duration})`));
    } else {
      console.log(chalk.gray(`📄 Found ${recentFiles.length} recent files`));
    }

    return recentFiles;
  }

  /**
   * Get single file and validate it exists
   */
  private async getSingleFile(filePath: string): Promise<string[]> {
    // Resolve relative paths
    const resolvedPath = path.resolve(filePath);
    
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`File not found: ${resolvedPath}`);
    }

    const stats = fs.statSync(resolvedPath);
    if (!stats.isFile()) {
      throw new Error(`Path is not a file: ${resolvedPath}`);
    }

    // Check if it looks like a Claude session file (warning, not error)
    const fileName = path.basename(resolvedPath);
    if (!this.claudeDetector.isClaudeSessionFile(fileName)) {
      console.log(chalk.yellow(`⚠️  File doesn't match Claude session patterns: ${fileName}`));
      console.log(chalk.gray('Use --force to upload anyway, or check the filename'));
      
      // Don't auto-force, let user decide
      // if (!options.force) {
      //   throw new Error('File validation failed. Use --force to override.');
      // }
    }

    return [resolvedPath];
  }
}