import axios from 'axios';
import open from 'open';
import { ConfigManager } from './config-manager.js';
import { Logger } from './logger.js';
import { AuthUser, AuthSession, ApiKeyAuth } from '../types/config.js';
import http from 'http';
import url from 'url';
import chalk from 'chalk';

export class AuthManager {
  private config: ConfigManager;
  private logger: Logger;
  private callbackPort: number = 3333;

  constructor(
    config?: ConfigManager,
    logger?: Logger
  ) {
    this.config = config || new ConfigManager();
    this.logger = logger || new Logger();
  }

  /**
   * Login with OAuth (browser-based)
   */
  async loginWithOAuth(provider: 'google' | 'github' = 'google'): Promise<AuthUser> {
    try {
      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('Server URL not configured. Please run: vibe-uploader init');
      }

      this.logger.info('Starting OAuth authentication', { provider, serverUrl });

      // Start local callback server
      const authResult = await this.startCallbackServer();

      // Get OAuth URL from vibereview-api
      const oauthUrl = await this.getOAuthUrl(serverUrl, provider);
      
      console.log(chalk.blue('🌐 Opening browser for authentication...'));
      console.log(chalk.yellow('Please complete the login in your browser'));
      
      // Open browser
      await open(oauthUrl);

      // Wait for callback
      const session = await authResult;
      
      // Store auth session
      this.config.setAuthSession(session);
      this.config.set('auth.method', 'oauth');
      
      this.logger.success(`Authenticated as ${session.user.email}`);
      return session.user;

    } catch (error) {
      this.logger.error('OAuth authentication failed', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Login with API key
   */
  async loginWithApiKey(apiKey: string): Promise<AuthUser> {
    try {
      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('Server URL not configured. Please run: vibe-uploader init');
      }

      this.logger.info('Authenticating with API key');

      // Validate API key with server
      const response = await axios.post(`${serverUrl}/api/auth/verify`, {
        apiKey
      }, {
        timeout: 10000
      });

      if (!response.data.success) {
        throw new Error('Invalid API key');
      }

      const user: AuthUser = response.data.user;
      
      // Store API key auth
      this.config.setApiKey(apiKey);
      this.config.setUser(user);
      this.config.set('auth.method', 'apikey');
      
      this.logger.success(`Authenticated as ${user.email}`);
      return user;

    } catch (error) {
      this.logger.error('API key authentication failed', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Get OAuth URL from vibereview-api
   */
  private async getOAuthUrl(serverUrl: string, provider: string): Promise<string> {
    try {
      const redirectTo = `http://localhost:${this.callbackPort}/auth/callback`;
      
      const response = await axios.post(`${serverUrl}/api/auth/oauth/url`, {
        provider,
        redirectTo
      });

      return response.data.url;

    } catch (error) {
      throw new Error(`Failed to get OAuth URL: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Start local HTTP server to handle OAuth callback
   */
  private startCallbackServer(): Promise<AuthSession> {
    return new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        const parsedUrl = url.parse(req.url || '', true);
        
        if (parsedUrl.pathname === '/auth/callback') {
          const { code, state, error } = parsedUrl.query;

          if (error) {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                  <h1 style="color: #e74c3c;">❌ Authentication Failed</h1>
                  <p>Error: ${error}</p>
                  <p>You can close this window and try again.</p>
                </body>
              </html>
            `);
            
            server.close();
            reject(new Error(`Authentication failed: ${error}`));
            return;
          }

          if (code) {
            try {
              // Exchange code for session with vibereview-api
              const session = await this.exchangeCodeForSession(code as string, state as string);
              
              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end(`
                <html>
                  <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #27ae60;">✅ Authentication Successful!</h1>
                    <p>Welcome ${session.user.email}!</p>
                    <p>You can close this window and return to the terminal.</p>
                    <script>setTimeout(() => window.close(), 3000);</script>
                  </body>
                </html>
              `);

              server.close();
              resolve(session);

            } catch (error) {
              res.writeHead(500, { 'Content-Type': 'text/html' });
              res.end(`
                <html>
                  <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                    <h1 style="color: #e74c3c;">❌ Authentication Failed</h1>
                    <p>Failed to complete authentication</p>
                    <p>You can close this window and try again.</p>
                  </body>
                </html>
              `);
              
              server.close();
              reject(error);
            }
          } else {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                  <h1 style="color: #e74c3c;">❌ Invalid Callback</h1>
                  <p>Missing authorization code in callback.</p>
                  <p>You can close this window and try again.</p>
                </body>
              </html>
            `);
            
            server.close();
            reject(new Error('No authorization code received'));
          }
        } else {
          res.writeHead(404);
          res.end('Not found');
        }
      });

      server.listen(this.callbackPort, () => {
        console.log(chalk.blue(`🔗 Callback server listening on port ${this.callbackPort}`));
      });

      server.on('error', (error) => {
        reject(new Error(`Failed to start callback server: ${error.message}`));
      });

      // Timeout after 5 minutes
      setTimeout(() => {
        server.close();
        reject(new Error('Authentication timeout (5 minutes)'));
      }, 5 * 60 * 1000);
    });
  }

  /**
   * Exchange OAuth code for session via vibereview-api
   */
  private async exchangeCodeForSession(code: string, state: string): Promise<AuthSession> {
    try {
      const serverUrl = this.config.getServerUrl();
      
      const response = await axios.post(`${serverUrl}/api/auth/oauth/callback`, {
        code,
        state,
        redirectTo: `http://localhost:${this.callbackPort}/auth/callback`
      });

      const { access_token, refresh_token, expires_in, user } = response.data;

      return {
        access_token,
        refresh_token,
        expires_in,
        user
      };

    } catch (error) {
      throw new Error(`Failed to exchange code for session: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Logout and clear stored credentials
   */
  async logout(): Promise<void> {
    try {
      this.logger.info('Logging out');

      const authMethod = this.config.get<string>('auth.method');
      const serverUrl = this.config.getServerUrl();

      // Call logout endpoint if using OAuth
      if (authMethod === 'oauth' && serverUrl) {
        try {
          const headers = this.getAuthHeaders();
          await axios.post(`${serverUrl}/api/auth/logout`, {}, {
            headers,
            timeout: 5000
          });
        } catch (error) {
          // Non-fatal error - continue with local logout
          this.logger.warn('Server logout failed, continuing with local logout', { error });
        }
      }

      // Clear local config
      this.config.clearAuth();
      this.logger.success('Logged out successfully');

    } catch (error) {
      this.logger.error('Logout failed', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    const authMethod = this.config.get<string>('auth.method');
    
    if (authMethod === 'apikey') {
      return !!this.config.get<string>('auth.apiKey');
    } else if (authMethod === 'oauth') {
      return this.config.isAuthenticated();
    }
    
    return false;
  }

  /**
   * Get current user
   */
  getCurrentUser(): AuthUser | undefined {
    return this.config.getUser();
  }

  /**
   * Get authentication token (works for both OAuth and API key)
   */
  getToken(): string | undefined {
    const authMethod = this.config.get<string>('auth.method');
    
    if (authMethod === 'apikey') {
      return this.config.get<string>('auth.apiKey');
    } else if (authMethod === 'oauth') {
      return this.config.getAuthToken();
    }
    
    return undefined;
  }

  /**
   * Refresh OAuth token if needed
   */
  async refreshToken(): Promise<string | null> {
    try {
      const authMethod = this.config.get<string>('auth.method');
      
      if (authMethod !== 'oauth') {
        return null; // API keys don't need refreshing
      }

      const refreshToken = this.config.get<string>('auth.refresh_token');
      
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const serverUrl = this.config.getServerUrl();
      const response = await axios.post(`${serverUrl}/api/auth/refresh`, {
        refresh_token: refreshToken
      });

      const { access_token, refresh_token: newRefreshToken, expires_in, user } = response.data;

      const authSession: AuthSession = {
        access_token,
        refresh_token: newRefreshToken || refreshToken,
        expires_in: expires_in || 3600,
        user
      };

      this.config.setAuthSession(authSession);
      this.logger.info('Token refreshed successfully');
      
      return access_token;

    } catch (error) {
      this.logger.error('Token refresh failed', { 
        error: error instanceof Error ? error.message : error 
      });
      return null;
    }
  }

  /**
   * Get authentication headers for API requests
   */
  getAuthHeaders(): Record<string, string> {
    const authMethod = this.config.get<string>('auth.method');
    const token = this.getToken();
    
    if (!token) {
      throw new Error('Not authenticated. Please login first.');
    }

    if (authMethod === 'apikey') {
      return {
        'X-API-Key': token,
        'Content-Type': 'application/json'
      };
    } else {
      return {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      };
    }
  }

  /**
   * Get authentication status for display
   */
  getAuthStatus(): Record<string, any> {
    const user = this.getCurrentUser();
    const isAuth = this.isAuthenticated();
    const authMethod = this.config.get<string>('auth.method');
    
    return {
      'Status': isAuth ? 'Authenticated' : 'Not authenticated',
      'Method': authMethod || 'None',
      'User': user?.email || 'None',
      'Name': user?.name || 'N/A',
      'Token': isAuth ? 'Valid' : 'Invalid/Expired'
    };
  }

  /**
   * Test server connectivity and auth
   */
  async testConnection(): Promise<{ connected: boolean; authenticated: boolean; message: string }> {
    try {
      const serverUrl = this.config.getServerUrl();
      
      if (!serverUrl) {
        return {
          connected: false,
          authenticated: false,
          message: 'Server URL not configured'
        };
      }

      // Test basic connectivity
      const healthResponse = await axios.get(`${serverUrl}/health`, {
        timeout: 5000,
        validateStatus: () => true
      });

      if (healthResponse.status !== 200) {
        return {
          connected: false,
          authenticated: false,
          message: `Server returned ${healthResponse.status}`
        };
      }

      // Test authentication if we have credentials
      if (this.isAuthenticated()) {
        try {
          const headers = this.getAuthHeaders();
          const authResponse = await axios.get(`${serverUrl}/api/auth/me`, {
            headers,
            timeout: 5000
          });

          if (authResponse.status === 200) {
            return {
              connected: true,
              authenticated: true,
              message: 'Connected and authenticated'
            };
          } else {
            return {
              connected: true,
              authenticated: false,
              message: 'Connected but authentication failed'
            };
          }

        } catch (authError) {
          return {
            connected: true,
            authenticated: false,
            message: 'Connected but authentication invalid'
          };
        }
      }

      return {
        connected: true,
        authenticated: false,
        message: 'Connected but not authenticated'
      };

    } catch (error) {
      return {
        connected: false,
        authenticated: false,
        message: error instanceof Error ? error.message : 'Connection failed'
      };
    }
  }
}