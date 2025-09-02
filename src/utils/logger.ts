import fs from 'fs';
import path from 'path';
import os from 'os';
import chalk from 'chalk';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
  data?: any;
}

export class Logger {
  private logDir: string;
  private logFile: string;
  private maxLogSize: number = 10 * 1024 * 1024; // 10MB
  private maxLogFiles: number = 5;
  private logLevel: LogLevel = LogLevel.INFO;

  constructor() {
    this.logDir = path.join(os.homedir(), '.vibereview-uploader', 'logs');
    this.logFile = path.join(this.logDir, 'uploader.log');
    this.ensureLogDir();
  }

  private ensureLogDir(): void {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  private formatTimestamp(): string {
    return new Date().toISOString();
  }

  private writeToFile(entry: LogEntry): void {
    try {
      const logLine = `${entry.timestamp} [${entry.level}] ${entry.message}${
        entry.data ? ` ${JSON.stringify(entry.data)}` : ''
      }\n`;

      // Check if we need to rotate logs
      if (fs.existsSync(this.logFile)) {
        const stats = fs.statSync(this.logFile);
        if (stats.size > this.maxLogSize) {
          this.rotateLogs();
        }
      }

      fs.appendFileSync(this.logFile, logLine);
    } catch (error) {
      // Silently fail to avoid infinite loops
    }
  }

  private rotateLogs(): void {
    try {
      for (let i = this.maxLogFiles - 1; i > 0; i--) {
        const oldFile = `${this.logFile}.${i}`;
        const newFile = `${this.logFile}.${i + 1}`;
        
        if (fs.existsSync(oldFile)) {
          if (i === this.maxLogFiles - 1) {
            fs.unlinkSync(oldFile);
          } else {
            fs.renameSync(oldFile, newFile);
          }
        }
      }

      if (fs.existsSync(this.logFile)) {
        fs.renameSync(this.logFile, `${this.logFile}.1`);
      }
    } catch (error) {
      // Silently fail
    }
  }

  private log(level: LogLevel, message: string, data?: any): void {
    if (level < this.logLevel) {
      return;
    }

    const entry: LogEntry = {
      timestamp: this.formatTimestamp(),
      level: LogLevel[level],
      message,
      data
    };

    this.writeToFile(entry);
  }

  debug(message: string, data?: any): void {
    this.log(LogLevel.DEBUG, message, data);
  }

  info(message: string, data?: any): void {
    this.log(LogLevel.INFO, message, data);
  }

  warn(message: string, data?: any): void {
    this.log(LogLevel.WARN, message, data);
  }

  error(message: string, data?: any): void {
    this.log(LogLevel.ERROR, message, data);
  }

  // CLI-specific methods for colored console output
  
  success(message: string, data?: any): void {
    console.log(chalk.green(`✅ ${message}`));
    this.info(`SUCCESS: ${message}`, data);
  }

  failure(message: string): void {
    console.log(chalk.red(`❌ ${message}`));
    this.error(`FAILURE: ${message}`);
  }

  progress(message: string): void {
    console.log(chalk.blue(`🔄 ${message}`));
    this.info(`PROGRESS: ${message}`);
  }

  notification(message: string): void {
    console.log(chalk.yellow(`📢 ${message}`));
    this.info(`NOTIFICATION: ${message}`);
  }

  /**
   * Get recent log entries
   */
  getRecentLogs(count: number = 50): LogEntry[] {
    try {
      if (!fs.existsSync(this.logFile)) {
        return [];
      }

      const content = fs.readFileSync(this.logFile, 'utf-8');
      const lines = content.trim().split('\n').filter(line => line.length > 0);
      
      return lines
        .slice(-count)
        .map(line => {
          try {
            // Parse log line: "timestamp [level] message data"
            const match = line.match(/^(.+?) \[(.+?)\] (.+)$/);
            if (match) {
              const [, timestamp, level, rest] = match;
              
              // Try to separate message and data
              let message = rest;
              let data: any;
              
              const lastBraceIndex = rest.lastIndexOf('{');
              if (lastBraceIndex > -1) {
                try {
                  const potentialJson = rest.substring(lastBraceIndex);
                  data = JSON.parse(potentialJson);
                  message = rest.substring(0, lastBraceIndex).trim();
                } catch {
                  // Not valid JSON, keep as message
                }
              }
              
              return { timestamp, level, message, data };
            }
            
            return {
              timestamp: new Date().toISOString(),
              level: 'INFO',
              message: line
            };
          } catch {
            return {
              timestamp: new Date().toISOString(),
              level: 'INFO',
              message: line
            };
          }
        });
    } catch (error) {
      return [];
    }
  }

  /**
   * Set log level
   */
  setLogLevel(level: LogLevel): void {
    this.logLevel = level;
  }
}