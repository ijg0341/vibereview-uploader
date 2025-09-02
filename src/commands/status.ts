import chalk from 'chalk';
import boxen from 'boxen';
import axios from 'axios';
import { AuthManager } from '../utils/auth-manager.js';
import { ConfigManager } from '../utils/config-manager.js';
import { Logger } from '../utils/logger.js';
import { FileWatcher } from '../utils/file-watcher.js';
import { WatchCommand } from './watch.js';
import { UploadHistoryItem } from '../types/upload.js';

export class StatusCommand {
  private auth?: AuthManager;
  private config: ConfigManager;
  private logger: Logger;
  private fileWatcher: FileWatcher;
  private watchCommand: WatchCommand;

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
    
    this.fileWatcher = new FileWatcher(this.auth, this.config, this.logger);
    this.watchCommand = new WatchCommand();
  }

  /**
   * Show overall status
   */
  async showStatus(): Promise<void> {
    try {
      console.log(chalk.blue('📊 VibeReview Uploader Status'));
      console.log();

      // Authentication status
      await this.showAuthStatus();
      console.log();

      // Watcher status
      await this.showWatcherStatus();
      console.log();

      // Upload statistics
      await this.showUploadStats();
      console.log();

      // System status
      await this.showSystemStatus();

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to get status: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Show authentication status
   */
  private async showAuthStatus(): Promise<void> {
    console.log(chalk.blue('🔐 Authentication'));
    
    if (!this.auth) {
      console.log(chalk.red('  ❌ Auth manager not configured'));
      return;
    }

    const authStatus = this.auth.getAuthStatus();
    const isAuth = this.auth.isAuthenticated();
    
    Object.entries(authStatus).forEach(([key, value]) => {
      const icon = key === 'Status' && value === 'Authenticated' ? '✅' : 
                   key === 'Status' ? '❌' : '  ';
      
      const color = key === 'Status' && value === 'Authenticated' ? 'green' :
                    key === 'Status' ? 'red' : 'gray';
      
      console.log(`  ${icon} ${key.padEnd(12)}: ${chalk[color](value)}`);
    });
  }

  /**
   * Show watcher status
   */
  private async showWatcherStatus(): Promise<void> {
    console.log(chalk.blue('👁️  File Watcher'));
    
    try {
      const daemonStatus = this.watchCommand.getDaemonStatus();
      const watcherStats = this.fileWatcher.getStatsDisplay();
      
      if (daemonStatus.running) {
        console.log(chalk.green('  ✅ Status       : Running (daemon mode)'));
        console.log(chalk.gray(`  📋 PID          : ${daemonStatus.pid}`));
        if (daemonStatus.uptime) {
          console.log(chalk.gray(`  ⏱️  Uptime       : ${daemonStatus.uptime}`));
        }
      } else {
        console.log(chalk.red('  ❌ Status       : Stopped'));
      }
      
      // Show watcher statistics if available
      Object.entries(watcherStats).forEach(([key, value]) => {
        if (key !== 'Status') {
          const icon = key === 'Queue Size' && value > 0 ? '🔄' : '  ';
          console.log(`  ${icon} ${key.padEnd(12)}: ${chalk.gray(value)}`);
        }
      });

    } catch (error) {
      console.log(chalk.red('  ❌ Unable to get watcher status'));
    }
  }

  /**
   * Show upload statistics
   */
  private async showUploadStats(): Promise<void> {
    console.log(chalk.blue('📈 Upload Statistics'));
    
    try {
      const stats = await this.getUploadStats();
      
      if (stats) {
        console.log(chalk.green(`  📤 Today         : ${stats.todayUploads} uploads`));
        console.log(chalk.gray(`  📊 This Week     : ${stats.weekUploads} uploads`));
        console.log(chalk.gray(`  📅 This Month    : ${stats.monthUploads} uploads`));
        console.log(chalk.gray(`  💾 Total Size    : ${this.formatFileSize(stats.totalSize)}`));
        
        if (stats.lastUpload) {
          console.log(chalk.gray(`  🕒 Last Upload   : ${stats.lastUpload}`));
        }
        
        if (stats.avgTokens > 0) {
          console.log(chalk.gray(`  🔢 Avg Tokens    : ${stats.avgTokens.toLocaleString()}`));
        }
      } else {
        console.log(chalk.yellow('  ⚠️  No upload statistics available'));
        console.log(chalk.gray('     (Requires authentication and server connection)'));
      }

    } catch (error) {
      console.log(chalk.yellow('  ⚠️  Unable to fetch upload statistics'));
      console.log(chalk.gray(`     ${error instanceof Error ? error.message : error}`));
    }
  }

  /**
   * Show system status
   */
  private async showSystemStatus(): Promise<void> {
    console.log(chalk.blue('⚙️  System'));
    
    const config = this.config.getConfig();
    
    // Server connectivity
    const serverStatus = await this.checkServerConnectivity();
    const serverIcon = serverStatus.connected ? '✅' : '❌';
    const serverColor = serverStatus.connected ? 'green' : 'red';
    
    console.log(`  ${serverIcon} Server       : ${chalk[serverColor](serverStatus.status)}`);
    console.log(chalk.gray(`     URL: ${config.server.url}`));
    
    if (serverStatus.responseTime) {
      console.log(chalk.gray(`     Response: ${serverStatus.responseTime}ms`));
    }
    
    // Claude path status
    const claudePath = config.claude.path;
    const pathExists = require('fs').existsSync(claudePath);
    const pathIcon = pathExists ? '✅' : '❌';
    const pathColor = pathExists ? 'green' : 'red';
    
    console.log(`  ${pathIcon} Claude Path  : ${chalk[pathColor](pathExists ? 'Accessible' : 'Not Found')}`);
    console.log(chalk.gray(`     Path: ${claudePath}`));
    
    // Configuration status
    const autoUpload = config.upload.autoUpload;
    const autoIcon = autoUpload ? '✅' : '⚠️';
    const autoColor = autoUpload ? 'green' : 'yellow';
    
    console.log(`  ${autoIcon} Auto Upload  : ${chalk[autoColor](autoUpload ? 'Enabled' : 'Disabled')}`);
  }

  /**
   * Show upload history
   */
  async showHistory(): Promise<void> {
    try {
      console.log(chalk.blue('📜 Upload History'));
      console.log();

      if (!this.auth?.isAuthenticated()) {
        console.log(chalk.red('❌ Authentication required to view upload history'));
        console.log(chalk.gray('💡 Run "vibe-uploader login" first'));
        return;
      }

      const history = await this.getUploadHistory();
      
      if (!history || history.length === 0) {
        console.log(chalk.yellow('📝 No upload history found'));
        return;
      }

      // Display history in a table-like format
      console.log(chalk.blue('Recent uploads (last 20):'));
      console.log();
      
      const headers = ['Date', 'Time', 'File', 'Status', 'Size'];
      const columnWidths = [12, 10, 30, 12, 10];
      
      // Header
      let headerRow = '';
      headers.forEach((header, i) => {
        headerRow += header.padEnd(columnWidths[i]);
      });
      console.log(chalk.bold(headerRow));
      console.log(chalk.gray('─'.repeat(headerRow.length)));
      
      // Data rows
      history.forEach(item => {
        const date = new Date(item.uploadedAt);
        const dateStr = date.toLocaleDateString();
        const timeStr = date.toLocaleTimeString().slice(0, 8);
        const filename = item.filename.length > 28 ? 
          item.filename.slice(0, 25) + '...' : 
          item.filename;
        
        const statusColor = item.status === 'processed' ? 'green' : 
                           item.status === 'processing' ? 'yellow' : 'red';
        const statusDisplay = chalk[statusColor](item.status.padEnd(columnWidths[3]));
        
        const sizeDisplay = this.formatFileSize(item.fileSize).padEnd(columnWidths[4]);
        
        console.log(
          dateStr.padEnd(columnWidths[0]) +
          timeStr.padEnd(columnWidths[1]) +
          filename.padEnd(columnWidths[2]) +
          statusDisplay +
          chalk.gray(sizeDisplay)
        );
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to get upload history: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Show recent logs
   */
  async showLogs(tailCount: number = 50): Promise<void> {
    try {
      console.log(chalk.blue(`📝 Recent Log Entries (last ${tailCount})`));
      console.log();

      const logs = this.logger.getRecentLogs(tailCount);
      
      if (logs.length === 0) {
        console.log(chalk.yellow('📝 No log entries found'));
        return;
      }

      logs.forEach(entry => {
        const timestamp = new Date(entry.timestamp).toLocaleString();
        const levelColor = {
          'ERROR': chalk.red,
          'WARN': chalk.yellow,
          'INFO': chalk.blue,
          'DEBUG': chalk.gray
        }[entry.level] || chalk.gray;
        
        console.log(
          chalk.gray(timestamp) + ' ' +
          levelColor(`[${entry.level}]`) + ' ' +
          entry.message
        );
        
        if (entry.data) {
          console.log(chalk.gray(`    ${JSON.stringify(entry.data)}`));
        }
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(`❌ Failed to get logs: ${errorMessage}`));
      process.exit(1);
    }
  }

  /**
   * Get upload statistics from server
   */
  private async getUploadStats(): Promise<any> {
    try {
      if (!this.auth?.isAuthenticated()) {
        return null;
      }

      const serverUrl = this.config.getServerUrl();
      const headers = this.auth.getAuthHeaders();

      const response = await axios.get(
        `${serverUrl}/api/metadata/stats`,
        { headers, timeout: 10000 }
      );

      return response.data;

    } catch (error) {
      return null;
    }
  }

  /**
   * Get upload history from server
   */
  private async getUploadHistory(): Promise<UploadHistoryItem[] | null> {
    try {
      if (!this.auth?.isAuthenticated()) {
        return null;
      }

      const serverUrl = this.config.getServerUrl();
      const headers = this.auth.getAuthHeaders();

      const response = await axios.get(
        `${serverUrl}/api/metadata/history?limit=20`,
        { headers, timeout: 10000 }
      );

      return response.data;

    } catch (error) {
      return null;
    }
  }

  /**
   * Check server connectivity
   */
  private async checkServerConnectivity(): Promise<{
    connected: boolean;
    status: string;
    responseTime?: number;
  }> {
    try {
      const serverUrl = this.config.getServerUrl();
      const startTime = Date.now();
      
      const response = await axios.get(`${serverUrl}/health`, {
        timeout: 5000,
        validateStatus: () => true // Accept any status code
      });
      
      const responseTime = Date.now() - startTime;
      
      if (response.status >= 200 && response.status < 300) {
        return {
          connected: true,
          status: 'Connected',
          responseTime
        };
      } else {
        return {
          connected: false,
          status: `HTTP ${response.status}`,
          responseTime
        };
      }

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          return { connected: false, status: 'Connection refused' };
        } else if (error.code === 'ENOTFOUND') {
          return { connected: false, status: 'Host not found' };
        } else if (error.code === 'ECONNABORTED') {
          return { connected: false, status: 'Timeout' };
        }
      }
      
      return { 
        connected: false, 
        status: error instanceof Error ? error.message : 'Unknown error'
      };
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