import axios from 'axios';
import chalk from 'chalk';
import { ConfigManager } from './config-manager.js';
import { Logger } from './logger.js';
import { AuthUser } from '../types/config.js';

export class AuthManager {
  private config: ConfigManager;
  private logger: Logger;

  constructor(
    config?: ConfigManager,
    logger?: Logger
  ) {
    this.config = config || new ConfigManager();
    this.logger = logger || new Logger();
  }

  /**
   * Login with API key
   */
  async loginWithApiKey(apiKey: string): Promise<AuthUser> {
    try {
      const serverUrl = this.config.getServerUrl();
      if (!serverUrl) {
        throw new Error('서버 URL이 설정되지 않았습니다. vibe-uploader init을 먼저 실행하세요');
      }

      this.logger.info('API 키로 인증 중', { serverUrl });

      // Validate API key with server
      const response = await axios.post(`${serverUrl}/api/api-keys/verify`, {
        api_key: apiKey
      }, {
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (response.status !== 200 || !response.data.success) {
        const errorMessage = response.data?.error || response.data?.message || `API 키 인증 실패 (HTTP ${response.status})`;
        throw new Error(errorMessage);
      }

      const userData = response.data.data;
      if (!userData || !userData.valid) {
        throw new Error('API 키가 유효하지 않습니다');
      }

      // Create user object from API response
      const user: AuthUser = {
        id: userData.user_id,
        email: userData.name || `user-${userData.user_id.slice(0, 8)}`, // Use name or fallback
        name: userData.name
      };
      
      // Store API key auth
      this.config.setApiKey(apiKey);
      this.config.setUser(user);
      this.config.set('auth.method', 'apikey');
      
      this.logger.success(`인증 성공: ${user.email}`);
      return user;

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          throw new Error('서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요');
        } else if (error.code === 'ENOTFOUND') {
          throw new Error('서버 주소를 찾을 수 없습니다. URL을 확인하세요');
        } else if (error.response?.status === 401) {
          throw new Error('잘못된 API 키입니다. 키를 다시 확인해주세요');
        } else if (error.response?.status === 403) {
          throw new Error('API 키가 비활성화되었거나 권한이 없습니다');
        }
      }
      
      this.logger.error('API key authentication failed', { 
        error: error instanceof Error ? error.message : error 
      });
      throw error;
    }
  }

  /**
   * Logout and clear stored credentials
   */
  async logout(): Promise<void> {
    try {
      this.logger.info('로그아웃 중');

      // Clear local config (no server call needed for API keys)
      this.config.clearAuth();
      this.logger.success('로그아웃 성공');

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
    const apiKey = this.config.getApiKey();
    return !!apiKey;
  }

  /**
   * Get current user
   */
  getCurrentUser(): AuthUser | undefined {
    return this.config.getUser();
  }

  /**
   * Get API key
   */
  getApiKey(): string | undefined {
    return this.config.getApiKey();
  }

  /**
   * Get authentication headers for API requests
   */
  getAuthHeaders(): Record<string, string> {
    const apiKey = this.getApiKey();
    
    if (!apiKey) {
      throw new Error('인증되지 않았습니다. vibe-uploader login을 먼저 실행하세요');
    }

    return {
      'Authorization': `ApiKey ${apiKey}`,
      'Content-Type': 'application/json'
    };
  }

  /**
   * Get authentication status for display
   */
  getAuthStatus(): Record<string, any> {
    const user = this.getCurrentUser();
    const isAuth = this.isAuthenticated();
    const apiKey = this.getApiKey();
    
    return {
      'Status': isAuth ? '인증됨' : '인증되지 않음',
      'Method': isAuth ? 'API Key' : 'None',
      'User': user?.email || '없음',
      'Name': user?.name || 'N/A',
      'API Key': apiKey ? `${apiKey.slice(0, 8)}...` : '없음'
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
          message: '서버 URL이 설정되지 않음'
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
          message: `서버 응답 오류: ${healthResponse.status}`
        };
      }

      // Test authentication if we have API key
      if (this.isAuthenticated()) {
        try {
          const headers = this.getAuthHeaders();
          const authResponse = await axios.get(`${serverUrl}/api/auth/session`, {
            headers,
            timeout: 5000,
            validateStatus: () => true
          });

          if (authResponse.status === 200) {
            return {
              connected: true,
              authenticated: true,
              message: '연결됨 및 인증됨'
            };
          } else {
            return {
              connected: true,
              authenticated: false,
              message: '연결됨 but 인증 실패'
            };
          }

        } catch (authError) {
          return {
            connected: true,
            authenticated: false,
            message: '연결됨 but 인증 오류'
          };
        }
      }

      return {
        connected: true,
        authenticated: false,
        message: '연결됨 but 인증되지 않음'
      };

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          return { connected: false, authenticated: false, message: '연결 거부됨' };
        } else if (error.code === 'ENOTFOUND') {
          return { connected: false, authenticated: false, message: '호스트를 찾을 수 없음' };
        } else if (error.code === 'ECONNABORTED') {
          return { connected: false, authenticated: false, message: '연결 타임아웃' };
        }
      }

      return { 
        connected: false, 
        authenticated: false, 
        message: error instanceof Error ? error.message : '연결 실패'
      };
    }
  }
}