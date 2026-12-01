import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const protectedRoutes = ['/dashboard'];
const authRoutes = ['/login'];

export function middleware(request: NextRequest) {
 // ⚠️ AUTH DISABLED FOR DEMO - Restore before production
 // Original auth logic commented out below
 /*
 const { pathname } = request.nextUrl;
 const token = request.cookies.get('token')?.value;
 const isProtectedRoute = protectedRoutes.some((route) => pathname.startsWith(route));
 const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));
 if (isProtectedRoute && !token) {
 const loginUrl = new URL('/login', request.url);
 loginUrl.searchParams.set('redirect', pathname);
 return NextResponse.redirect(loginUrl);
 }
 if (isAuthRoute && token) {
 return NextResponse.redirect(new URL('/dashboard', request.url));
 }
 */

 return NextResponse.next();
}

export const config = {
 matcher: ['/dashboard/:path*', '/login'],
};