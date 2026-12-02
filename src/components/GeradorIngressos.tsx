import React, { useState } from 'react';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { Upload, RotateCcw, Download, Eye, Layers } from 'lucide-react';
import { supabase } from '../utils/supabase';

const DESIGN_WIDTH_PX = 816;
const DESIGN_HEIGHT_PX = 264;

const DEFAULT_QR_X_PX = 410.21;
const DEFAULT_QR_Y_PX = 78.38;
const DEFAULT_QR_SIZE_PX = 105.6;

export function GeradorIngressos() {
  const [nomeEvento, setNomeEvento] = useState('');
  const [quantidade, setQuantidade] = useState<number>(100);
  const [mockBase64, setMockBase64] = useState<string | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState<string>('');
  const [gerando, setGerando] = useState(false);

  const [qrXPx, setQrXPx] = useState<number>(DEFAULT_QR_X_PX);
  const [qrYPx, setQrYPx] = useState<number>(DEFAULT_QR_Y_PX);
  const [qrSizePx, setQrSizePx] = useState<number>(DEFAULT_QR_SIZE_PX);

  const handleUploadMock = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNomeArquivo(file.name);
    const reader = new FileReader();
    reader.onload = () => setMockBase64(reader.result as string);
    reader.readAsDataURL(file);
  };

  const gerarLoteEPDF = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeEvento || quantidade < 1) return;
    setGerando(true);

    try {
      const { data: evento, error: errEvento } = await supabase
        .from('eventos')
        .insert({ nome: nomeEvento, quantidade_total: quantidade })
        .select()
        .single();

      if (errEvento) throw errEvento;

      const payloadIngressos = Array.from({ length: quantidade }, (_, idx) => ({
        evento_id: evento.id,
        numero_sequencial: idx + 1,
        status: 'disponivel',
      }));

      const { data: ingressosCriados, error: errIngressos } = await supabase
        .from('ingressos')
        .insert(payloadIngressos)
        .select('id, numero_sequencial')
        .order('numero_sequencial', { ascending: true });

      if (errIngressos || !ingressosCriados) throw errIngressos;

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const larguraIngressoMm = 190;
      const alturaIngressoMm = (larguraIngressoMm * DESIGN_HEIGHT_PX) / DESIGN_WIDTH_PX;
      const escalaMmPorPx = larguraIngressoMm / DESIGN_WIDTH_PX;

      const margemXMm = 10;
      const margemYMm = 12;
      const espacoYMm = alturaIngressoMm + 6;
      const ingressosPorPagina = 4;

      const qrXMm = qrXPx * escalaMmPorPx;
      const qrYMm = qrYPx * escalaMmPorPx;
      const qrSizeMm = qrSizePx * escalaMmPorPx;

      for (let i = 0; i < ingressosCriados.length; i++) {
        const item = ingressosCriados[i];
        const posicaoNaPagina = i % ingressosPorPagina;

        if (i > 0 && posicaoNaPagina === 0) {
          doc.addPage();
        }

        const offsetYMm = margemYMm + posicaoNaPagina * espacoYMm;

        if (mockBase64) {
          doc.addImage(mockBase64, 'PNG', margemXMm, offsetYMm, larguraIngressoMm, alturaIngressoMm);
        } else {
          doc.setDrawColor(203, 213, 225);
          doc.rect(margemXMm, offsetYMm, larguraIngressoMm, alturaIngressoMm);
          doc.setFontSize(13);
          doc.text(nomeEvento, margemXMm + 6, offsetYMm + 12);
        }

        const qrDataUrl = await QRCode.toDataURL(item.id, {
          width: 320,
          margin: 1,
        });

        doc.addImage(
          qrDataUrl,
          'PNG',
          margemXMm + qrXMm,
          offsetYMm + qrYMm,
          qrSizeMm,
          qrSizeMm
        );

        const numeroFormatado = `#${String(item.numero_sequencial).padStart(3, '0')}/${String(quantidade).padStart(3, '0')}`;
        doc.setFontSize(8);
        doc.setTextColor(40);
        doc.text(
          numeroFormatado,
          margemXMm + qrXMm + qrSizeMm / 2,
          offsetYMm + qrYMm + qrSizeMm + 3.2,
          { align: 'center' }
        );
      }

      doc.save(`ingressos-${nomeEvento.toLowerCase().replace(/\s+/g, '-')}.pdf`);
      alert(`${quantidade} ingressos cadastrados e PDF gerado com sucesso!`);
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
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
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
                onChange={(e) => setQrXPx(Number(e.target.value))}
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
                onChange={(e) => setQrYPx(Number(e.target.value))}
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
                onChange={(e) => setQrSizePx(Number(e.target.value))}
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

          {/* Container na proporção exata 816 / 264 */}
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

            {/* Marcador exato do QR Code */}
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
              <p className="text-[11px] text-slate-500">4 ingressos por página</p>
            </div>
          </div>
          <span className="text-sm font-semibold text-slate-900">
            {Math.max(1, Math.ceil((quantidade || 1) / 4))} {Math.ceil((quantidade || 1) / 4) === 1 ? 'folha' : 'folhas'}
          </span>
        </div>
      </div>
    </div>
  );
}