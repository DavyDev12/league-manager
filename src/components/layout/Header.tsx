'use client';

import { useState, useEffect } from 'react';
import type { User } from '@/lib/types';

function getGreeting(): string {
 const hour = new Date().getHours();
 if (hour < 12) return 'Bom dia';
 if (hour < 18) return 'Boa tarde';
 return 'Boa noite';
}

export function Header({ user }: { user: User }) {
 const [greeting, setGreeting] = useState(getGreeting());
 const [unreadCount, setUnreadCount] = useState(0);

 useEffect(() => {
 setGreeting(getGreeting());
 // TODO: fetch unread notifications count
 }, []);

 return (
 <header className="h-16 bg-navy-900 border-b border-navy-800 flex items-center justify-between px-6">
 <div>
 <h1 className="text-lg font-semibold text-white">
 {greeting}, {user.name.split(' ')[0]}
 </h1>
 </div>

 <div className="flex items-center gap-4">
 <button className="relative p-2 text-gray-400 hover:text-white transition-colors">
 <span className="text-xl">🔔</span>
 {unreadCount > 0 && (
 <span className="absolute top-0 right-0 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
 {unreadCount > 9 ? '9+' : unreadCount}
 </span>
 )}
 </button>
 </div>
 </header>
 );
}