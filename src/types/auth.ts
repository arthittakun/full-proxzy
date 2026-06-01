export interface AuthTokens {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  account_id?: string | null;
}

export interface AuthFile {
  auth_mode?: "chatgpt" | string;
  OPENAI_API_KEY?: string | null;
  tokens?: AuthTokens;
  last_refresh?: string;
}

export interface AuthAccount {
  index: number;
  filePath: string;
  data: AuthFile;
  email: string;
  plan: string;
  isActive: boolean;
  rateLimits: unknown | null;
  limitedAt: number | null;
}
