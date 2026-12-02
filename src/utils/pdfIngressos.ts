import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';

export const DESIGN_WIDTH_PX = 816;
export const DESIGN_HEIGHT_PX = 264;

export const DEFAULT_QR_X_PX = 410.21;
export const DEFAULT_QR_Y_PX = 78.38;
export const DEFAULT_QR_SIZE_PX = 105.6;

export const INGRESSOS_POR_FOLHA = 5;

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

  // Folha A4 retrato: 210mm x 297mm
  // 5 ingressos por folha com largura de 168mm -> altura proporcional = 54.35mm
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const larguraIngressoMm = 168;
  const alturaIngressoMm = (larguraIngressoMm * DESIGN_HEIGHT_PX) / DESIGN_WIDTH_PX;
  const escalaMmPorPx = larguraIngressoMm / DESIGN_WIDTH_PX;

  const margemXMm = (210 - larguraIngressoMm) / 2; // 21mm centralizado na folha A4
  const espacoEntreMm = 2.5;
  const alturaBlocoTotalMm =
    INGRESSOS_POR_FOLHA * alturaIngressoMm + (INGRESSOS_POR_FOLHA - 1) * espacoEntreMm;
  const margemYMm = Math.max(6, (297 - alturaBlocoTotalMm) / 2);
  const passoYMm = alturaIngressoMm + espacoEntreMm;

  const qrXMm = layout.qrXPx * escalaMmPorPx;
  const qrYMm = layout.qrYPx * escalaMmPorPx;
  const qrSizeMm = layout.qrSizePx * escalaMmPorPx;
  const formatoImg = layout.mockBase64 ? detectarFormatoImagem(layout.mockBase64) : 'PNG';

  for (let i = 0; i < ingressos.length; i++) {
    const item = ingressos[i];
    const posicaoNaPagina = i % INGRESSOS_POR_FOLHA;

    if (i > 0 && posicaoNaPagina === 0) {
      doc.addPage();
    }

    const offsetYMm = margemYMm + posicaoNaPagina * passoYMm;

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
      doc.setFontSize(11);
      doc.setTextColor(30);
      doc.text(nomeEvento, margemXMm + 5, offsetYMm + 10);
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
    doc.setFontSize(7.5);
    doc.setTextColor(40);
    doc.text(
      numeroFormatado,
      margemXMm + qrXMm + qrSizeMm / 2,
      offsetYMm + qrYMm + qrSizeMm + 2.8,
      { align: 'center' }
    );
  }

  const slugEvento = nomeEvento.toLowerCase().replace(/\s+/g, '-');
  const nomeArquivo = sufixoArquivo
    ? `ingressos-${slugEvento}-${sufixoArquivo}.pdf`
    : `ingressos-${slugEvento}.pdf`;

  doc.save(nomeArquivo);
}