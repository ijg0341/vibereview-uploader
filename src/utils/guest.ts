import axios from 'axios';

export interface GuestUser {
  guest_user_id: string;
  email: string;
  full_name: string;
  is_new?: boolean;
  upload_count?: number;
  total_file_size?: number;
  last_upload_at?: string;
}

export interface GuestRegisterResponse {
  success: boolean;
  data: GuestUser;
}

export interface GuestInfoResponse {
  success: boolean;
  data?: GuestUser;
  error?: string;
}

/**
 * 게스트 사용자 등록 또는 조회
 * @param serverUrl - API 서버 URL
 * @param email - 게스트 이메일
 * @param fullName - 게스트 이름
 * @returns 게스트 사용자 정보
 */
export async function registerOrGetGuest(
  serverUrl: string,
  email: string,
  fullName: string
): Promise<GuestUser> {
  try {
    const response = await axios.post<GuestRegisterResponse>(
      `${serverUrl}/api/guest/register-or-get`,
      {
        email,
        full_name: fullName
      },
      {
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );

    if (!response.data.success) {
      throw new Error('Failed to register or get guest user');
    }

    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const message = error.response?.data?.error || error.message;
      throw new Error(`Guest registration failed: ${message}`);
    }
    throw error;
  }
}

/**
 * 이메일로 게스트 사용자 정보 조회
 * @param serverUrl - API 서버 URL
 * @param email - 게스트 이메일
 * @returns 게스트 사용자 정보 (없으면 null)
 */
export async function getGuestByEmail(
  serverUrl: string,
  email: string
): Promise<GuestUser | null> {
  try {
    const response = await axios.get<GuestInfoResponse>(
      `${serverUrl}/api/guest/info/${encodeURIComponent(email)}`
    );

    if (!response.data.success || !response.data.data) {
      return null;
    }

    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      // 404는 정상적인 경우 (게스트 없음)
      if (error.response?.status === 404) {
        return null;
      }
      const message = error.response?.data?.error || error.message;
      throw new Error(`Failed to get guest info: ${message}`);
    }
    throw error;
  }
}
