import chokidar, { FSWatcher } from 'chokidar';
import path from 'path';
import fs from 'fs';
import notifier from 'node-notifier';
import chalk from 'chalk';
import { AuthManager } from './auth-manager.js';
import { ConfigManager } from './config-manager.js';
import { Logger } from './logger.js';
import { Uploader } from './uploader.js';
import { ClaudeDetector } from './claude-detector.js';

export interface WatchOptions {
  daemon?: boolean;
  claudePath?: string;
  ignoreInitial?: boolean;
  stabilityThreshold?: number;
  pollInterval?: number;
}

export interface WatchStats {
  watchStartTime: Date;
  filesWatched: number;
  uploadsSuccessful: number;
  uploadsFailed: number;
  lastUpload?: Date;
  isWatching: boolean;
}

export class FileWatcher {
  private watcher?: FSWatcher;
  private auth: AuthManager;
  private config: ConfigManager;
  private logger: Logger;
  private uploader: Uploader;
  private claudeDetector: ClaudeDetector;
  private stats: WatchStats;
  private uploadQueue: Set<string> = new Set();

  constructor(
    auth?: AuthManager,
    config?: ConfigManager,
    logger?: Logger,
    uploader?: Uploader
  ) {
    this.auth = auth || new AuthManager();
    this.config = config || new ConfigManager();
    this.logger = logger || new Logger();
    this.uploader = uploader || new Uploader(this.auth, this.config, this.logger);
    this.claudeDetector = new ClaudeDetector();
    
    this.stats = {
      watchStartTime: new Date(),
      filesWatched: 0,
      uploadsSuccessful: 0,
      uploadsFailed: 0,
      isWatching: false
    };
  }

