import fs from 'fs';
import path from 'path';
import FormData from 'form-data';
import axios, { AxiosResponse } from 'axios';
import mime from 'mime-types';
import ora from 'ora';
import chalk from 'chalk';
import { AuthManager } from './auth-manager.js';
import { ConfigManager } from './config-manager.js';
import { Logger } from './logger.js';
import { ClaudeDetector } from './claude-detector.js';
import { UploadResponse, UploadStatus } from '../types/upload.js';

export class Uploader {
  private auth: AuthManager;
  private config: ConfigManager;
  private logger: Logger;
  private claudeDetector: ClaudeDetector;
  private guestUserId?: string;

  constructor(
    auth?: AuthManager,
    config?: ConfigManager,
    logger?: Logger
  ) {
    this.config = config || new ConfigManager();
    this.logger = logger || new Logger();
    this.auth = auth || new AuthManager(this.config, this.logger);
    this.claudeDetector = new ClaudeDetector();
  }

  /**
   * Set guest mode with guest user ID
   */
  setGuestMode(guestUserId: string): void {
    this.guestUserId = guestUserId;
  }

  /**
   * Clear guest mode
   */
  clearGuestMode(): void {
    this.guestUserId = undefined;
  }

  /**
   * Check if guest mode is active
   */
  isGuestMode(): boolean {
    return !!this.guestUserId;
  }

