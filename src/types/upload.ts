export interface UploadResponse {
  success: boolean;
  fileId?: string;
  message: string;
  sessionStats?: {
    promptCount: number;
    totalTokens: number;
    duration?: string;
  };
}

export interface UploadStatus {
  id: string;
  filename: string;
  status: 'uploaded' | 'processing' | 'processed' | 'failed';
  uploadedAt: string;
  processedAt?: string;
  errorMessage?: string;
}

export interface UploadHistoryItem {
  id: string;
  filename: string;
  uploadedAt: string;
  status: string;
  fileSize: number;
}