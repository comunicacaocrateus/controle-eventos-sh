import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, RefreshCw, Users } from 'lucide-react';
import { supabase } from '../utils/supabase';

interface Evento {
  id: string;
  nome: string;
  data_evento: string | null;
  quantidade_total: number;
  criado_em: string;
}

interface Ingresso {
  id: string;
  evento_id: string;
  numero_sequencial: number;
  status: 'disponivel' | 'utilizado';
  validado_em: string | null;
}

export function EventosPresenca() {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [eventoSelecionado, setEventoSelecionado] = useState<string | null>(null);
  const [ingressos, setIngressos] = useState<Ingresso[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'utilizado' | 'disponivel'>('todos');

  const carregarEventos = async () => {
    setCarregando(true);
    const { data, error } = await supabase
      .from('eventos')
      .select('*')
      .order('criado_em', { ascending: false });

    if (!error && data) {
      setEventos(data);
      if (data.length > 0 && !eventoSelecionado) {
        setEventoSelecionado(data[0].id);
      }
    }
    setCarregando(false);
  };

  const carregarIngressos = async (eventoId: string) => {
    const { data, error } = await supabase
      .from('ingressos')
      .select('*')
      .eq('evento_id', eventoId)
      .order('numero_sequencial', { ascending: true });

    if (!error && data) {
      setIngressos(data as Ingresso[]);
    }
  };

  useEffect(() => {
    carregarEventos();
  }, []);

  useEffect(() => {
    if (eventoSelecionado) {
      carregarIngressos(eventoSelecionado);
    }
  }, [eventoSelecionado]);

  const eventoAtual = eventos.find((e) => e.id === eventoSelecionado) || null;
  const totalPresentes = ingressos.filter((i) => i.status === 'utilizado').length;
  const totalIngressos = ingressos.length;
  const percentualPresenca =
    totalIngressos > 0 ? Math.round((totalPresentes / totalIngressos) * 100) : 0;

  const ingressosFiltrados = ingressos.filter((item) => {
    if (filtroStatus === 'todos') return true;
    return item.status === filtroStatus;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Cabeçalho e seletor de eventos */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Eventos e Lista de Presença</h2>
            <p className="text-xs text-slate-500">
              Acompanhe quantos ingressos já entraram e o status de cada numeração.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              carregarEventos();
              if (eventoSelecionado) carregarIngressos(eventoSelecionado);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </button>
        </div>

        {carregando ? (
          <p className="text-sm text-slate-500 py-4">Carregando eventos...</p>
        ) : eventos.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            Nenhum evento cadastrado ainda. Vá em <strong>Gerar e Imprimir</strong> para criar o primeiro lote.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {eventos.map((ev) => {
              const ativo = ev.id === eventoSelecionado;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setEventoSelecionado(ev.id)}
                  className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                    ativo
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm truncate">{ev.nome}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        ativo ? 'bg-white/15 text-white' : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {ev.quantidade_total} ing.
                    </span>
                  </div>
                  <div
                    className={`mt-2 flex items-center gap-1.5 text-[11px] ${
                      ativo ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    <Calendar className="w-3 h-3" />
                    <span>
                      Criado em {new Date(ev.criado_em).toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Painel de métricas e lista de presença do evento selecionado */}
      {eventoAtual && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Entraram no Evento</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">
                {totalPresentes}{' '}
                <span className="text-sm font-normal text-slate-400">/ {totalIngressos}</span>
              </p>
              <div className="mt-2.5 w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${percentualPresenca}%` }}
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Ainda Disponíveis</span>
                <Users className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-2xl font-bold text-slate-900">
                {Math.max(0, totalIngressos - totalPresentes)}
              </p>
              <p className="text-xs text-slate-400 mt-2.5">Aguardando leitura na portaria</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Taxa de Presença</span>
                <Clock className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{percentualPresenca}%</p>
              <p className="text-xs text-slate-400 mt-2.5">Evento: {eventoAtual.nome}</p>
            </div>
          </div>

          {/* Lista de ingressos */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800">
                Ingressos ({ingressosFiltrados.length})
              </span>

              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'utilizado', label: 'Entraram' },
                    { id: 'disponivel', label: 'Pendentes' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFiltroStatus(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                      filtroStatus === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {ingressosFiltrados.map((item) => {
                const entrou = item.status === 'utilizado';
                return (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-slate-900">
                        #{String(item.numero_sequencial).padStart(3, '0')}
                      </span>
                      <span className="text-xs font-mono text-slate-400 hidden sm:inline">
                        {item.id.slice(0, 8)}...
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      {entrou && item.validado_em && (
                        <span className="text-xs text-slate-500">
                          {new Date(item.validado_em).toLocaleTimeString('pt-BR')}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          entrou
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {entrou ? 'Utilizado' : 'Disponível'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}