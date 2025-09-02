export interface Config {
  auth: {
    token?: string;
    user?: {
      id: string;
      email: string;
      name?: string;
    };
  };
  server: {
    url: string;
  };
  claude: {
    path: string;
  };
  upload: {
    autoUpload: boolean;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
}