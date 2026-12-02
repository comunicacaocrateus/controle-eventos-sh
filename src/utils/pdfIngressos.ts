import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';

export const DESIGN_WIDTH_PX = 816;
export const DESIGN_HEIGHT_PX = 264;

export const DEFAULT_QR_X_PX = 410.21;
export const DEFAULT_QR_Y_PX = 78.38;
export const DEFAULT_QR_SIZE_PX = 105.6;

export interface ConfigLayoutIngresso {
  mockBase64: string | null;
  qrXPx: number;
  qrYPx: number;
  qrSizePx: number;
}

export interface IngressoParaPdf {
  id: string;
  numero_sequencial: number;
}

const CHAVE_LAYOUT_MOCK = 'ingressos_layout_mock_v1';

export function salvarConfigLayout(config: ConfigLayoutIngresso): void {
  try {
    localStorage.setItem(CHAVE_LAYOUT_MOCK, JSON.stringify(config));
  } catch (err) {
    console.error('Erro ao salvar layout do mock no localStorage:', err);
  }
}

export function obterConfigLayout(): ConfigLayoutIngresso {
  try {
    const bruto = localStorage.getItem(CHAVE_LAYOUT_MOCK);
    if (!bruto) {
      return {
        mockBase64: null,
        qrXPx: DEFAULT_QR_X_PX,
        qrYPx: DEFAULT_QR_Y_PX,
        qrSizePx: DEFAULT_QR_SIZE_PX,
      };
    }
    const parsed = JSON.parse(bruto) as Partial<ConfigLayoutIngresso>;
    return {
      mockBase64: parsed.mockBase64 ?? null,
      qrXPx: typeof parsed.qrXPx === 'number' ? parsed.qrXPx : DEFAULT_QR_X_PX,
      qrYPx: typeof parsed.qrYPx === 'number' ? parsed.qrYPx : DEFAULT_QR_Y_PX,
      qrSizePx: typeof parsed.qrSizePx === 'number' ? parsed.qrSizePx : DEFAULT_QR_SIZE_PX,
    };
  } catch {
    return {
      mockBase64: null,
      qrXPx: DEFAULT_QR_X_PX,
      qrYPx: DEFAULT_QR_Y_PX,
      qrSizePx: DEFAULT_QR_SIZE_PX,
    };
  }
}

function detectarFormatoImagem(dataUrl: string): 'PNG' | 'JPEG' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  return 'PNG';
}

export async function gerarPdfIngressosComMock(params: {
  nomeEvento: string;
  totalReferencia: number;
  ingressos: IngressoParaPdf[];
  layout?: ConfigLayoutIngresso;
  sufixoArquivo?: string;
}): Promise<void> {
  const {
    nomeEvento,
    totalReferencia,
    ingressos,
    layout = obterConfigLayout(),
    sufixoArquivo,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const larguraIngressoMm = 190;
  const alturaIngressoMm = (larguraIngressoMm * DESIGN_HEIGHT_PX) / DESIGN_WIDTH_PX;
  const escalaMmPorPx = larguraIngressoMm / DESIGN_WIDTH_PX;

  const margemXMm = 10;
  const margemYMm = 12;
  const espacoYMm = alturaIngressoMm + 6;
  const ingressosPorPagina = 4;

  const qrXMm = layout.qrXPx * escalaMmPorPx;
  const qrYMm = layout.qrYPx * escalaMmPorPx;
  const qrSizeMm = layout.qrSizePx * escalaMmPorPx;
  const formatoImg = layout.mockBase64 ? detectarFormatoImagem(layout.mockBase64) : 'PNG';

  for (let i = 0; i < ingressos.length; i++) {
    const item = ingressos[i];
    const posicaoNaPagina = i % ingressosPorPagina;

    if (i > 0 && posicaoNaPagina === 0) {
      doc.addPage();
    }

    const offsetYMm = margemYMm + posicaoNaPagina * espacoYMm;

    if (layout.mockBase64) {
      doc.addImage(
        layout.mockBase64,
        formatoImg,
        margemXMm,
        offsetYMm,
        larguraIngressoMm,
        alturaIngressoMm
      );
    } else {
      doc.setDrawColor(203, 213, 225);
      doc.rect(margemXMm, offsetYMm, larguraIngressoMm, alturaIngressoMm);
      doc.setFontSize(12);
      doc.setTextColor(30);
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

    const numeroFormatado = `#${String(item.numero_sequencial).padStart(3, '0')}/${String(
      totalReferencia
    ).padStart(3, '0')}`;
    doc.setFontSize(8);
    doc.setTextColor(40);
    doc.text(
      numeroFormatado,
      margemXMm + qrXMm + qrSizeMm / 2,
      offsetYMm + qrYMm + qrSizeMm + 3.2,
      { align: 'center' }
    );
  }

  const slugEvento = nomeEvento.toLowerCase().replace(/\s+/g, '-');
  const nomeArquivo = sufixoArquivo
    ? `ingressos-${slugEvento}-${sufixoArquivo}.pdf`
    : `ingressos-${slugEvento}.pdf`;

  doc.save(nomeArquivo);
}