import fs from 'fs';
import path from 'path';
import os from 'os';
import { ClaudeSession, ClaudeInteraction, ClaudeSessionMetadata } from '../types/claude.js';

export class ClaudeDetector {
  private claudeProjectsPath: string;
  
  // Claude Code session file patterns
  private sessionPatterns: RegExp[] = [
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl$/,  // UUID.jsonl (Claude Code format)
    /session-\d{4}-\d{2}-\d{2}.*\.jsonl$/,     // session-2025-01-15-14-30.jsonl
    /.*\.claude-session\.jsonl$/,               // project.claude-session.jsonl
    /claude-session-.*\.jsonl$/,                // claude-session-abc123.jsonl
    /.*-session-\d{8,}.*\.jsonl$/,              // any-session-timestamp.jsonl
    /session_\d{4}_\d{2}_\d{2}.*\.jsonl$/      // session_2025_01_15.jsonl
  ];

  constructor() {
    this.claudeProjectsPath = path.join(os.homedir(), '.claude', 'projects');
  }

  /**
   * Get Claude Code projects path
   */
  getClaudeProjectsPath(): string {
    return this.claudeProjectsPath;
  }

  /**
   * Set custom Claude projects path
   */
  setClaudeProjectsPath(claudePath: string): void {
    this.claudeProjectsPath = claudePath;
  }

  /**
   * Check if filename matches Claude Code session patterns
   */
  isClaudeSessionFile(filename: string): boolean {
    return this.sessionPatterns.some(pattern => pattern.test(filename));
  }

  /**
   * Find all Claude Code session files in directory (recursive)
   */
  findSessionFiles(directory?: string): string[] {
    const searchDir = directory || this.claudeProjectsPath;
    
    if (!fs.existsSync(searchDir)) {
      return [];
    }

    try {
      return this.findSessionFilesRecursive(searchDir)
        .sort((a, b) => {
          // Sort by modification time (newest first)
          const statsA = fs.statSync(a);
          const statsB = fs.statSync(b);
          return statsB.mtime.getTime() - statsA.mtime.getTime();
        });
    } catch (error) {
      return [];
    }
  }

  /**
   * Recursively find session files
   */
  private findSessionFilesRecursive(directory: string): string[] {
    const results: string[] = [];
    
    try {
      const items = fs.readdirSync(directory);
      
      for (const item of items) {
        const fullPath = path.join(directory, item);
        const stats = fs.statSync(fullPath);
        
        if (stats.isDirectory()) {
          // Recursively search subdirectories
          results.push(...this.findSessionFilesRecursive(fullPath));
        } else if (stats.isFile() && this.isClaudeSessionFile(item)) {
          results.push(fullPath);
        }
      }
      
      return results;
    } catch (error) {
      return [];
    }
  }

  /**
   * Find recent session files within time range
   */
  findRecentSessionFiles(duration: string, directory?: string): string[] {
    const allFiles = this.findSessionFiles(directory);
    const cutoffTime = this.parseDuration(duration);
    
    if (!cutoffTime) {
      return [];
    }

    return allFiles.filter(filePath => {
      try {
        const stats = fs.statSync(filePath);
        return stats.mtime.getTime() > cutoffTime.getTime();
      } catch (error) {
        return false;
      }
    });
  }

  /**
   * Parse duration string (e.g., "24h", "7d", "2w")
   */
  private parseDuration(duration: string): Date | null {
    const match = duration.match(/^(\d+)([hdwm])$/);
    if (!match) {
      return null;
    }

    const amount = parseInt(match[1]);
    const unit = match[2];
    const now = new Date();

    switch (unit) {
      case 'h': // hours
        return new Date(now.getTime() - (amount * 60 * 60 * 1000));
      case 'd': // days
        return new Date(now.getTime() - (amount * 24 * 60 * 60 * 1000));
      case 'w': // weeks
        return new Date(now.getTime() - (amount * 7 * 24 * 60 * 60 * 1000));
      case 'm': // months (approximate)
        return new Date(now.getTime() - (amount * 30 * 24 * 60 * 60 * 1000));
      default:
        return null;
    }
  }

