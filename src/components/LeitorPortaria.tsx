import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { supabase } from '../utils/supabase';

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

    useEffect(() => {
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
                    if (processando || decodedText === ultimoCodigoRef.current) return;
                    ultimoCodigoRef.current = decodedText;
                    setProcessando(true);

                    const { data, error } = await supabase.rpc('validar_ingresso', {
                        p_ingresso_id: decodedText.trim(),
                    });

                    if (error) {
                        setStatusLeitura({
                            resultado: 'INEXISTENTE',
                            mensagem: 'Formato de QR Code não reconhecido.',
                        });
                    } else {
                        setStatusLeitura(data as ResultadoValidacao);
                    }

                    setProcessando(false);
                },
                () => { }
            )
            .catch((err) => console.error('Erro ao iniciar câmera:', err));

        return () => {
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

                {/* Quadrado único de leitura */}
                {/* Quadrado único de leitura sem desalinhamento */}
                <div className="relative w-full max-w-75 aspect-square mx-auto rounded-xl overflow-hidden bg-slate-950 border-2 border-slate-200 [&>div]:w-full! [&>div]:h-full! [&_video]:w-full! [&_video]:h-full! [&_video]:object-cover! [&_video]:m-0!">
                    <div id="reader" className="w-full h-full" />
                    <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52 border-2 border-white/80 rounded-lg" />
                </div>
            </div>

            {statusLeitura && (
                <div
                    className={`p-5 rounded-xl border text-center space-y-2 shadow-xs ${statusLeitura.resultado === 'VALIDO'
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