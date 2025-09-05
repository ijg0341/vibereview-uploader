#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { AuthCommand } from './commands/auth.js';
import { UploadCommand } from './commands/upload.js';
import { ConfigCommand } from './commands/config.js';
import { StatusCommand } from './commands/status.js';
import { InitCommand } from './commands/init.js';
import { AutoSetupCommand } from './commands/auto-setup.js';

const program = new Command();

const packageInfo = {
  name: 'vibereview-uploader',
  version: '1.0.0',
  description: 'Claude Code session uploader for VibeReview'
};

program
  .name('vibe-uploader')
  .description(packageInfo.description)
  .version(packageInfo.version);

// Command handlers will be initialized when needed

// Auto setup command (all-in-one setup)
program
  .command('auto-setup')
  .description('Complete setup: signup, API setup, login, and 24h upload')
  .requiredOption('-n, --name <name>', '사용자 이름')
  .option('-s, --server-url <url>', 'API 서버 URL (기본값: https://api.vibereview.com)')
  .action(async (options) => {
    const autoSetupCommand = new AutoSetupCommand();
    await autoSetupCommand.run(options);
  });

// Init command (first time setup)
program
  .command('init')
  .description('Initial setup - configure server URL and settings')
  .action(async () => {
    const initCommand = new InitCommand();
    await initCommand.init();
  });

// Login command
program
  .command('login')
  .description('Login with OAuth or API key')
  .action(async () => {
    const authCommand = new AuthCommand();
    await authCommand.login();
  });

// Logout command
program
  .command('logout')
  .description('Logout and clear stored credentials')
  .action(async () => {
    const authCommand = new AuthCommand();
    await authCommand.logout();
  });

// Bulk upload command
program
  .command('upload-all')
  .description('Upload all Claude Code session files')
  .option('-d, --directory <path>', 'Claude projects directory (default: ~/.claude/projects)')
  .option('-r, --recent <duration>', 'Upload only recent files (e.g., 24h, 7d)')
  .option('-f, --force', 'Force upload even if files appear corrupted')
  .option('--dry-run', 'Show what files would be uploaded without actually uploading')
  .action(async (options) => {
    const uploadCommand = new UploadCommand();
    await uploadCommand.uploadAll(options);
  });

// Upload command
program
  .command('upload')
  .description('Manually upload session files')
  .argument('[file]', 'File path to upload')
  .option('-a, --all', 'Upload all files in directory')
  .option('-r, --recent <duration>', 'Upload recent files (e.g., 24h)')
  .option('-f, --force', 'Force upload even if file appears corrupted')
  .action(async (file, options) => {
    const uploadCommand = new UploadCommand();
    await uploadCommand.upload(file, options);
  });

// Config command
program
  .command('config')
  .description('Manage configuration settings')
  .option('--server-url <url>', 'Set server URL')
  .option('--claude-path <path>', 'Set Claude Code projects path')
  .option('--auto-upload <boolean>', 'Enable/disable auto upload')
  .action(async (options) => {
    const configCommand = new ConfigCommand();
    await configCommand.manageConfig(options);
  });

// Status command
program
  .command('status')
  .description('Show upload statistics and status')
  .action(async () => {
    const statusCommand = new StatusCommand();
    await statusCommand.showStatus();
  });

// History command
program
  .command('history')
  .description('Show upload history')
  .action(async () => {
    const statusCommand = new StatusCommand();
    await statusCommand.showHistory();
  });

// Auth status command
program
  .command('auth')
  .description('Show authentication status')
  .action(async () => {
    const authCommand = new AuthCommand();
    await authCommand.status();
  });

// Logs command
program
  .command('logs')
  .description('Show detailed logs')
  .option('--tail <number>', 'Show last N log entries', '50')
  .action(async (options) => {
    const statusCommand = new StatusCommand();
    await statusCommand.showLogs(parseInt(options.tail));
  });

// Global error handler
process.on('unhandledRejection', (reason, promise) => {
  console.error(chalk.red('❌ Unhandled promise rejection:'), reason);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error(chalk.red('❌ Uncaught exception:'), error);
  process.exit(1);
});

// Parse command line arguments
program.parse();