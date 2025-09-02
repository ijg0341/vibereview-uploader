export interface ClaudeSession {
  sessionId: string;
  startTime: string;
  endTime?: string;
  workingDirectory: string;
  interactions: ClaudeInteraction[];
}

export interface ClaudeInteraction {
  id: string;
  timestamp: string;
  type: 'user' | 'assistant';
  content: string;
  metadata?: {
    tokens?: number;
    model?: string;
    toolCalls?: string[];
  };
}

export interface ClaudeSessionMetadata {
  filename: string;
  sessionDate: string;
  workingDirectory: string;
  interactionCount: number;
  estimatedTokens: number;
  toolsUsed: string[];
}