  /**
   * Upload a single file
   */
  async uploadFile(filePath: string, options: {
    force?: boolean;
    silent?: boolean;
  } = {}): Promise<UploadResponse> {
    const spinner = options.silent ? null : ora('Preparing upload...').start();
    
    try {
      // Validate authentication (skip for guest mode)
      if (!this.isGuestMode() && !this.auth.isAuthenticated()) {
        throw new Error('Not authenticated. Please run: vibe-uploader login');
      }

      // Validate file exists
      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }

      const fileStats = fs.statSync(filePath);
      if (!fileStats.isFile()) {
        throw new Error(`Path is not a file: ${filePath}`);
      }

      // Simple validation
      const validation = this.validateFileSimple(filePath, options.force);
      if (!validation.isValid) {
        throw new Error(validation.error || '파일 검증 실패');
      }
      const maxSize = 100 * 1024 * 1024; // 100MB
      if (fileStats.size > maxSize && !options.force) {
        throw new Error(`파일이 너무 큽니다: ${(fileStats.size / 1024 / 1024).toFixed(1)}MB (최대 100MB). --force로 강제 업로드 가능`);
      }

      spinner?.start('파일 업로드 중...');

      // Prepare form data (minimal - just file)
      const formData = new FormData();
      // Set max listeners to avoid memory leak warning
      formData.setMaxListeners(15);
      formData.append('file', fs.createReadStream(filePath));
      formData.append('tool_name', 'claude-code');

      // Make upload request
      const serverUrl = this.config.getServerUrl();
      // console.log(chalk.gray(`🔗 Uploading to: ${serverUrl}/api/upload/file`));
      
      const response = await this.makeUploadRequest(serverUrl, formData);

      spinner?.succeed(`업로드 완료: ${path.basename(filePath)}`);

      const result: UploadResponse = {
        success: true,
        fileId: response.data.data?.file_id || response.data.fileId || response.data.id,
        message: '파일 업로드 성공'
      };

      this.logger.success(`File uploaded: ${filePath}`, {
        fileId: result.fileId,
        size: this.formatFileSize(fileStats.size)
      });

      return result;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Upload failed';
      
      spinner?.fail(`Upload failed: ${errorMessage}`);
      this.logger.error('Upload failed', { 
        filePath, 
        error: errorMessage 
      });

      return {
        success: false,
        message: errorMessage
      };
    }
  }

  /**
   * Upload multiple files
   */
  async uploadFiles(filePaths: string[], options: {
    force?: boolean;
    concurrent?: number;
  } = {}): Promise<UploadResponse[]> {
    const maxConcurrent = options.concurrent || 1; // Reduce to 1 for better debugging
    const results: UploadResponse[] = [];
    
    this.logger.info(`Starting batch upload of ${filePaths.length} files`);
    console.log(chalk.blue(`📦 배치 업로드 시작: ${filePaths.length}개 파일`));

    // Process files one by one for better error tracking
    for (let i = 0; i < filePaths.length; i++) {
      const filePath = filePaths[i];
      const fileName = path.basename(filePath);
      
      console.log(chalk.gray(`\n[${i + 1}/${filePaths.length}] 📄 ${fileName} 업로드 중...`));
      
      try {
        const result = await this.uploadFile(filePath, { 
          force: options.force,
          silent: true 
        });
        
        results.push(result);
        
        if (result.success) {
          console.log(chalk.green(`  ✅ 성공`));
        } else {
          console.log(chalk.red(`  ❌ 실패: ${result.message}`));
        }
        
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.log(chalk.red(`  ❌ 에러: ${errorMessage}`));
        
        results.push({
          success: false,
          message: errorMessage
        });
      }

      // Brief pause between uploads
      if (i < filePaths.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.length - successful;
    
    console.log(chalk.blue(`\n📊 배치 업로드 완료: ${successful}개 성공, ${failed}개 실패`));
    
    return results;
  }

  /**
   * Simple file validation (no parsing)
   */
  private validateFileSimple(filePath: string, force = false): {
    isValid: boolean;
    error?: string;
  } {
    try {
      const filename = path.basename(filePath);

      // Check if it looks like a Claude Code session file
      if (!this.claudeDetector.isClaudeSessionFile(filename) && !force) {
        return {
          isValid: false,
          error: 'Claude Code 세션 파일이 아닌 것 같습니다. --force로 강제 업로드 가능'
        };
      }

      return { isValid: true };

    } catch (error) {
      return {
        isValid: false,
        error: `파일 검증 오류: ${error instanceof Error ? error.message : error}`
      };
    }
  }

  /**
   * Make HTTP upload request with retry logic
   */
  private async makeUploadRequest(serverUrl: string, formData: FormData, retries = 1): Promise<AxiosResponse> {
    let headers: Record<string, string> = {};

    if (this.isGuestMode()) {
      // Guest mode: use X-Guest-User-Id header
      headers['X-Guest-User-Id'] = this.guestUserId!;
    } else {
      // Regular mode: use auth headers
      headers = this.auth.getAuthHeaders();
    }

    delete headers['Content-Type']; // Let axios set it for multipart

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        // console.log(chalk.gray(`📤 시도 ${attempt}/${retries}: POST ${serverUrl}/api/upload/file`));
        // console.log(chalk.gray(`📡 헤더:`, JSON.stringify(headers, null, 2)));
        
        const response = await axios.post(
          `${serverUrl}/api/upload/file`,
          formData,
          {
            headers: {
              ...headers,
              ...formData.getHeaders()
            },
            timeout: 10000, // 10 seconds - skip slow files
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            // onUploadProgress: (progressEvent) => {
            //   if (progressEvent.total) {
            //     const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            //     console.log(chalk.gray(`📈 진행률: ${percent}%`));
            //   }
            // }
          }
        );

        // console.log(chalk.gray(`📨 응답 상태: ${response.status}`));
        // console.log(chalk.gray(`📨 응답:`, JSON.stringify(response.data, null, 2)));

        if (response.status === 200 || response.status === 201) {
          return response;
        }

        throw new Error(`서버 응답 오류 ${response.status}: ${response.statusText}`);

      } catch (error) {
        console.log(chalk.red(`❌ 업로드 시도 ${attempt} 실패`));
        
        if (axios.isAxiosError(error)) {
          if (error.code === 'ECONNREFUSED') {
            console.log(chalk.red(`  • 연결 거부됨 - 서버가 ${serverUrl}에서 실행 중인지 확인하세요`));
          } else if (error.code === 'ECONNABORTED') {
            console.log(chalk.yellow(`  • 타임아웃 (10초) - 파일이 크거나 네트워크가 느려서 스킵합니다`));
          } else if (error.response) {
            console.log(chalk.red(`  • HTTP ${error.response.status}: ${error.response.statusText}`));
            if (error.response.data) {
              console.log(chalk.gray(`  • 서버 응답:`, JSON.stringify(error.response.data, null, 2)));
            }
          } else {
            console.log(chalk.red(`  • 네트워크 오류: ${error.message}`));
          }
        } else {
          console.log(chalk.red(`  • 알 수 없는 오류: ${error}`));
        }

        this.logger.warn(`Upload attempt ${attempt} failed`, { 
          error: error instanceof Error ? error.message : error 
        });

        if (attempt === retries) {
          // Handle auth errors  
          if (axios.isAxiosError(error) && error.response?.status === 401) {
            throw new Error('인증이 만료되었거나 잘못되었습니다. vibe-uploader login을 다시 실행하세요');
          }

          throw error;
        }

        // Clean up FormData to prevent memory leaks
        try {
          formData.destroy();
        } catch (e) {
          // Ignore cleanup errors
        }
        
        // Wait before retry (only if retries > 1)
        if (attempt < retries) {
          console.log(chalk.yellow(`⏳ 2초 후 재시도...`));
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
    }

    throw new Error('Upload failed after all retries');
  }

  /**
   * Extract session date from file path
   */
  private extractDateFromPath(filePath: string): string {
    const filename = path.basename(filePath);
    
    // Try to extract date from common Claude Code patterns
    const patterns = [
      /session-(\d{4}-\d{2}-\d{2})/,        // session-2025-01-15-14-30.jsonl
      /(\d{4}-\d{2}-\d{2})/,               // any YYYY-MM-DD pattern
      /(\d{8})/                            // YYYYMMDD pattern
    ];

    for (const pattern of patterns) {
      const match = filename.match(pattern);
      if (match) {
        const dateStr = match[1];
        if (dateStr.includes('-')) {
          return dateStr;
        } else if (dateStr.length === 8) {
          // Convert YYYYMMDD to YYYY-MM-DD
          return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
        }
      }
    }

    // Fallback to file modification date
    const stats = fs.statSync(filePath);
    return new Date(stats.mtime).toISOString().split('T')[0];
  }

  /**
   * Calculate session duration from metadata
   */
  private calculateDuration(metadata?: any): string | undefined {
    if (!metadata || !metadata.interactions || metadata.interactions.length < 2) {
      return undefined;
    }

    const first = new Date(metadata.interactions[0].timestamp);
    const last = new Date(metadata.interactions[metadata.interactions.length - 1].timestamp);
    
    const durationMs = last.getTime() - first.getTime();
    const minutes = Math.floor(durationMs / 60000);
    
    if (minutes < 60) {
      return `${minutes}m`;
    } else {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = minutes % 60;
      return `${hours}h ${remainingMinutes}m`;
    }
  }

  /**
   * Get upload status for a file
   */
  async getUploadStatus(fileId: string): Promise<UploadStatus | null> {
    try {
      if (!this.isGuestMode() && !this.auth.isAuthenticated()) {
        throw new Error('Not authenticated');
      }

      const serverUrl = this.config.getServerUrl();
      let headers: Record<string, string> = {};

      if (this.isGuestMode()) {
        headers['X-Guest-User-Id'] = this.guestUserId!;
      } else {
        headers = this.auth.getAuthHeaders();
      }

      const response = await axios.get(
        `${serverUrl}/api/upload/status/${fileId}`,
        { headers }
      );

      return response.data as UploadStatus;

    } catch (error) {
      this.logger.error('Failed to get upload status', {
        fileId,
        error: error instanceof Error ? error.message : error
      });
      return null;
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