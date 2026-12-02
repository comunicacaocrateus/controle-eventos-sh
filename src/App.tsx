import { useState } from 'react';
import { CalendarCheck, QrCode, Ticket } from 'lucide-react';
import { GeradorIngressos } from './components/GeradorIngressos';
import { LeitorPortaria } from './components/LeitorPortaria';
import { EventosPresenca } from './components/EventosPresenca';

export function App() {
  const [abaAtiva, setAbaAtiva] = useState<'gerador' | 'leitor' | 'eventos'>('gerador');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <h1 className="font-semibold text-base tracking-tight truncate">
            Controle de Ingressos
          </h1>

          <nav className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setAbaAtiva('gerador')}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                abaAtiva === 'gerador'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Ticket className="w-4 h-4" />
              <span>Gerar e Imprimir</span>
            </button>

            <button
              type="button"
              onClick={() => setAbaAtiva('leitor')}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                abaAtiva === 'leitor'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>Leitor Portaria</span>
            </button>

            <button
              type="button"
              onClick={() => setAbaAtiva('eventos')}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                abaAtiva === 'eventos'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Eventos</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="py-8 px-4">
        {abaAtiva === 'gerador' && <GeradorIngressos />}
        {abaAtiva === 'leitor' && <LeitorPortaria />}
        {abaAtiva === 'eventos' && <EventosPresenca />}
      </main>
    </div>
  );
}

export default App;