import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { supabase } from '../utils/supabase';
import {
  enfileirarOperacao,
  type EventoLocal,
  type IngressoLocal,
  obterEventosCache,
  obterIngressosCache,
  salvarEventosCache,
  salvarIngressosCache,
  sincronizarComBanco,
} from '../utils/offlineSync';

interface ResultadoValidacao {
  resultado: 'VALIDO' | 'DUPLICADO' | 'INEXISTENTE';
  numero?: number;
  evento?: string;
  validado_em?: string;
  mensagem: string;
}

export function LeitorPortaria() {
  const [statusLeitura, setStatusLeitura] = useState<ResultadoValidacao | null>(null);
  const [processando, setProcessando] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const ultimoCodigoRef = useRef<string>('');
  const processandoRef = useRef<boolean>(false);

  const hidratarCacheLocal = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const [{ data: eventosDb }, { data: ingressosDb }] = await Promise.all([
      supabase.from('eventos').select('*').order('criado_em', { ascending: false }),
      supabase.from('ingressos').select('*').order('numero_sequencial', { ascending: true }),
    ]);

    if (eventosDb && eventosDb.length > 0) {
      salvarEventosCache(eventosDb as EventoLocal[]);
    }

    if (ingressosDb && ingressosDb.length > 0) {
      const cacheAtual = obterIngressosCache();
      const idsPendentes = new Set(
        cacheAtual.filter((i) => i.pendente_sync).map((i) => i.id)
      );
      const itensProtegidos = cacheAtual.filter((i) => idsPendentes.has(i.id));
      const doBancoSemConflito = (ingressosDb as IngressoLocal[]).filter(
        (i) => !idsPendentes.has(i.id)
      );

      salvarIngressosCache([...itensProtegidos, ...doBancoSemConflito]);
    }
  };

  const validarComFallbackLocal = async (codigoBruto: string): Promise<ResultadoValidacao> => {
    const codigo = codigoBruto.trim();
    const agoraIso = new Date().toISOString();

    if (typeof navigator === 'undefined' || navigator.onLine) {
      await sincronizarComBanco();

      const { data, error } = await supabase.rpc('validar_ingresso', {
        p_ingresso_id: codigo,
      });

      if (!error && data) {
        const res = data as ResultadoValidacao;

        // Mantém o cache local sincronizado após validações online
        if (res.resultado === 'VALIDO' || res.resultado === 'DUPLICADO') {
          const cacheAtual = obterIngressosCache();
          const existeNoCache = cacheAtual.some((item) => item.id === codigo);

          if (existeNoCache) {
            const atualizados = cacheAtual.map((item) =>
              item.id === codigo
                ? {
                    ...item,
                    status: 'utilizado' as const,
                    validado_em: res.validado_em ?? item.validado_em ?? agoraIso,
                    pendente_sync: false,
                  }
                : item
            );
            salvarIngressosCache(atualizados);
          } else {
            await hidratarCacheLocal();
          }
        }

        return res;
      }
    }

    // Fallback offline usando o cache local
    const ingressosCache = obterIngressosCache();
    const eventosCache = obterEventosCache();
    const idx = ingressosCache.findIndex((item) => item.id === codigo);

    if (idx === -1) {
      return {
        resultado: 'INEXISTENTE',
        mensagem:
          'QR Code não encontrado no cache local. Conecte à internet uma vez para sincronizar os ingressos do evento.',
      };
    }

    const alvo = ingressosCache[idx];
    const nomeEvento =
      eventosCache.find((ev) => ev.id === alvo.evento_id)?.nome ?? 'Evento';

    if (alvo.status === 'utilizado') {
      return {
        resultado: 'DUPLICADO',
        numero: alvo.numero_sequencial,
        evento: nomeEvento,
        validado_em: alvo.validado_em ?? agoraIso,
        mensagem: 'Ingresso já utilizado anteriormente!',
      };
    }

    const atualizado: IngressoLocal = {
      ...alvo,
      status: 'utilizado',
      validado_em: agoraIso,
      pendente_sync: true,
    };

    const novaLista = [...ingressosCache];
    novaLista[idx] = atualizado;
    salvarIngressosCache(novaLista);

    enfileirarOperacao({
      tipo: 'VALIDAR_INGRESSO',
      criadoEm: agoraIso,
      ingresso_id: codigo,
      validado_em: agoraIso,
    });

    return {
      resultado: 'VALIDO',
      numero: alvo.numero_sequencial,
      evento: nomeEvento,
      validado_em: agoraIso,
      mensagem: 'Acesso liberado (salvo localmente para sincronizar)!',
    };
  };

  useEffect(() => {
    const iniciarSyncECache = async () => {
      await sincronizarComBanco();
      await hidratarCacheLocal();
    };

    iniciarSyncECache().catch(console.error);

    const aoReconectar = () => {
      iniciarSyncECache().catch(console.error);
    };
    window.addEventListener('online', aoReconectar);

    const html5QrCode = new Html5Qrcode('reader', { verbose: false });
    scannerRef.current = html5QrCode;

    html5QrCode
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          aspectRatio: 1,
        },
        async (decodedText) => {
          if (processandoRef.current || decodedText === ultimoCodigoRef.current) return;
          ultimoCodigoRef.current = decodedText;
          processandoRef.current = true;
          setProcessando(true);

          try {
            const resultado = await validarComFallbackLocal(decodedText);
            setStatusLeitura(resultado);
          } finally {
            processandoRef.current = false;
            setProcessando(false);
          }
        },
        () => {}
      )
      .catch((err) => console.error('Erro ao iniciar câmera:', err));

    return () => {
      window.removeEventListener('online', aoReconectar);
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(console.error);
      }
    };
  }, []);

  const proximoIngresso = () => {
    ultimoCodigoRef.current = '';
    setStatusLeitura(null);
  };

  return (
    <div className="max-w-md mx-auto space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-5 space-y-3">
        <div className="text-center">
          <h2 className="text-base font-semibold text-slate-900">Validador de Portaria</h2>
          <p className="text-xs text-slate-500">Aponte a câmera para o QR Code do ingresso</p>
        </div>

        {/* Quadrado único de leitura sem desalinhamento */}
        <div className="relative w-full max-w-75 aspect-square mx-auto rounded-xl overflow-hidden bg-slate-950 border-2 border-slate-200 [&>div]:w-full! [&>div]:h-full! [&_video]:w-full! [&_video]:h-full! [&_video]:object-cover! [&_video]:m-0!">
          <div id="reader" className="w-full h-full" />
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 border-2 border-white/80 rounded-lg" />
        </div>
      </div>

      {processando && (
        <p className="text-center text-xs text-slate-500">Validando ingresso...</p>
      )}

      {statusLeitura && (
        <div
          className={`p-5 rounded-xl border text-center space-y-2 shadow-xs ${
            statusLeitura.resultado === 'VALIDO'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex justify-center">
            {statusLeitura.resultado === 'VALIDO' ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            ) : (
              <XCircle className="w-8 h-8 text-rose-600" />
            )}
          </div>

          <p className="text-xs font-bold uppercase tracking-wider">
            {statusLeitura.resultado === 'VALIDO' ? 'Acesso Liberado' : 'Acesso Negado'}
          </p>

          {statusLeitura.numero && (
            <p className="text-3xl font-extrabold">
              #{String(statusLeitura.numero).padStart(3, '0')}
            </p>
          )}

          {statusLeitura.evento && (
            <p className="text-xs font-medium opacity-75">{statusLeitura.evento}</p>
          )}

          <p className="text-sm font-medium">{statusLeitura.mensagem}</p>

          {statusLeitura.validado_em && (
            <p className="text-xs opacity-75">
              Registrado às {new Date(statusLeitura.validado_em).toLocaleTimeString('pt-BR')}
            </p>
          )}

          <button
            type="button"
            onClick={proximoIngresso}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Ler Próximo Ingresso
          </button>
        </div>
      )}
    </div>
  );
}