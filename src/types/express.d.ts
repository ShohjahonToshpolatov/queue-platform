export interface AuthContext {
  userId: string;
  businessId: string | null;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      businessId?: string;
    }
  }
}
