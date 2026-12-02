import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { supabase } from '../utils/supabase';
import {
  enfileirarOperacao,
  type EventoLocal,
  gerarUuidLocal,
  type IngressoLocal,
  obterEventosCache,
  obterFilaPendente,
  obterIngressosCache,
  salvarEventosCache,
  salvarIngressosCache,
  sincronizarComBanco,
} from '../utils/offlineSync';

const DESIGN_WIDTH_PX = 816;
const DESIGN_HEIGHT_PX = 264;
const DEFAULT_QR_X_PX = 410.21;
const DEFAULT_QR_Y_PX = 78.38;
const DEFAULT_QR_SIZE_PX = 105.6;

export function EventosPresenca() {
  const [eventos, setEventos] = useState<EventoLocal[]>([]);
  const [eventoSelecionado, setEventoSelecionado] = useState<string | null>(null);
  const [ingressos, setIngressos] = useState<IngressoLocal[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'utilizado' | 'disponivel'>('todos');

  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendenciasCount, setPendenciasCount] = useState<number>(
    obterFilaPendente().length
  );
  const [sincronizando, setSincronizando] = useState(false);

  // Modal / painel de criação ou edição de evento
  const [modoForm, setModoForm] = useState<'criar' | 'editar' | null>(null);
  const [eventoEditandoId, setEventoEditandoId] = useState<string | null>(null);
  const [nomeForm, setNomeForm] = useState('');
  const [dataForm, setDataForm] = useState('');
  const [qtdForm, setQtdForm] = useState<number>(100);
  const [salvandoEvento, setSalvandoEvento] = useState(false);

  // Lote extra
  const [qtdExtra, setQtdExtra] = useState<number>(50);
  const [gerandoExtra, setGerandoExtra] = useState(false);

  const atualizarContadorPendencias = () => {
    setPendenciasCount(obterFilaPendente().length);
  };

  const executarSync = async () => {
    if (!navigator.onLine) return;
    setSincronizando(true);
    await sincronizarComBanco();
    atualizarContadorPendencias();
    setSincronizando(false);
  };

  const carregarEventos = async () => {
    setCarregando(true);
    const cacheEventos = obterEventosCache();

    if (!navigator.onLine) {
      setEventos(cacheEventos);
      setEventoSelecionado((prev) => prev ?? cacheEventos[0]?.id ?? null);
      setCarregando(false);
      return;
    }

    await executarSync();

    const { data, error } = await supabase
      .from('eventos')
      .select('*')
      .order('criado_em', { ascending: false });

    if (!error && data) {
      const listaBanco = data as EventoLocal[];
      const fila = obterFilaPendente();
      const idsPendentes = new Set(
        fila
          .filter((op) => op.tipo === 'CRIAR_EVENTO_LOTE')
          .map((op) => op.evento.id)
      );
      const extrasLocais = cacheEventos.filter(
        (ev) => idsPendentes.has(ev.id) && !listaBanco.some((b) => b.id === ev.id)
      );

      const combinada = [...extrasLocais, ...listaBanco];
      setEventos(combinada);
      salvarEventosCache(combinada);
      setEventoSelecionado((prev) => prev ?? combinada[0]?.id ?? null);
    } else {
      setEventos(cacheEventos);
      setEventoSelecionado((prev) => prev ?? cacheEventos[0]?.id ?? null);
    }

    setCarregando(false);
  };

  const carregarIngressos = async (eventoId: string) => {
    const cacheTodos = obterIngressosCache();
    const cacheDoEvento = cacheTodos.filter((i) => i.evento_id === eventoId);

    if (!navigator.onLine) {
      setIngressos(cacheDoEvento);
      return;
    }

    const { data, error } = await supabase
      .from('ingressos')
      .select('*')
      .eq('evento_id', eventoId)
      .order('numero_sequencial', { ascending: true });

    if (!error && data) {
      const listaBanco = data as IngressoLocal[];
      const outrosEventosCache = cacheTodos.filter((i) => i.evento_id !== eventoId);
      salvarIngressosCache([...outrosEventosCache, ...listaBanco]);
      setIngressos(listaBanco);
    } else {
      setIngressos(cacheDoEvento);
    }
  };

  useEffect(() => {
    const handleOnline = async () => {
      setOnline(true);
      await executarSync();
      await carregarEventos();
      if (eventoSelecionado) {
        await carregarIngressos(eventoSelecionado);
      }
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    carregarEventos();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (eventoSelecionado) {
      carregarIngressos(eventoSelecionado);
    } else {
      setIngressos([]);
    }
  }, [eventoSelecionado]);

  const abrirNovoEvento = () => {
    setModoForm('criar');
    setEventoEditandoId(null);
    setNomeForm('');
    setDataForm('');
    setQtdForm(100);
  };

  const abrirEdicaoEvento = (ev: EventoLocal) => {
    setModoForm('editar');
    setEventoEditandoId(ev.id);
    setNomeForm(ev.nome);
    setDataForm(ev.data_evento ?? '');
    setQtdForm(ev.quantidade_total);
  };

  const fecharForm = () => {
    setModoForm(null);
    setEventoEditandoId(null);
  };

  const gerarPdfLote = async (
    nomeDoEvento: string,
    totalReferencia: number,
    listaIngressos: Pick<IngressoLocal, 'id' | 'numero_sequencial'>[]
  ) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const larguraIngressoMm = 190;
    const alturaIngressoMm = (larguraIngressoMm * DESIGN_HEIGHT_PX) / DESIGN_WIDTH_PX;
    const escalaMmPorPx = larguraIngressoMm / DESIGN_WIDTH_PX;

    const margemXMm = 10;
    const margemYMm = 12;
    const espacoYMm = alturaIngressoMm + 6;
    const ingressosPorPagina = 4;

    const qrXMm = DEFAULT_QR_X_PX * escalaMmPorPx;
    const qrYMm = DEFAULT_QR_Y_PX * escalaMmPorPx;
    const qrSizeMm = DEFAULT_QR_SIZE_PX * escalaMmPorPx;

    for (let i = 0; i < listaIngressos.length; i++) {
      const item = listaIngressos[i];
      const posicaoNaPagina = i % ingressosPorPagina;

      if (i > 0 && posicaoNaPagina === 0) {
        doc.addPage();
      }

      const offsetYMm = margemYMm + posicaoNaPagina * espacoYMm;
      doc.setDrawColor(203, 213, 225);
      doc.rect(margemXMm, offsetYMm, larguraIngressoMm, alturaIngressoMm);
      doc.setFontSize(12);
      doc.setTextColor(30);
      doc.text(nomeDoEvento, margemXMm + 6, offsetYMm + 12);

      const qrDataUrl = await QRCode.toDataURL(item.id, { width: 320, margin: 1 });
      doc.addImage(qrDataUrl, 'PNG', margemXMm + qrXMm, offsetYMm + qrYMm, qrSizeMm, qrSizeMm);

      const numeroFormatado = `#${String(item.numero_sequencial).padStart(3, '0')}/${String(
        totalReferencia
      ).padStart(3, '0')}`;
      doc.setFontSize(8);
      doc.text(numeroFormatado, margemXMm + qrXMm + qrSizeMm / 2, offsetYMm + qrYMm + qrSizeMm + 3.2, {
        align: 'center',
      });
    }

    doc.save(`ingressos-${nomeDoEvento.toLowerCase().replace(/\s+/g, '-')}.pdf`);
  };

  const salvarEvento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeForm.trim() || qtdForm < 1) return;
    setSalvandoEvento(true);

    try {
      if (modoForm === 'criar') {
        const novoId = gerarUuidLocal();
        const novoEvento: EventoLocal = {
          id: novoId,
          nome: nomeForm.trim(),
          data_evento: dataForm || null,
          quantidade_total: qtdForm,
          criado_em: new Date().toISOString(),
          pendente_sync: !navigator.onLine,
        };

        const novosIngressos: IngressoLocal[] = Array.from({ length: qtdForm }, (_, idx) => ({
          id: gerarUuidLocal(),
          evento_id: novoId,
          numero_sequencial: idx + 1,
          status: 'disponivel',
          validado_em: null,
          pendente_sync: !navigator.onLine,
        }));

        const eventosAtualizados = [novoEvento, ...obterEventosCache()];
        salvarEventosCache(eventosAtualizados);
        setEventos(eventosAtualizados);

        const todosIngressosCache = obterIngressosCache();
        salvarIngressosCache([...todosIngressosCache, ...novosIngressos]);
        setEventoSelecionado(novoId);
        setIngressos(novosIngressos);

        if (!navigator.onLine) {
          enfileirarOperacao({
            tipo: 'CRIAR_EVENTO_LOTE',
            criadoEm: new Date().toISOString(),
            evento: novoEvento,
            ingressos: novosIngressos,
          });
          atualizarContadorPendencias();
        } else {
          const { error: errEv } = await supabase.from('eventos').insert({
            id: novoEvento.id,
            nome: novoEvento.nome,
            data_evento: novoEvento.data_evento,
            quantidade_total: novoEvento.quantidade_total,
            criado_em: novoEvento.criado_em,
          });
          if (errEv) throw errEv;

          const { error: errIng } = await supabase.from('ingressos').insert(
            novosIngressos.map((item) => ({
              id: item.id,
              evento_id: item.evento_id,
              numero_sequencial: item.numero_sequencial,
              status: item.status,
              validado_em: item.validado_em,
            }))
          );
          if (errIng) throw errIng;
        }

        fecharForm();
      } else if (modoForm === 'editar' && eventoEditandoId) {
        const atuais = ingressos;

        if (qtdForm < atuais.length) {
          const excedentes = atuais.slice(qtdForm);
          if (excedentes.some((item) => item.status === 'utilizado')) {
            alert(
              'Não é possível reduzir a quantidade abaixo de um ingresso que já foi utilizado na portaria.'
            );
            setSalvandoEvento(false);
            return;
          }

          if (navigator.onLine) {
            const idsRemover = excedentes.map((item) => item.id);
            const { error: errDel } = await supabase
              .from('ingressos')
              .delete()
              .in('id', idsRemover);
            if (errDel) throw errDel;
          }
        } else if (qtdForm > atuais.length) {
          const ultimoNum = atuais.length > 0 ? atuais[atuais.length - 1].numero_sequencial : 0;
          const faltaCriar = qtdForm - atuais.length;
          const novos: IngressoLocal[] = Array.from({ length: faltaCriar }, (_, idx) => ({
            id: gerarUuidLocal(),
            evento_id: eventoEditandoId,
            numero_sequencial: ultimoNum + idx + 1,
            status: 'disponivel',
            validado_em: null,
          }));

          if (navigator.onLine) {
            const { error: errIns } = await supabase.from('ingressos').insert(
              novos.map((n) => ({
                id: n.id,
                evento_id: n.evento_id,
                numero_sequencial: n.numero_sequencial,
                status: n.status,
                validado_em: n.validado_em,
              }))
            );
            if (errIns) throw errIns;
          }
        }

        if (navigator.onLine) {
          const { error: errUpd } = await supabase
            .from('eventos')
            .update({
              nome: nomeForm.trim(),
              data_evento: dataForm || null,
              quantidade_total: qtdForm,
            })
            .eq('id', eventoEditandoId);
          if (errUpd) throw errUpd;

          await carregarEventos();
          await carregarIngressos(eventoEditandoId);
        } else {
          const eventosAtualizados = eventos.map((ev) =>
            ev.id === eventoEditandoId
              ? {
                  ...ev,
                  nome: nomeForm.trim(),
                  data_evento: dataForm || null,
                  quantidade_total: qtdForm,
                }
              : ev
          );
          setEventos(eventosAtualizados);
          salvarEventosCache(eventosAtualizados);
        }

        fecharForm();
      }
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar o evento.');
    } finally {
      setSalvandoEvento(false);
    }
  };

  const adicionarLoteExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventoSelecionado || qtdExtra < 1) return;
    const eventoAtual = eventos.find((ev) => ev.id === eventoSelecionado);
    if (!eventoAtual) return;

    setGerandoExtra(true);
    try {
      const ultimoNum =
        ingressos.length > 0 ? Math.max(...ingressos.map((i) => i.numero_sequencial)) : 0;

      const novosIngressos: IngressoLocal[] = Array.from({ length: qtdExtra }, (_, idx) => ({
        id: gerarUuidLocal(),
        evento_id: eventoSelecionado,
        numero_sequencial: ultimoNum + idx + 1,
        status: 'disponivel',
        validado_em: null,
        pendente_sync: !navigator.onLine,
      }));

      const novaQuantidadeTotal = eventoAtual.quantidade_total + novosIngressos.length;

      if (!navigator.onLine) {
        enfileirarOperacao({
          tipo: 'CRIAR_EVENTO_LOTE',
          criadoEm: new Date().toISOString(),
          evento: {
            ...eventoAtual,
            quantidade_total: novaQuantidadeTotal,
            pendente_sync: true,
          },
          ingressos: novosIngressos,
        });
        atualizarContadorPendencias();

        const eventosAtualizados = eventos.map((ev) =>
          ev.id === eventoSelecionado ? { ...ev, quantidade_total: novaQuantidadeTotal } : ev
        );
        setEventos(eventosAtualizados);
        salvarEventosCache(eventosAtualizados);

        const ingressosAtualizados = [...ingressos, ...novosIngressos];
        setIngressos(ingressosAtualizados);
        salvarIngressosCache([
          ...obterIngressosCache().filter((i) => i.evento_id !== eventoSelecionado),
          ...ingressosAtualizados,
        ]);
      } else {
        const { error: errIns } = await supabase.from('ingressos').insert(
          novosIngressos.map((item) => ({
            id: item.id,
            evento_id: item.evento_id,
            numero_sequencial: item.numero_sequencial,
            status: item.status,
            validado_em: item.validado_em,
          }))
        );
        if (errIns) throw errIns;

        const { error: errUpd } = await supabase
          .from('eventos')
          .update({ quantidade_total: novaQuantidadeTotal })
          .eq('id', eventoSelecionado);
        if (errUpd) throw errUpd;

        await carregarEventos();
        await carregarIngressos(eventoSelecionado);
      }

      const baixarPdf = window.confirm(
        `${novosIngressos.length} novos ingressos adicionados a "${eventoAtual.nome}". Deseja baixar o PDF desse lote extra?`
      );
      if (baixarPdf) {
        await gerarPdfLote(eventoAtual.nome, novaQuantidadeTotal, novosIngressos);
      }
    } catch (err) {
      console.error(err);
      alert('Erro ao adicionar lote extra.');
    } finally {
      setGerandoExtra(false);
    }
  };

  const reverterIngressoParaDisponivel = async (item: IngressoLocal) => {
    const confirmou = window.confirm(
      `Marcar o ingresso #${String(item.numero_sequencial).padStart(
        3,
        '0'
      )} novamente como DISPONÍVEL?`
    );
    if (!confirmou) return;

    const atualizados = ingressos.map((ing) =>
      ing.id === item.id ? { ...ing, status: 'disponivel' as const, validado_em: null } : ing
    );
    setIngressos(atualizados);
    salvarIngressosCache([
      ...obterIngressosCache().filter((i) => i.evento_id !== item.evento_id),
      ...atualizados,
    ]);

    if (!navigator.onLine) {
      enfileirarOperacao({
        tipo: 'REVERTER_INGRESSO',
        criadoEm: new Date().toISOString(),
        ingresso_id: item.id,
      });
      atualizarContadorPendencias();
      return;
    }

    const { error } = await supabase
      .from('ingressos')
      .update({ status: 'disponivel', validado_em: null })
      .eq('id', item.id);

    if (error) {
      console.error(error);
      alert('Erro ao reverter ingresso no banco.');
    }
  };

  const excluirEvento = async (ev: EventoLocal) => {
    const confirmacao = window.confirm(
      `Excluir o evento "${ev.nome}" e todos os ${ev.quantidade_total} ingressos vinculados? Esta ação não pode ser desfeita.`
    );
    if (!confirmacao) return;

    if (navigator.onLine) {
      const { error } = await supabase.from('eventos').delete().eq('id', ev.id);
      if (error) {
        console.error(error);
        alert('Erro ao excluir evento.');
        return;
      }
    }

    const eventosRestantes = eventos.filter((item) => item.id !== ev.id);
    setEventos(eventosRestantes);
    salvarEventosCache(eventosRestantes);

    const ingressosRestantes = obterIngressosCache().filter((i) => i.evento_id !== ev.id);
    salvarIngressosCache(ingressosRestantes);

    if (eventoSelecionado === ev.id) {
      setEventoSelecionado(eventosRestantes[0]?.id ?? null);
    }
  };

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
      {/* Barra de status de conexão e sincronização local */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          {online ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
              <Wifi className="w-3.5 h-3.5" />
              Online
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              <WifiOff className="w-3.5 h-3.5" />
              Modo Local (Sem Internet)
            </span>
          )}

          <span className="text-slate-600">
            {pendenciasCount > 0
              ? `${pendenciasCount} alteração(ões) na fila local para enviar ao banco`
              : 'Tudo sincronizado com o banco'}
          </span>
        </div>

        <button
          type="button"
          onClick={async () => {
            await executarSync();
            await carregarEventos();
            if (eventoSelecionado) await carregarIngressos(eventoSelecionado);
          }}
          disabled={!online || sincronizando}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
          {sincronizando ? 'Sincronizando...' : 'Sincronizar Agora'}
        </button>
      </div>

      {/* Cabeçalho e lista de eventos */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Eventos e Lista de Presença</h2>
            <p className="text-xs text-slate-500">
              Gerencie eventos, emita lotes extras e acompanhe quantos ingressos já entraram.
            </p>
          </div>

          <div className="flex items-center gap-2">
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

            <button
              type="button"
              onClick={abrirNovoEvento}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Evento
            </button>
          </div>
        </div>

        {modoForm && (
          <form
            onSubmit={salvarEvento}
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {modoForm === 'criar' ? 'Cadastrar Novo Evento' : 'Editar Evento'}
              </h3>
              <button
                type="button"
                onClick={fecharForm}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do Evento
                </label>
                <input
                  type="text"
                  required
                  value={nomeForm}
                  onChange={(e) => setNomeForm(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data do Evento
                </label>
                <input
                  type="date"
                  value={dataForm}
                  onChange={(e) => setDataForm(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantidade Total de Ingressos
                </label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  required
                  value={qtdForm}
                  onChange={(e) => setQtdForm(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={fecharForm}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEvento}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {salvandoEvento ? 'Salvando...' : 'Salvar Evento'}
              </button>
            </div>
          </form>
        )}

        {carregando ? (
          <p className="text-sm text-slate-500 py-4">Carregando eventos...</p>
        ) : eventos.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            Nenhum evento cadastrado ainda. Clique em <strong>Novo Evento</strong> ou vá em{' '}
            <strong>Gerar e Imprimir</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {eventos.map((ev) => {
              const ativo = ev.id === eventoSelecionado;
              return (
                <div
                  key={ev.id}
                  onClick={() => setEventoSelecionado(ev.id)}
                  className={`p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-2.5 ${
                    ativo
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-sm leading-snug">{ev.nome}</span>
                    <span
                      className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        ativo
                          ? 'bg-white/15 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {ev.quantidade_total} ing.
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div
                      className={`flex items-center gap-1.5 text-[11px] ${
                        ativo ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <Calendar className="w-3 h-3" />
                      <span>
                        {ev.data_evento
                          ? new Date(`${ev.data_evento}T00:00:00`).toLocaleDateString('pt-BR')
                          : new Date(ev.criado_em).toLocaleDateString('pt-BR')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => abrirEdicaoEvento(ev)}
                        title="Editar evento"
                        className={`p-1.5 rounded-md transition cursor-pointer ${
                          ativo
                            ? 'hover:bg-white/15 text-slate-200'
                            : 'hover:bg-slate-200 text-slate-600'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => excluirEvento(ev)}
                        title="Excluir evento"
                        className={`p-1.5 rounded-md transition cursor-pointer ${
                          ativo
                            ? 'hover:bg-rose-500/20 text-rose-300'
                            : 'hover:bg-rose-100 text-rose-600'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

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

          <form
            onSubmit={adicionarLoteExtra}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-semibold text-slate-900">Emitir Lote Extra</p>
              <p className="text-xs text-slate-500">
                Gera novos ingressos numerados na sequência sem alterar os já emitidos.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={2000}
                value={qtdExtra}
                onChange={(e) => setQtdExtra(Number(e.target.value))}
                className="w-24 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
              <button
                type="submit"
                disabled={gerandoExtra}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {gerandoExtra ? 'Adicionando...' : 'Adicionar Lote'}
              </button>
            </div>
          </form>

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
                    className="px-5 py-3 flex items-center justify-between text-sm gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-slate-900">
                        #{String(item.numero_sequencial).padStart(3, '0')}
                      </span>
                      <span className="text-xs font-mono text-slate-400 hidden sm:inline">
                        {item.id.slice(0, 8)}...
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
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

                      {entrou && (
                        <button
                          type="button"
                          onClick={() => reverterIngressoParaDisponivel(item)}
                          title="Reverter para disponível"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span className="hidden sm:inline">Reverter</span>
                        </button>
                      )}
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