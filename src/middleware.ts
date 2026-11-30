import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const protectedRoutes = ['/dashboard'];
const authRoutes = ['/login'];

export function middleware(request: NextRequest) {
 const { pathname } = request.nextUrl;
 const token = request.cookies.get('token')?.value;

 // Check if route is protected
 const isProtectedRoute = protectedRoutes.some((route) => pathname.startsWith(route));
 const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

 // Redirect to login if accessing protected route without token
 if (isProtectedRoute && !token) {
 const loginUrl = new URL('/login', request.url);
 loginUrl.searchParams.set('redirect', pathname);
 return NextResponse.redirect(loginUrl);
 }

 // Redirect to dashboard if already logged in and accessing auth routes
 if (isAuthRoute && token) {
 return NextResponse.redirect(new URL('/dashboard', request.url));
 }

 return NextResponse.next();
}

export const config = {
 matcher: ['/dashboard/:path*', '/login'],
};