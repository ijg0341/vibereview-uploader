import { createClient, SupabaseClient, AuthError } from '@supabase/supabase-js';
import { ConfigManager } from './config-manager.js';
import { Logger } from './logger.js';
import { AuthUser, AuthSession } from '../types/config.js';
import http from 'http';
import url from 'url';
import chalk from 'chalk';

export class AuthManager {
  private supabase: SupabaseClient;
  private config: ConfigManager;
  private logger: Logger;
  private callbackPort: number = 3333;

  constructor(
    supabaseUrl?: string,
    supabaseAnonKey?: string,
    config?: ConfigManager,
    logger?: Logger
  ) {
    // Default to environment variables or throw error
    const SUPABASE_URL = supabaseUrl || process.env.SUPABASE_URL;
    const SUPABASE_ANON_KEY = supabaseAnonKey || process.env.SUPABASE_ANON_KEY;

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      throw new Error('Supabase URL and Anon Key are required. Set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.');
    }

    this.supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    this.config = config || new ConfigManager();
    this.logger = logger || new Logger();
  }

  /**
   * Start browser-based OAuth login flow
   */
  async login(provider: 'google' | 'github' = 'google'): Promise<AuthUser> {
    try {
      this.logger.info('Starting authentication flow', { provider });

      const redirectTo = `http://localhost:${this.callbackPort}/auth/callback`;

      // Start local callback server
      const authResult = await this.startCallbackServer();

      // Open browser for OAuth
      const { data, error } = await this.supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: false
        }
      });

      if (error) {
        throw new Error(`Authentication failed: ${error.message}`);
      }

      console.log(chalk.blue('🌐 Opening browser for authentication...'));
      console.log(chalk.yellow('Please complete the login in your browser'));

      // Wait for callback
      const session = await authResult;
      
      // Store auth session
      const authSession: AuthSession = {
        access_token: session.access_token,
        refresh_token: session.refresh_token || '',
        expires_in: session.expires_in || 3600,
        user: {
          id: session.user.id,
          email: session.user.email || '',
          name: session.user.user_metadata?.full_name
        }
      };

      this.config.setAuthSession(authSession);
      this.logger.success(`Authenticated as ${authSession.user.email}`);

      return authSession.user;
    } catch (error) {
      this.logger.error('Authentication failed', { error: error instanceof Error ? error.message : error });
      throw error;
    }
  }

  /**
   * Start local HTTP server to handle OAuth callback
   */
  private startCallbackServer(): Promise<any> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const parsedUrl = url.parse(req.url || '', true);
        
        if (parsedUrl.pathname === '/auth/callback') {
          const { access_token, refresh_token, expires_in, error } = parsedUrl.query;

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

          if (access_token) {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                  <h1 style="color: #27ae60;">✅ Authentication Successful!</h1>
                  <p>You can close this window and return to the terminal.</p>
                  <script>setTimeout(() => window.close(), 3000);</script>
                </body>
              </html>
            `);

            server.close();
            
            // Get user info from token
            this.getUserFromToken(access_token as string)
              .then(user => {
                resolve({
                  access_token,
                  refresh_token: refresh_token || '',
                  expires_in: parseInt(expires_in as string) || 3600,
                  user
                });
              })
              .catch(reject);
          } else {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                  <h1 style="color: #e74c3c;">❌ Invalid Callback</h1>
                  <p>Missing access token in callback.</p>
                  <p>You can close this window and try again.</p>
                </body>
              </html>
            `);
            
            server.close();
            reject(new Error('No access token received'));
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
   * Get user information from access token
   */
  private async getUserFromToken(accessToken: string): Promise<any> {
    try {
      const { data, error } = await this.supabase.auth.getUser(accessToken);
      
      if (error) {
        throw error;
      }
      
      return data.user;
    } catch (error) {
      throw new Error(`Failed to get user info: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * Logout and clear stored credentials
   */
  async logout(): Promise<void> {
    try {
      this.logger.info('Logging out');

      // Sign out from Supabase
      const { error } = await this.supabase.auth.signOut();
      
      if (error && error.message !== 'The user session was not found') {
        this.logger.warn('Supabase logout warning', { error: error.message });
      }

      // Clear local config
      this.config.clearAuth();
      this.logger.success('Logged out successfully');
    } catch (error) {
      this.logger.error('Logout failed', { error: error instanceof Error ? error.message : error });
      throw error;
    }
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return this.config.isAuthenticated();
  }

  /**
   * Get current user
   */
  getCurrentUser(): AuthUser | undefined {
    return this.config.getUser();
  }

  /**
   * Get authentication token
   */
  getToken(): string | undefined {
    return this.config.getAuthToken();
  }

  /**
   * Refresh authentication token if needed
   */
  async refreshToken(): Promise<string | null> {
    try {
      const refreshToken = this.config.get<string>('auth.refresh_token');
      
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const { data, error } = await this.supabase.auth.refreshSession({
        refresh_token: refreshToken
      });

      if (error) {
        throw error;
      }

      if (data.session) {
        const authSession: AuthSession = {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token || refreshToken,
          expires_in: data.session.expires_in || 3600,
          user: {
            id: data.session.user.id,
            email: data.session.user.email || '',
            name: data.session.user.user_metadata?.full_name
          }
        };

        this.config.setAuthSession(authSession);
        this.logger.info('Token refreshed successfully');
        
        return data.session.access_token;
      }

      return null;
    } catch (error) {
      this.logger.error('Token refresh failed', { error: error instanceof Error ? error.message : error });
      return null;
    }
  }

  /**
   * Get authentication headers for API requests
   */
  getAuthHeaders(): Record<string, string> {
    const token = this.getToken();
    
    if (!token) {
      throw new Error('Not authenticated. Please login first.');
    }

    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    };
  }

  /**
   * Get authentication status for display
   */
  getAuthStatus(): Record<string, any> {
    const user = this.getCurrentUser();
    const isAuth = this.isAuthenticated();
    
    return {
      'Status': isAuth ? 'Authenticated' : 'Not authenticated',
      'User': user?.email || 'None',
      'Name': user?.name || 'N/A',
      'Token': isAuth ? 'Valid' : 'Invalid/Expired'
    };
  }
}