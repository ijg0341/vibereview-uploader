import chalk from 'chalk';
import boxen from 'boxen';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { FileWatcher, WatchOptions } from '../utils/file-watcher.js';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';

export class WatchCommand {
  private fileWatcher: FileWatcher;
  private auth: AuthManager;
  private config: ConfigManager;
  private logger: Logger;
  private pidFile: string;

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
    
    this.fileWatcher = new FileWatcher(this.auth, this.config, this.logger);
    this.pidFile = path.join(os.homedir(), '.vibereview-uploader', 'watcher.pid');
  }

  /**
   * Handle watch command
   */
  async watch(options: { daemon?: boolean } = {}): Promise<void> {
    try {
      // Pre-flight checks
      await this.performPreflightChecks();

      // Check if already running in daemon mode
      if (this.isDaemonRunning() && options.daemon) {
        console.log(chalk.yellow('⚠️  Watcher is already running in daemon mode'));
        console.log(chalk.gray('💡 Run "vibe-uploader stop" to stop the daemon'));
        return;
      }

      const claudePath = this.config.getClaudePath();
      
      if (options.daemon) {
        await this.startDaemon();
      } else {
        await this.startForeground();
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to start watcher: ${errorMessage}`));
      
      if (errorMessage.includes('authenticated')) {
        console.log(chalk.yellow('💡 Run "vibe-uploader login" first'));
      } else if (errorMessage.includes('auto-upload')) {
        console.log(chalk.yellow('💡 Run "vibe-uploader config --auto-upload true" to enable'));
      }
      
      process.exit(1);
    }
  }

  /**
   * Start watcher in foreground mode
   */
  private async startForeground(): Promise<void> {
    const claudePath = this.config.getClaudePath();
    const user = this.auth.getCurrentUser();
    const serverUrl = this.config.getServerUrl();

    // Display header
    const headerText = `🎯 VibeReview Uploader v1.0.0\n\n📁 Workspace: ${claudePath}\n👤 User: ${user?.email}\n🌐 Server: ${serverUrl.replace('https://', '').replace('http://', '')}\n\n🔍 Auto-upload: ${this.config.isAutoUploadEnabled() ? 'enabled' : 'disabled'}`;
    
    console.log(boxen(headerText, {
      padding: 1,
      margin: 1,
      borderStyle: 'round',
      borderColor: 'blue'
    }));

    const watchOptions: WatchOptions = {
      daemon: false,
      claudePath,
      ignoreInitial: false,
      stabilityThreshold: 2000,
      pollInterval: 100
    };

    await this.fileWatcher.startWatching(watchOptions);
  }

  /**
   * Start watcher in daemon mode
   */
  private async startDaemon(): Promise<void> {
    console.log(chalk.blue('🚀 Starting watcher in daemon mode...'));

    // Ensure PID directory exists
    const pidDir = path.dirname(this.pidFile);
    if (!fs.existsSync(pidDir)) {
      fs.mkdirSync(pidDir, { recursive: true });
    }

    // Spawn daemon process
    const scriptPath = path.resolve(__dirname, '../cli.js');
    const child = spawn(process.execPath, [scriptPath, 'watch'], {
      detached: true,
      stdio: 'ignore'
    });

    // Save PID
    fs.writeFileSync(this.pidFile, child.pid?.toString() || '');

    // Detach from parent
    child.unref();

    console.log(chalk.green(`✅ Daemon started with PID: ${child.pid}`));
    console.log(chalk.gray('💡 Use "vibe-uploader stop" to stop the daemon'));
    console.log(chalk.gray('💡 Use "vibe-uploader status" to check status'));

    // Wait a moment to see if it starts successfully
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    if (!this.isDaemonRunning()) {
      throw new Error('Daemon failed to start');
    }
  }

  /**
   * Stop daemon watcher
   */
  async stop(): Promise<void> {
    try {
      if (!this.isDaemonRunning()) {
        console.log(chalk.yellow('⚠️  No daemon is currently running'));
        return;
      }

      const pidStr = fs.readFileSync(this.pidFile, 'utf-8').trim();
      const pid = parseInt(pidStr);

      if (isNaN(pid)) {
        throw new Error('Invalid PID file');
      }

      console.log(chalk.blue(`🛑 Stopping daemon (PID: ${pid})...`));

      // Try to kill the process gracefully
      try {
        process.kill(pid, 'SIGTERM');
        
        // Wait for it to stop
        let attempts = 0;
        while (this.isProcessRunning(pid) && attempts < 10) {
          await new Promise(resolve => setTimeout(resolve, 500));
          attempts++;
        }

        // Force kill if still running
        if (this.isProcessRunning(pid)) {
          process.kill(pid, 'SIGKILL');
          await new Promise(resolve => setTimeout(resolve, 1000));
        }

      } catch (error) {
        // Process might already be dead
      }

      // Clean up PID file
      if (fs.existsSync(this.pidFile)) {
        fs.unlinkSync(this.pidFile);
      }

      console.log(chalk.green('✅ Daemon stopped successfully'));

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to stop daemon: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Check if daemon is running
   */
  private isDaemonRunning(): boolean {
    try {
      if (!fs.existsSync(this.pidFile)) {
        return false;
      }

      const pidStr = fs.readFileSync(this.pidFile, 'utf-8').trim();
      const pid = parseInt(pidStr);

      if (isNaN(pid)) {
        return false;
      }

      return this.isProcessRunning(pid);

    } catch (error) {
      return false;
    }
  }

  /**
   * Check if process is running by PID
   */
  private isProcessRunning(pid: number): boolean {
    try {
      process.kill(pid, 0); // Signal 0 just checks if process exists
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Perform pre-flight checks before starting watcher
   */
  private async performPreflightChecks(): Promise<void> {
    // Check authentication
    if (!this.auth.isAuthenticated()) {
      throw new Error('Not authenticated. Please login first.');
    }

    // Check auto-upload setting
    if (!this.config.isAutoUploadEnabled()) {
      throw new Error('Auto-upload is disabled. Enable it in config first.');
    }

    // Check Claude path exists and is accessible
    const claudePath = this.config.getClaudePath();
    try {
      if (!fs.existsSync(claudePath)) {
        fs.mkdirSync(claudePath, { recursive: true });
      }
      
      // Test write access
      const testFile = path.join(claudePath, '.vibe-uploader-test');
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      
    } catch (error) {
      throw new Error(`Cannot access Claude path: ${claudePath}. Check permissions.`);
    }

    // Test server connectivity (optional - don't fail if server is temporarily down)
    try {
      // This could be enhanced with actual server health check
      const serverUrl = this.config.getServerUrl();
      this.logger.info('Pre-flight check completed', { 
        claudePath, 
        serverUrl,
        authenticated: true 
      });
    } catch (error) {
      this.logger.warn('Server connectivity check failed', { error });
      // Don't fail - server might be temporarily unavailable
    }
  }

  /**
   * Get daemon status
   */
  getDaemonStatus(): { running: boolean; pid?: number; uptime?: string } {
    if (!this.isDaemonRunning()) {
      return { running: false };
    }

    try {
      const pidStr = fs.readFileSync(this.pidFile, 'utf-8').trim();
      const pid = parseInt(pidStr);

      // Try to get process start time for uptime calculation
      // This is platform-specific and approximate
      let uptime = 'Unknown';
      
      return {
        running: true,
        pid,
        uptime
      };

    } catch (error) {
      return { running: false };
    }
  }
}