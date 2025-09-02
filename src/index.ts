// Library entry point for programmatic usage

export * from './types/config.js';
export * from './types/upload.js';
export * from './types/claude.js';

// Core utilities
export { ConfigManager } from './utils/config-manager.js';
export { AuthManager } from './utils/auth-manager.js';
export { Uploader } from './utils/uploader.js';
export { Logger } from './utils/logger.js';
export { ClaudeDetector } from './utils/claude-detector.js';

// Version info
export const version = '1.0.0';