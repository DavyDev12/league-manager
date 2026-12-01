import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'League Manager - Gestão Esportiva',
  description: 'Sistema completo de gestão de ligas esportivas',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}