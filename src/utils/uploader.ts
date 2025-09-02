import fs from 'fs';
import path from 'path';
import FormData from 'form-data';
import axios, { AxiosResponse } from 'axios';
import mime from 'mime-types';
import ora from 'ora';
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
   * Upload a single file
   */
  async uploadFile(filePath: string, options: {
    force?: boolean;
    silent?: boolean;
  } = {}): Promise<UploadResponse> {
    const spinner = options.silent ? null : ora('Preparing upload...').start();
    
    try {
      // Validate authentication
      if (!this.auth.isAuthenticated()) {
        throw new Error('Not authenticated. Please run: vibe-uploader login');
      }

      // Validate file exists
      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }

      const stats = fs.statSync(filePath);
      if (!stats.isFile()) {
        throw new Error(`Path is not a file: ${filePath}`);
      }

      // Validate file type and content
      const validation = await this.validateFile(filePath, options.force);
      if (!validation.isValid) {
        throw new Error(validation.error || 'File validation failed');
      }

      spinner?.start('Uploading file...');

      // Prepare form data
      const formData = new FormData();
      formData.append('file', fs.createReadStream(filePath));
      formData.append('tool_name', 'claude-code');
      formData.append('session_date', this.extractDateFromPath(filePath));
      
      // Add metadata if available
      const metadata = validation.metadata;
      if (metadata) {
        formData.append('working_directory', metadata.workingDirectory);
        formData.append('interaction_count', metadata.interactionCount.toString());
        formData.append('estimated_tokens', metadata.estimatedTokens.toString());
        
        if (metadata.toolsUsed.length > 0) {
          formData.append('tools_used', JSON.stringify(metadata.toolsUsed));
        }
      }

      // Make upload request
      const serverUrl = this.config.getServerUrl();
      const response = await this.makeUploadRequest(serverUrl, formData);

      spinner?.succeed(`Upload successful: ${path.basename(filePath)}`);

      const result: UploadResponse = {
        success: true,
        fileId: response.data.fileId,
        message: 'File uploaded successfully',
        sessionStats: {
          promptCount: metadata?.interactionCount || 0,
          totalTokens: metadata?.estimatedTokens || 0,
          duration: this.calculateDuration(metadata)
        }
      };

      this.logger.success(`File uploaded: ${filePath}`, {
        fileId: result.fileId,
        stats: result.sessionStats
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
    const maxConcurrent = options.concurrent || 3;
    const results: UploadResponse[] = [];
    
    this.logger.info(`Starting batch upload of ${filePaths.length} files`);

    // Process files in batches
    for (let i = 0; i < filePaths.length; i += maxConcurrent) {
      const batch = filePaths.slice(i, i + maxConcurrent);
      
      const batchPromises = batch.map(filePath => 
        this.uploadFile(filePath, { 
          force: options.force,
          silent: true 
        })
      );

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);

      // Brief pause between batches to avoid overwhelming the server
      if (i + maxConcurrent < filePaths.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.length - successful;
    
    console.log(`\n📊 Batch upload completed: ${successful} successful, ${failed} failed`);
    
    return results;
  }

  /**
   * Validate file before upload
   */
  private async validateFile(filePath: string, force = false): Promise<{
    isValid: boolean;
    error?: string;
    metadata?: any;
  }> {
    try {
      const filename = path.basename(filePath);

      // Check if it looks like a Claude Code session file
      if (!this.claudeDetector.isClaudeSessionFile(filename) && !force) {
        return {
          isValid: false,
          error: 'File does not appear to be a Claude Code session file. Use --force to override.'
        };
      }

      // Check file size (max 100MB)
      const stats = fs.statSync(filePath);
      const maxSize = 100 * 1024 * 1024; // 100MB
      if (stats.size > maxSize) {
        return {
          isValid: false,
          error: `File too large: ${(stats.size / 1024 / 1024).toFixed(1)}MB (max 100MB)`
        };
      }

      // Check file type
      const mimeType = mime.lookup(filePath);
      const allowedTypes = [
        'application/json',
        'text/plain',
        'application/x-ndjson'
      ];
      
      if (mimeType && !allowedTypes.includes(mimeType) && !force) {
        return {
          isValid: false,
          error: `Unsupported file type: ${mimeType}. Use --force to override.`
        };
      }

      // Try to parse and extract metadata
      let metadata;
      try {
        metadata = await this.claudeDetector.extractMetadata(filePath);
      } catch (error) {
        if (!force) {
          return {
            isValid: false,
            error: `Failed to parse file content: ${error instanceof Error ? error.message : error}. Use --force to override.`
          };
        }
      }

      return {
        isValid: true,
        metadata
      };

    } catch (error) {
      return {
        isValid: false,
        error: `Validation error: ${error instanceof Error ? error.message : error}`
      };
    }
  }

  /**
   * Make HTTP upload request with retry logic
   */
  private async makeUploadRequest(serverUrl: string, formData: FormData, retries = 3): Promise<AxiosResponse> {
    const headers = this.auth.getAuthHeaders();
    delete headers['Content-Type']; // Let axios set it for multipart

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const response = await axios.post(
          `${serverUrl}/api/upload/file`,
          formData,
          {
            headers: {
              ...headers,
              ...formData.getHeaders()
            },
            timeout: 60000, // 60 seconds
            maxBodyLength: Infinity,
            maxContentLength: Infinity
          }
        );

        if (response.status === 200 || response.status === 201) {
          return response;
        }

        throw new Error(`Server returned ${response.status}: ${response.statusText}`);

      } catch (error) {
        this.logger.warn(`Upload attempt ${attempt} failed`, { 
          error: error instanceof Error ? error.message : error 
        });

        if (attempt === retries) {
          // Try to refresh token on auth errors
          if (axios.isAxiosError(error) && error.response?.status === 401) {
            const refreshed = await this.auth.refreshToken();
            if (refreshed) {
              return this.makeUploadRequest(serverUrl, formData, 1);
            }
            throw new Error('Authentication expired. Please run: vibe-uploader login');
          }

          throw error;
        }

        // Exponential backoff
        await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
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
      if (!this.auth.isAuthenticated()) {
        throw new Error('Not authenticated');
      }

      const serverUrl = this.config.getServerUrl();
      const headers = this.auth.getAuthHeaders();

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
}