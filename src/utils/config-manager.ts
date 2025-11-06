import Configstore from 'configstore';
import os from 'os';
import path from 'path';
import { Config, AuthUser, AuthSession } from '../types/config.js';

export class ConfigManager {
  private store: Configstore;
  private defaultConfig: Config;

  constructor() {
    this.store = new Configstore('vibereview-uploader', {}, {
      globalConfigPath: true
    });
    
    this.defaultConfig = {
      auth: {},
      server: {
        url: '' // Will be set during init
      },
      claude: {
        path: path.join(os.homedir(), '.claude', 'projects')
      },
      upload: {
        autoUpload: true
      }
    };
  }

  /**
   * Get full configuration with defaults
   */
  getConfig(): Config {
    return {
      ...this.defaultConfig,
      ...this.store.all
    };
  }

  /**
   * Get specific config value
   */
  get<T>(key: string): T {
    return this.store.get(key);
  }

  /**
   * Set config value
   */
  set(key: string, value: any): void {
    this.store.set(key, value);
  }

  /**
   * Delete config key
   */
  delete(key: string): void {
    this.store.delete(key);
  }

  /**
   * Clear all configuration
   */
  clear(): void {
    this.store.clear();
  }

  // Auth-specific methods
  
  /**
   * Store authentication token
   */
  setAuthToken(token: string): void {
    this.set('auth.token', token);
  }

  /**
   * Get authentication token
   */
  getAuthToken(): string | undefined {
    return this.get<string>('auth.token');
  }

  /**
   * Store user information
   */
  setUser(user: AuthUser): void {
    this.set('auth.user', user);
  }

  /**
   * Get user information
   */
  getUser(): AuthUser | undefined {
    return this.get<AuthUser>('auth.user');
  }

  /**
   * Store complete auth session
   */
  setAuthSession(session: AuthSession): void {
    this.setAuthToken(session.access_token);
    this.setUser(session.user);
    if (session.refresh_token) {
      this.set('auth.refresh_token', session.refresh_token);
    }
    if (session.expires_in) {
      this.set('auth.expires_in', session.expires_in);
      this.set('auth.authenticated_at', Date.now());
    }
  }

  /**
   * Clear all auth data
   */
  clearAuth(): void {
    this.delete('auth.token');
    this.delete('auth.user');
    this.delete('auth.refresh_token');
    this.delete('auth.expires_in');
    this.delete('auth.authenticated_at');
    this.delete('auth.apiKey');
    this.delete('auth.method');
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    const token = this.getAuthToken();
    const authenticatedAt = this.get<number>('auth.authenticated_at');
    const expiresIn = this.get<number>('auth.expires_in');
    
    if (!token || !authenticatedAt || !expiresIn) {
      return false;
    }

    // Check if token has expired
    const now = Date.now();
    const expiresAt = authenticatedAt + (expiresIn * 1000);
    
    return now < expiresAt;
  }

  // Server configuration

  /**
   * Set server URL
   */
  setServerUrl(url: string): void {
    this.set('server.url', url);
  }

  /**
   * Get server URL
   */
  getServerUrl(): string {
    const url = this.get<string>('server.url');
    if (!url || url === '') {
      // Default to production server
      return 'https://vibereview-api-production.up.railway.app';
    }
    return url;
  }

  // Claude configuration

  /**
   * Set Claude projects path
   */
  setClaudePath(path: string): void {
    this.set('claude.path', path);
  }

  /**
   * Get Claude projects path
   */
  getClaudePath(): string {
    return this.get<string>('claude.path') || this.defaultConfig.claude.path;
  }

  // Upload configuration

  /**
   * Enable/disable auto upload
   */
  setAutoUpload(enabled: boolean): void {
    this.set('upload.autoUpload', enabled);
  }

  /**
   * Check if auto upload is enabled
   */
  isAutoUploadEnabled(): boolean {
    const value = this.get<boolean>('upload.autoUpload');
    return value !== undefined ? value : this.defaultConfig.upload.autoUpload;
  }

  /**
   * Set API key
   */
  setApiKey(apiKey: string): void {
    this.set('auth.apiKey', apiKey);
  }

  /**
   * Get API key
   */
  getApiKey(): string | undefined {
    return this.get<string>('auth.apiKey');
  }

  /**
   * Check if server is configured (explicitly set by user)
   */
  isServerConfigured(): boolean {
    const url = this.get<string>('server.url');
    return !!url && url !== '' && url.startsWith('http');
  }

  /**
   * Get configuration display for CLI
   */
  getDisplayConfig(): Record<string, any> {
    const config = this.getConfig();
    const user = this.getUser();
    const authMethod = this.get<string>('auth.method');

    return {
      'Server URL': config.server.url || 'Not configured',
      'Claude Path': config.claude.path,
      'Auto Upload': config.upload.autoUpload ? 'enabled' : 'disabled',
      'Auth Method': authMethod || 'None',
      'User': user?.email || 'not logged in',
      'Authenticated': this.isAuthenticated() ? 'yes' : 'no'
    };
  }

  // Guest user methods

  /**
   * Set guest user email
   */
  setGuestEmail(email: string): void {
    this.set('guest.email', email);
  }

  /**
   * Get guest user email
   */
  getGuestEmail(): string | undefined {
    return this.get<string>('guest.email');
  }

  /**
   * Set guest user ID
   */
  setGuestUserId(id: string): void {
    this.set('guest.user_id', id);
  }

  /**
   * Get guest user ID
   */
  getGuestUserId(): string | undefined {
    return this.get<string>('guest.user_id');
  }

  /**
   * Set guest user full name
   */
  setGuestFullName(fullName: string): void {
    this.set('guest.full_name', fullName);
  }

  /**
   * Get guest user full name
   */
  getGuestFullName(): string | undefined {
    return this.get<string>('guest.full_name');
  }

  /**
   * Clear guest user data
   */
  clearGuest(): void {
    this.delete('guest.email');
    this.delete('guest.user_id');
    this.delete('guest.full_name');
  }

  /**
   * Check if guest mode is active
   */
  isGuestMode(): boolean {
    return !!this.getGuestEmail() && !!this.getGuestUserId();
  }
}