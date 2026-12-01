import jwt from 'jsonwebtoken';
import type { JwtPayload } from './types';

const JWT_SECRET = process.env.JWT_SECRET || '';

export function verifyToken(token: string): JwtPayload | null {
  try {
    if (!JWT_SECRET) return null;
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}