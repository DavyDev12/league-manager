import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-navy-950 px-4">
      <div className="text-center max-w-2xl">
        <h1 className="text-5xl font-bold text-white mb-4">
          League <span className="text-gold-400">Manager</span>
        </h1>
        <p className="text-xl text-gray-400 mb-8">
          Sistema completo de gestão esportiva para ligas, equipes, atletas e competições.
        </p>
        <Link href="/login" className="btn-primary text-lg px-8 py-3 inline-block">
          Acessar Sistema
        </Link>
      </div>
    </main>
  );
}