export interface AuthContext {
  userId: string;
  businessId: string;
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