  /**
   * Extract metadata from Claude Code session file
   */
  async extractMetadata(filePath: string): Promise<ClaudeSessionMetadata> {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const filename = path.basename(filePath);
      
      // Try to parse as JSONL (most common for Claude Code)
      const interactions = this.parseJsonl(content);
      
      // Extract working directory (try to infer from content)
      const workingDirectory = this.inferWorkingDirectory(interactions, filePath);
      
      // Count interactions and estimate tokens
      const interactionCount = interactions.length;
      const estimatedTokens = this.estimateTokens(interactions);
      
      // Extract tools used
      const toolsUsed = this.extractToolsUsed(interactions);
      
      // Extract session date
      const sessionDate = this.extractSessionDate(filename, filePath);

      return {
        filename,
        sessionDate,
        workingDirectory,
        interactionCount,
        estimatedTokens,
        toolsUsed
      };

    } catch (error) {
      throw new Error(`Failed to extract metadata from ${filePath}: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Parse JSONL content into interactions
   */
  private parseJsonl(content: string): ClaudeInteraction[] {
    const lines = content.trim().split('\n').filter(line => line.trim().length > 0);
    const interactions: ClaudeInteraction[] = [];

    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        
        // Handle different Claude Code session formats
        if (parsed.type && (parsed.type === 'user' || parsed.type === 'assistant')) {
          interactions.push({
            id: parsed.id || `${Date.now()}-${Math.random()}`,
            timestamp: parsed.timestamp || new Date().toISOString(),
            type: parsed.type,
            content: parsed.content || parsed.message || '',
            metadata: {
              tokens: parsed.tokens,
              model: parsed.model,
              toolCalls: parsed.tool_calls || []
            }
          });
        } else if (parsed.message) {
          // Alternative format
          interactions.push({
            id: parsed.id || `${Date.now()}-${Math.random()}`,
            timestamp: parsed.timestamp || new Date().toISOString(),
            type: parsed.role === 'user' ? 'user' : 'assistant',
            content: parsed.message,
            metadata: parsed.metadata || {}
          });
        }
      } catch (error) {
        // Skip malformed lines but continue parsing
        continue;
      }
    }

    return interactions;
  }

  /**
   * Infer working directory from session content or file path
   */
  private inferWorkingDirectory(interactions: ClaudeInteraction[], filePath: string): string {
    // Try to find working directory mentions in the content
    for (const interaction of interactions) {
      const content = interaction.content.toLowerCase();
      
      // Look for common patterns
      const patterns = [
        /working directory[:\s]+([^\n\r]+)/i,
        /current directory[:\s]+([^\n\r]+)/i,
        /project path[:\s]+([^\n\r]+)/i,
        /workspace[:\s]+([^\n\r]+)/i
      ];

      for (const pattern of patterns) {
        const match = content.match(pattern);
        if (match) {
          return match[1].trim();
        }
      }
    }

    // Fallback to file directory or current working directory
    const fileDir = path.dirname(filePath);
    if (fileDir !== this.claudeProjectsPath) {
      return fileDir;
    }

    return process.cwd();
  }

  /**
   * Estimate token count from interactions
   */
  private estimateTokens(interactions: ClaudeInteraction[]): number {
    let totalTokens = 0;

    for (const interaction of interactions) {
      // Use actual token count if available
      if (interaction.metadata?.tokens) {
        totalTokens += interaction.metadata.tokens;
      } else {
        // Rough estimate: 1 token ≈ 4 characters for English text
        const contentLength = interaction.content.length;
        const estimatedTokens = Math.ceil(contentLength / 4);
        totalTokens += estimatedTokens;
      }
    }

    return totalTokens;
  }

  /**
   * Extract tools used from interactions
   */
  private extractToolsUsed(interactions: ClaudeInteraction[]): string[] {
    const toolsSet = new Set<string>();

    for (const interaction of interactions) {
      if (interaction.metadata?.toolCalls) {
        interaction.metadata.toolCalls.forEach(tool => toolsSet.add(tool));
      }

      // Look for common tool patterns in content
      const content = interaction.content;
      const toolPatterns = [
        /\bRead\b/g,
        /\bWrite\b/g,
        /\bEdit\b/g,
        /\bBash\b/g,
        /\bGlob\b/g,
        /\bGrep\b/g,
        /\bTask\b/g,
        /\bWebFetch\b/g,
        /\bWebSearch\b/g
      ];

      toolPatterns.forEach(pattern => {
        if (pattern.test(content)) {
          const toolName = pattern.source.replace(/\\b/g, '');
          toolsSet.add(toolName);
        }
      });
    }

    return Array.from(toolsSet);
  }

  /**
   * Extract session date from filename or file stats
   */
  private extractSessionDate(filename: string, filePath: string): string {
    // Try to extract from filename
    const patterns = [
      /(\d{4}-\d{2}-\d{2})/,        // YYYY-MM-DD
      /(\d{4})(\d{2})(\d{2})/       // YYYYMMDD
    ];

    for (const pattern of patterns) {
      const match = filename.match(pattern);
      if (match) {
        if (match[1].includes('-')) {
          return match[1];
        } else if (match[1] && match[2] && match[3]) {
          return `${match[1]}-${match[2]}-${match[3]}`;
        }
      }
    }

    // Fallback to file modification date
    try {
      const stats = fs.statSync(filePath);
      return new Date(stats.mtime).toISOString().split('T')[0];
    } catch (error) {
      return new Date().toISOString().split('T')[0];
    }
  }

  /**
   * Watch for new session files
   */
  watchForNewSessions(callback: (filePath: string) => void, directory?: string): void {
    const watchDir = directory || this.claudeProjectsPath;
    
    if (!fs.existsSync(watchDir)) {
      fs.mkdirSync(watchDir, { recursive: true });
    }

    // Simple polling approach for cross-platform compatibility
    const existingFiles = new Set(this.findSessionFiles(watchDir));
    
    setInterval(() => {
      const currentFiles = this.findSessionFiles(watchDir);
      
      for (const filePath of currentFiles) {
        if (!existingFiles.has(filePath)) {
          existingFiles.add(filePath);
          callback(filePath);
        }
      }
    }, 2000); // Check every 2 seconds
  }
}