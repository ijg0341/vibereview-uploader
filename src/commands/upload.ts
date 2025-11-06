import chalk from 'chalk';
import path from 'path';
import fs from 'fs';
import inquirer from 'inquirer';
import { Uploader } from '../utils/uploader.js';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';
import { ClaudeDetector } from '../utils/claude-detector.js';
import { registerOrGetGuest } from '../utils/guest.js';

export interface UploadOptions {
  all?: boolean;
  recent?: string;
  force?: boolean;
}

export interface UploadAllOptions {
  directory?: string;
  recent?: string;
  force?: boolean;
  dryRun?: boolean;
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
    
    this.auth = new AuthManager(this.config, this.logger);
    this.uploader = new Uploader(this.auth, this.config, this.logger);
    this.claudeDetector = new ClaudeDetector();
  }

  /**
   * Upload all Claude session files
   */
  async uploadAll(options: UploadAllOptions = {}): Promise<void> {
    try {
      // Check authentication or guest mode
      await this.ensureAuthOrGuest();

      const directory = options.directory || this.config.getClaudePath();
      console.log(chalk.blue(`📁 Claude 세션 파일 검색 중: ${directory}`));

      let sessionFiles: string[] = [];

      if (options.recent) {
        sessionFiles = this.claudeDetector.findRecentSessionFiles(options.recent, directory);
        console.log(chalk.gray(`📅 최근 ${options.recent} 파일: ${sessionFiles.length}개`));
      } else {
        sessionFiles = this.claudeDetector.findSessionFiles(directory);
        console.log(chalk.gray(`📄 전체 세션 파일: ${sessionFiles.length}개`));
      }

      if (sessionFiles.length === 0) {
        console.log(chalk.yellow('⚠️  업로드할 파일을 찾을 수 없습니다'));
        console.log(chalk.gray(`📁 검색 경로: ${directory}`));
        console.log(chalk.gray('💡 Claude Code를 사용해서 세션 파일을 생성하거나 경로를 확인하세요'));
        return;
      }

      // Show files to be uploaded
      console.log(chalk.blue('\n📋 업로드 대상 파일들:'));
      sessionFiles.forEach((file, index) => {
        const fileName = path.basename(file);
        const stats = fs.statSync(file);
        const size = this.formatFileSize(stats.size);
        const date = stats.mtime.toLocaleDateString();
        
        console.log(chalk.gray(`  ${(index + 1).toString().padStart(2)}. ${fileName} (${size}, ${date})`));
      });

      // Dry run mode
      if (options.dryRun) {
        console.log(chalk.yellow('\n🔍 Dry run 모드: 실제 업로드는 하지 않습니다'));
        console.log(chalk.blue(`📊 총 ${sessionFiles.length}개 파일이 업로드될 예정입니다`));
        return;
      }

      // Confirm upload
      const shouldUpload = await inquirer.prompt([{
        type: 'confirm',
        name: 'upload',
        message: `${sessionFiles.length}개 파일을 모두 업로드하시겠습니까?`,
        default: true
      }]);

      if (!shouldUpload.upload) {
        console.log(chalk.yellow('업로드가 취소되었습니다'));
        return;
      }

      // Start upload
      console.log(chalk.blue('\n🚀 대량 업로드 시작...'));
      
      const results = await this.uploader.uploadFiles(sessionFiles, {
        force: options.force,
        concurrent: 2 // Reduce concurrent uploads to be nice to the server
      });

      // Show detailed results
      const successful = results.filter(r => r.success);
      const failed = results.filter(r => !r.success);
      const skipped = failed.filter(r => r.message.includes('타임아웃') || r.message.includes('timeout'));
      const reallyFailed = failed.filter(r => !r.message.includes('타임아웃') && !r.message.includes('timeout'));

      console.log(chalk.green(`\n✅ 완료: ${successful.length}/${sessionFiles.length} 파일 업로드 성공`));

      if (skipped.length > 0) {
        console.log(chalk.yellow(`\n⏭️  스킵된 파일들 (${skipped.length}개):`));
        skipped.forEach((result) => {
          const fileName = path.basename(sessionFiles[results.indexOf(result)]);
          console.log(chalk.gray(`  • ${fileName}: 10초 이상 소요되어 스킵함`));
        });
        console.log(chalk.blue(`💡 스킵된 파일들은 개별적으로 업로드하거나 --force 옵션으로 재시도하세요`));
      }

      if (reallyFailed.length > 0) {
        console.log(chalk.red(`\n❌ 실패한 파일들 (${reallyFailed.length}개):`));
        reallyFailed.forEach((result) => {
          const fileName = path.basename(sessionFiles[results.indexOf(result)]);
          console.log(chalk.gray(`  • ${fileName}: ${result.message}`));
        });
      }

      // Show simple upload statistics
      console.log(chalk.blue('\n📊 업로드 완료:'));
      console.log(chalk.gray(`  • 성공: ${successful.length}개`));
      if (skipped.length > 0) {
        console.log(chalk.gray(`  • 스킵: ${skipped.length}개`));
      }
      if (reallyFailed.length > 0) {
        console.log(chalk.gray(`  • 실패: ${reallyFailed.length}개`));
      }
      console.log(chalk.gray(`  • 전체: ${sessionFiles.length}개`));

      console.log(chalk.blue('\n🎯 VibeReview 대시보드에서 결과를 확인하세요!'));
      const serverUrl = this.config.getServerUrl();
      if (serverUrl) {
        let dashboardUrl: string;
        if (serverUrl.includes('railway.app')) {
          // Railway: replace -api- with -web-
          dashboardUrl = serverUrl.replace('-api-', '-web-');
        } else {
          // Other platforms: remove 'api.' prefix or '/api' path
          dashboardUrl = serverUrl.replace('/api', '').replace('api.', '');
        }
        console.log(chalk.gray(`🔗 ${dashboardUrl}`));
      }

      // Show guest view link if in guest mode
      if (this.config.isGuestMode()) {
        const guestUserId = this.config.getGuestUserId();
        let webUrl: string;
        if (serverUrl.includes('railway.app')) {
          webUrl = serverUrl.replace('-api-', '-web-');
        } else if (serverUrl.includes('localhost')) {
          webUrl = 'http://localhost:3000';
        } else {
          webUrl = serverUrl.replace('/api', '').replace('api.', '');
        }

        console.log();
        console.log(chalk.green('🎉 업로드 완료! 아래 링크에서 확인하세요:'));
        console.log(chalk.cyan(`🔗 ${webUrl}/guest/${guestUserId}`));
        console.log();
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ 대량 업로드 실패: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Handle upload command
   */
  async upload(file?: string, options: UploadOptions = {}): Promise<void> {
    try {
      // Check authentication or guest mode
      await this.ensureAuthOrGuest();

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

        // Show guest view link if in guest mode
        if (this.config.isGuestMode()) {
          const guestUserId = this.config.getGuestUserId();
          const serverUrl = this.config.getServerUrl();

          // Derive web URL from API URL
          let webUrl: string;
          if (serverUrl.includes('localhost')) {
            webUrl = 'http://localhost:3000';
          } else if (serverUrl.includes('railway.app')) {
            // Railway: replace -api- with -web-
            webUrl = serverUrl.replace('-api-', '-web-');
          } else {
            // Other platforms: remove 'api.' prefix or '/api' path
            webUrl = serverUrl.replace('api.', '').replace('/api', '');
          }

          console.log();
          console.log(chalk.green('🎉 업로드 완료! 아래 링크에서 확인하세요:'));
          console.log(chalk.cyan(`🔗 ${webUrl}/guest/${guestUserId}`));
          console.log();
        } else {
          console.log(chalk.blue(`  • View at: ${this.config.getServerUrl().replace('/api', '')}`));
        }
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
    const skipped = failed.filter(r => r.message.includes('타임아웃') || r.message.includes('timeout'));
    const reallyFailed = failed.filter(r => !r.message.includes('타임아웃') && !r.message.includes('timeout'));

    console.log();
    console.log(chalk.blue('📊 Upload Summary:'));
    console.log(chalk.green(`  ✅ Successful: ${successful.length}`));
    
    if (skipped.length > 0) {
      console.log(chalk.yellow(`  ⏭️  Skipped (slow): ${skipped.length}`));
    }
    
    if (reallyFailed.length > 0) {
      console.log(chalk.red(`  ❌ Failed: ${reallyFailed.length}`));
      console.log();
      console.log(chalk.red('Failed uploads:'));
      
      reallyFailed.forEach((result) => {
        const fileName = path.basename(filePaths[results.indexOf(result)]);
        console.log(chalk.gray(`  • ${fileName}: ${result.message}`));
      });
    }

    if (skipped.length > 0) {
      console.log();
      console.log(chalk.blue('📝 스킵된 파일 안내:'));
      console.log(chalk.gray(`  • ${skipped.length}개 파일이 10초 이상 소요되어 스킵되었습니다`));
      console.log(chalk.gray(`  • 이 파일들은 개별적으로 업로드하거나 나중에 재시도하세요:`));
      console.log(chalk.gray(`    vibe-uploader upload 파일명.jsonl --force`));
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

  /**
   * Ensure user is authenticated or in guest mode
   */
  private async ensureAuthOrGuest(): Promise<void> {
    // Check if already authenticated
    if (this.auth.isAuthenticated()) {
      return;
    }

    // Check if guest mode is active
    if (this.config.isGuestMode()) {
      const guestUserId = this.config.getGuestUserId();
      const guestEmail = this.config.getGuestEmail();

      console.log(chalk.blue(`🎯 게스트 모드: ${guestEmail}`));

      this.uploader.setGuestMode(guestUserId!);
      return;
    }

    // Not authenticated and not in guest mode - start guest mode
    console.log(chalk.yellow('⚠️  로그인되지 않았습니다'));
    console.log(chalk.blue('🎯 빠른 시작 모드: 이메일과 이름만으로 업로드 가능합니다'));
    console.log();

    const answers = await inquirer.prompt([
      {
        type: 'input',
        name: 'email',
        message: '📧 이메일:',
        validate: (input) => {
          if (!input || !input.includes('@')) {
            return '올바른 이메일 주소를 입력하세요';
          }
          return true;
        }
      },
      {
        type: 'input',
        name: 'fullName',
        message: '👤 이름:',
        validate: (input) => {
          if (!input || input.trim().length === 0) {
            return '이름을 입력하세요';
          }
          return true;
        }
      }
    ]);

    try {
      console.log(chalk.gray('⏳ 게스트 사용자 등록 중...'));

      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('서버 URL이 설정되지 않았습니다. vibe-uploader init을 먼저 실행하세요');
      }

      const guestUser = await registerOrGetGuest(
        serverUrl,
        answers.email,
        answers.fullName
      );

      // Save guest info to config
      this.config.setGuestEmail(guestUser.email);
      this.config.setGuestUserId(guestUser.guest_user_id);
      this.config.setGuestFullName(guestUser.full_name);

      // Set guest mode on uploader
      this.uploader.setGuestMode(guestUser.guest_user_id);

      if (guestUser.is_new) {
        console.log(chalk.green(`✅ 게스트로 등록되었습니다: ${guestUser.email}`));
      } else {
        console.log(chalk.green(`✅ 게스트 모드로 시작: ${guestUser.email}`));
      }
      console.log();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '게스트 등록 실패';
      console.error(chalk.red(`❌ ${errorMessage}`));
      console.log(chalk.gray('💡 정회원으로 로그인하려면: vibe-uploader login'));
      process.exit(1);
    }
  }

  /**
   * Format file size in human readable format
   */
  private formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }
}