  /**
   * Start watching for Claude Code session files
   */
  async startWatching(options: WatchOptions = {}): Promise<void> {
    try {
      // Validate authentication
      if (!this.auth.isAuthenticated()) {
        throw new Error('Not authenticated. Please run: vibe-uploader login');
      }

      // Check if auto-upload is enabled
      if (!this.config.isAutoUploadEnabled()) {
        throw new Error('Auto-upload is disabled. Enable with: vibe-uploader config --auto-upload true');
      }

      const claudePath = options.claudePath || this.config.getClaudePath();
      
      // Ensure directory exists
      if (!fs.existsSync(claudePath)) {
        this.logger.info(`Creating Claude projects directory: ${claudePath}`);
        fs.mkdirSync(claudePath, { recursive: true });
      }

      // Set up file patterns to watch
      const watchPattern = path.join(claudePath, '**/*.jsonl');
      
      this.logger.info('Starting file watcher', {
        path: claudePath,
        pattern: watchPattern,
        daemon: options.daemon
      });

      // Configure chokidar options
      const chokidarOptions = {
        ignored: [
          '**/.git/**',
          '**/node_modules/**',
          '**/.*' // Ignore hidden files except .jsonl
        ],
        ignoreInitial: options.ignoreInitial ?? false,
        persistent: true,
        awaitWriteFinish: {
          stabilityThreshold: options.stabilityThreshold || 2000, // Wait 2 seconds for file to stabilize
          pollInterval: options.pollInterval || 100
        },
        usePolling: false, // Use native OS events when possible
        useFsEvents: true   // Use macOS FSEvents when available
      };

      // Create watcher
      this.watcher = chokidar.watch(watchPattern, chokidarOptions);

      // Set up event handlers
      this.watcher
        .on('ready', () => {
          this.stats.isWatching = true;
          this.stats.watchStartTime = new Date();
          
          console.log(chalk.green('🔍 File watcher ready'));
          console.log(chalk.blue(`📁 Watching: ${claudePath}`));
          console.log(chalk.blue('⏰ Waiting for new Claude Code sessions...'));
          
          this.logger.info('File watcher started successfully', { 
            claudePath,
            options: chokidarOptions 
          });
        })
        .on('add', (filePath) => this.handleFileAdded(filePath))
        .on('change', (filePath) => this.handleFileChanged(filePath))
        .on('error', (error) => this.handleWatchError(error));

      // Set up graceful shutdown
      this.setupGracefulShutdown();

      // If not daemon mode, keep process alive
      if (!options.daemon) {
        console.log(chalk.yellow('Press Ctrl+C to stop watching'));
        await this.waitForShutdown();
      }

    } catch (error) {
      this.logger.error('Failed to start file watcher', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Stop watching files
   */
  async stopWatching(): Promise<void> {
    try {
      if (this.watcher) {
        await this.watcher.close();
        this.watcher = undefined;
      }

      this.stats.isWatching = false;
      
      console.log(chalk.blue('⏹️  File watcher stopped'));
      this.logger.info('File watcher stopped');
    } catch (error) {
      this.logger.error('Error stopping file watcher', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Handle new file detected
   */
  private async handleFileAdded(filePath: string): Promise<void> {
    await this.processFile(filePath, 'added');
  }

  /**
   * Handle file change detected
   */
  private async handleFileChanged(filePath: string): Promise<void> {
    await this.processFile(filePath, 'changed');
  }

  /**
   * Process detected file
   */
  private async processFile(filePath: string, action: 'added' | 'changed'): Promise<void> {
    try {
      const filename = path.basename(filePath);
      
      // Check if file matches Claude session patterns
      if (!this.claudeDetector.isClaudeSessionFile(filename)) {
        this.logger.debug(`Ignoring non-session file: ${filename}`);
        return;
      }

      // Prevent duplicate uploads
      if (this.uploadQueue.has(filePath)) {
        this.logger.debug(`File already in upload queue: ${filename}`);
        return;
      }

      // Add to queue
      this.uploadQueue.add(filePath);
      this.stats.filesWatched++;

      const timestamp = new Date().toLocaleTimeString();
      console.log(chalk.cyan(`⏰ ${timestamp} 📄 Detected: ${filename} (${action})`));
      
      this.logger.info(`File ${action}`, { filePath, filename });

      // Attempt upload
      const result = await this.uploader.uploadFile(filePath, { silent: true });
      
      if (result.success) {
        this.stats.uploadsSuccessful++;
        this.stats.lastUpload = new Date();
        
        console.log(chalk.green(`⏰ ${timestamp} ✅ Upload successful!`));
        
        if (result.sessionStats) {
          console.log(chalk.gray(`           📊 Session: ${result.sessionStats.promptCount} prompts, ${result.sessionStats.totalTokens} tokens`));
          if (result.sessionStats.duration) {
            console.log(chalk.gray(`           ⏱️  Duration: ${result.sessionStats.duration}`));
          }
        }

        // Show desktop notification
        this.showNotification('Upload Successful', `${filename} uploaded to VibeReview`, 'info');
        
      } else {
        this.stats.uploadsFailed++;
        
        console.log(chalk.red(`⏰ ${timestamp} ❌ Upload failed: ${result.message}`));
        
        // Show desktop notification for errors
        this.showNotification('Upload Failed', `${filename}: ${result.message}`, 'warn');
      }

      // Remove from queue
      this.uploadQueue.delete(filePath);

    } catch (error) {
      this.stats.uploadsFailed++;
      this.uploadQueue.delete(filePath);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.log(chalk.red(`❌ Processing failed: ${errorMessage}`));
      
      this.logger.error('File processing failed', { 
        filePath, 
        error: errorMessage 
      });

      this.showNotification('Processing Error', errorMessage, 'fail');
    }
  }

  /**
   * Handle watcher errors
   */
  private handleWatchError(error: Error): void {
    console.log(chalk.red(`❌ Watcher error: ${error.message}`));
    this.logger.error('File watcher error', { error: error.message });
  }

  /**
   * Show desktop notification
   */
  private showNotification(title: string, message: string, type: 'info' | 'warn' | 'fail' = 'info'): void {
    try {
      const icon = {
        info: '✅',
        warn: '⚠️',
        fail: '❌'
      }[type];

      notifier.notify({
        title: `${icon} VibeReview Uploader`,
        message: `${title}: ${message}`,
        sound: type === 'fail', // Only sound on failures
        timeout: 5000
      });
    } catch (error) {
      // Silently fail if notifications aren't available
    }
  }

  /**
   * Set up graceful shutdown handlers
   */
  private setupGracefulShutdown(): void {
    const shutdown = async (signal: string) => {
      console.log(chalk.yellow(`\n🛑 Received ${signal}, shutting down gracefully...`));
      
      try {
        await this.stopWatching();
        
        // Wait for any pending uploads
        if (this.uploadQueue.size > 0) {
          console.log(chalk.yellow(`⏳ Waiting for ${this.uploadQueue.size} pending uploads...`));
          // Give up to 30 seconds for uploads to complete
          let waited = 0;
          while (this.uploadQueue.size > 0 && waited < 30000) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            waited += 1000;
          }
        }

        console.log(chalk.blue('👋 Goodbye!'));
        process.exit(0);
      } catch (error) {
        console.error(chalk.red('Error during shutdown:'), error);
        process.exit(1);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  /**
   * Wait for shutdown signal (for non-daemon mode)
   */
  private waitForShutdown(): Promise<void> {
    return new Promise((resolve) => {
      const originalHandler = process.listeners('SIGINT');
      
      process.on('SIGINT', () => {
        resolve();
      });
    });
  }

  /**
   * Get current watch statistics
   */
  getStats(): WatchStats {
    return { ...this.stats };
  }

  /**
   * Check if currently watching
   */
  isWatching(): boolean {
    return this.stats.isWatching;
  }

  /**
   * Get formatted stats for display
   */
  getStatsDisplay(): Record<string, any> {
    const stats = this.getStats();
    const uptime = stats.isWatching 
      ? this.formatDuration(Date.now() - stats.watchStartTime.getTime())
      : 'Not running';
    
    return {
      'Status': stats.isWatching ? 'Watching' : 'Stopped',
      'Uptime': uptime,
      'Files Detected': stats.filesWatched,
      'Uploads Successful': stats.uploadsSuccessful,
      'Uploads Failed': stats.uploadsFailed,
      'Success Rate': stats.filesWatched > 0 
        ? `${Math.round((stats.uploadsSuccessful / stats.filesWatched) * 100)}%`
        : '0%',
      'Last Upload': stats.lastUpload 
        ? stats.lastUpload.toLocaleString()
        : 'Never',
      'Queue Size': this.uploadQueue.size
    };
  }

  /**
   * Format duration in human readable form
   */
  private formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) {
      return `${days}d ${hours % 24}h ${minutes % 60}m`;
    } else if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }
}