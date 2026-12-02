import React, { useState } from 'react';
import { Upload, RotateCcw, Download, Eye, Layers } from 'lucide-react';
import { supabase } from '../utils/supabase';
import {
  DEFAULT_QR_SIZE_PX,
  DEFAULT_QR_X_PX,
  DEFAULT_QR_Y_PX,
  DESIGN_HEIGHT_PX,
  DESIGN_WIDTH_PX,
  gerarPdfIngressosComMock,
  INGRESSOS_POR_FOLHA,
  obterConfigLayout,
  salvarConfigLayout,
} from '../utils/pdfIngressos';
import {
  enfileirarOperacao,
  type EventoLocal,
  gerarUuidLocal,
  type IngressoLocal,
  obterEventosCache,
  obterIngressosCache,
  salvarEventosCache,
  salvarIngressosCache,
} from '../utils/offlineSync';

export function GeradorIngressos() {
  const layoutSalvo = obterConfigLayout();

  const [nomeEvento, setNomeEvento] = useState('');
  const [quantidade, setQuantidade] = useState<number>(100);
  const [mockBase64, setMockBase64] = useState<string | null>(layoutSalvo.mockBase64);
  const [nomeArquivo, setNomeArquivo] = useState<string>(
    layoutSalvo.mockBase64 ? 'Arte salva no navegador' : ''
  );
  const [gerando, setGerando] = useState(false);

  const [qrXPx, setQrXPx] = useState<number>(layoutSalvo.qrXPx);
  const [qrYPx, setQrYPx] = useState<number>(layoutSalvo.qrYPx);
  const [qrSizePx, setQrSizePx] = useState<number>(layoutSalvo.qrSizePx);

  const handleUploadMock = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNomeArquivo(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const resultadoBase64 = reader.result as string;
      setMockBase64(resultadoBase64);
      salvarConfigLayout({
        mockBase64: resultadoBase64,
        qrXPx,
        qrYPx,
        qrSizePx,
      });
    };
    reader.readAsDataURL(file);
  };

  const gerarLoteEPDF = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeEvento.trim() || quantidade < 1) return;
    setGerando(true);

    try {
      const eventoId = gerarUuidLocal();
      const agoraIso = new Date().toISOString();
      const semInternet = typeof navigator !== 'undefined' && !navigator.onLine;

      const novoEvento: EventoLocal = {
        id: eventoId,
        nome: nomeEvento.trim(),
        data_evento: null,
        quantidade_total: quantidade,
        criado_em: agoraIso,
        pendente_sync: semInternet,
      };

      const novosIngressos: IngressoLocal[] = Array.from({ length: quantidade }, (_, idx) => ({
        id: gerarUuidLocal(),
        evento_id: eventoId,
        numero_sequencial: idx + 1,
        status: 'disponivel',
        validado_em: null,
        pendente_sync: semInternet,
      }));

      // Salva imediatamente no cache local para o leitor offline reconhecer na hora
      salvarEventosCache([novoEvento, ...obterEventosCache()]);
      salvarIngressosCache([...obterIngressosCache(), ...novosIngressos]);

      if (semInternet) {
        enfileirarOperacao({
          tipo: 'CRIAR_EVENTO_LOTE',
          criadoEm: agoraIso,
          evento: novoEvento,
          ingressos: novosIngressos,
        });
      } else {
        const { error: errEvento } = await supabase.from('eventos').insert({
          id: novoEvento.id,
          nome: novoEvento.nome,
          data_evento: novoEvento.data_evento,
          quantidade_total: novoEvento.quantidade_total,
          criado_em: novoEvento.criado_em,
        });

        if (errEvento) throw errEvento;

        const { error: errIngressos } = await supabase.from('ingressos').insert(
          novosIngressos.map((item) => ({
            id: item.id,
            evento_id: item.evento_id,
            numero_sequencial: item.numero_sequencial,
            status: item.status,
            validado_em: item.validado_em,
          }))
        );

        if (errIngressos) throw errIngressos;
      }

      const layoutAtual = {
        mockBase64,
        qrXPx,
        qrYPx,
        qrSizePx,
      };
      salvarConfigLayout(layoutAtual);

      await gerarPdfIngressosComMock({
        nomeEvento: novoEvento.nome,
        totalReferencia: quantidade,
        ingressos: novosIngressos,
        layout: layoutAtual,
      });

      alert(
        semInternet
          ? `${quantidade} ingressos salvos localmente (serão enviados ao banco ao reconectar) e PDF gerado!`
          : `${quantidade} ingressos cadastrados e PDF gerado com sucesso!`
      );
    } catch (error) {
      console.error(error);
      alert('Erro ao gerar lote de ingressos.');
    } finally {
      setGerando(false);
    }
  };

  // Percentuais para o preview visual responsivo
  const leftPercent = (qrXPx / DESIGN_WIDTH_PX) * 100;
  const topPercent = (qrYPx / DESIGN_HEIGHT_PX) * 100;
  const widthPercent = (qrSizePx / DESIGN_WIDTH_PX) * 100;
  const heightPercent = (qrSizePx / DESIGN_HEIGHT_PX) * 100;

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Formulário principal */}
      <form
        onSubmit={gerarLoteEPDF}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-xs p-6 space-y-5"
      >
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-lg font-semibold text-slate-900">Novo Lote de Ingressos</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre o lote no banco e gere o arquivo A4 pronto para corte.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nome do Evento
            </label>
            <input
              type="text"
              required
              value={nomeEvento}
              onChange={(e) => setNomeEvento(e.target.value)}
              placeholder="Ex: Festa de Fim de Ano"
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Quantidade
            </label>
            <input
              type="number"
              min={1}
              max={2000}
              required
              value={quantidade}
              onChange={(e) => setQuantidade(Number(e.target.value))}
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
            />
          </div>
        </div>

        {/* Upload estilizado */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Arte Base do Ingresso (PNG ou JPG)
          </label>
          <label className="flex items-center justify-between px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50/70 hover:bg-slate-50 cursor-pointer transition">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white border border-slate-200 rounded-md text-slate-600">
                <Upload className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-700">
                  {nomeArquivo || 'Selecionar arte exportada do Canva'}
                </p>
                <p className="text-xs text-slate-400">Proporção ideal: 816 × 264 px</p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 bg-white border border-slate-200 rounded-md text-slate-700">
              Procurar
            </span>
            <input
              type="file"
              accept="image/png, image/jpeg"
              onChange={handleUploadMock}
              className="hidden"
            />
          </label>
        </div>

        {/* Calibragem */}
        <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Posição do QR Code (base 816×264 px)
            </span>
            <button
              type="button"
              onClick={() => {
                setQrXPx(DEFAULT_QR_X_PX);
                setQrYPx(DEFAULT_QR_Y_PX);
                setQrSizePx(DEFAULT_QR_SIZE_PX);
                salvarConfigLayout({
                  mockBase64,
                  qrXPx: DEFAULT_QR_X_PX,
                  qrYPx: DEFAULT_QR_Y_PX,
                  qrSizePx: DEFAULT_QR_SIZE_PX,
                });
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Padrão Canva
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Eixo X (px)
              </label>
              <input
                type="number"
                step="0.1"
                value={qrXPx}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setQrXPx(val);
                  salvarConfigLayout({ mockBase64, qrXPx: val, qrYPx, qrSizePx });
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Eixo Y (px)
              </label>
              <input
                type="number"
                step="0.1"
                value={qrYPx}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setQrYPx(val);
                  salvarConfigLayout({ mockBase64, qrXPx, qrYPx: val, qrSizePx });
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Tamanho (px)
              </label>
              <input
                type="number"
                step="0.1"
                value={qrSizePx}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setQrSizePx(val);
                  salvarConfigLayout({ mockBase64, qrXPx, qrYPx, qrSizePx: val });
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-sm text-slate-900"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={gerando}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-lg transition disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {gerando ? 'Gerando registros e PDF...' : 'Cadastrar e Baixar PDF para Impressão'}
        </button>
      </form>

      {/* Coluna lateral: Preview ao vivo e resumo */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              Pré-visualização do Encaixe
            </span>
            <span className="text-[11px] text-slate-400">4 por folha A4</span>
          </div>

          <div
            className="relative w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
            style={{ aspectRatio: `${DESIGN_WIDTH_PX} / ${DESIGN_HEIGHT_PX}` }}
          >
            {mockBase64 ? (
              <img
                src={mockBase64}
                alt="Preview do ingresso"
                className="w-full h-full object-fill"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 px-4 text-center">
                Suba a imagem PNG do seu ingresso para visualizar a posição do QR Code
              </div>
            )}

            <div
              style={{
                left: `${leftPercent}%`,
                top: `${topPercent}%`,
                width: `${widthPercent}%`,
                height: `${heightPercent}%`,
              }}
              className="absolute border-2 border-emerald-600 bg-white/90 flex flex-col items-center justify-center shadow-xs"
            >
              <span className="text-[9px] font-bold text-emerald-800 leading-none">QR</span>
              <span className="text-[7px] font-mono text-slate-600 mt-0.5">#001</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            O quadrado verde indica exatamente onde cada QR Code único e o número sequencial serão carimbados no PDF final.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-slate-100 rounded-lg text-slate-700">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-900">Páginas no PDF A4</p>
              <p className="text-[11px] text-slate-500">
                Até {INGRESSOS_POR_FOLHA} ingressos por página
              </p>
            </div>
          </div>
          <span className="text-sm font-semibold text-slate-900">
            {Math.max(1, Math.ceil((quantidade || 1) / INGRESSOS_POR_FOLHA))}{' '}
            {Math.ceil((quantidade || 1) / INGRESSOS_POR_FOLHA) === 1 ? 'folha' : 'folhas'}
          </span>
        </div>
      </div>
    </div>
  );
}