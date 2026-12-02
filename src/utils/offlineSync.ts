import { supabase } from './supabase';

export interface EventoLocal {
  id: string;
  nome: string;
  data_evento: string | null;
  quantidade_total: number;
  criado_em: string;
  pendente_sync?: boolean;
}

export interface IngressoLocal {
  id: string;
  evento_id: string;
  numero_sequencial: number;
  status: 'disponivel' | 'utilizado';
  validado_em: string | null;
  pendente_sync?: boolean;
}

export type OperacaoPendente =
  | {
      tipo: 'CRIAR_EVENTO_LOTE';
      criadoEm: string;
      evento: EventoLocal;
      ingressos: IngressoLocal[];
    }
  | {
      tipo: 'VALIDAR_INGRESSO';
      criadoEm: string;
      ingresso_id: string;
      validado_em: string;
    }
  | {
      tipo: 'REVERTER_INGRESSO';
      criadoEm: string;
      ingresso_id: string;
    };

const CHAVE_EVENTOS = 'ingressos_cache_eventos_v1';
const CHAVE_INGRESSOS = 'ingressos_cache_itens_v1';
const CHAVE_FILA = 'ingressos_fila_sync_v1';

function lerJson<T>(chave: string, fallback: T): T {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : fallback;
  } catch {
    return fallback;
  }
}

function salvarJson<T>(chave: string, valor: T): void {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch (err) {
    console.error('Erro ao salvar no localStorage:', err);
  }
}

export function obterEventosCache(): EventoLocal[] {
  return lerJson<EventoLocal[]>(CHAVE_EVENTOS, []);
}

export function salvarEventosCache(eventos: EventoLocal[]): void {
  salvarJson(CHAVE_EVENTOS, eventos);
}

export function obterIngressosCache(): IngressoLocal[] {
  return lerJson<IngressoLocal[]>(CHAVE_INGRESSOS, []);
}

export function salvarIngressosCache(ingressos: IngressoLocal[]): void {
  salvarJson(CHAVE_INGRESSOS, ingressos);
}

export function obterFilaPendente(): OperacaoPendente[] {
  return lerJson<OperacaoPendente[]>(CHAVE_FILA, []);
}

export function salvarFilaPendente(fila: OperacaoPendente[]): void {
  salvarJson(CHAVE_FILA, fila);
}

export function enfileirarOperacao(op: OperacaoPendente): void {
  const fila = obterFilaPendente();
  fila.push(op);
  salvarFilaPendente(fila);
}

export function gerarUuidLocal(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Sincroniza tudo que estiver pendente com o Supabase,
 * verificando se o registro já existe antes de inserir.
 */
export async function sincronizarComBanco(): Promise<{
  sincronizados: number;
  erros: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { sincronizados: 0, erros: 0 };
  }

  const fila = obterFilaPendente();
  if (fila.length === 0) {
    return { sincronizados: 0, erros: 0 };
  }

  const filaRestante: OperacaoPendente[] = [];
  let sincronizados = 0;
  let erros = 0;

  for (const op of fila) {
    try {
      if (op.tipo === 'CRIAR_EVENTO_LOTE') {
        // 1. Verifica se o evento já existe no banco
        const { data: eventoExistente, error: errCheckEv } = await supabase
          .from('eventos')
          .select('id')
          .eq('id', op.evento.id)
          .maybeSingle();

        if (errCheckEv) throw errCheckEv;

        if (!eventoExistente) {
          const { error: errInsEv } = await supabase.from('eventos').insert({
            id: op.evento.id,
            nome: op.evento.nome,
            data_evento: op.evento.data_evento,
            quantidade_total: op.evento.quantidade_total,
            criado_em: op.evento.criado_em,
          });
          if (errInsEv) throw errInsEv;
        }

        // 2. Verifica quais ingressos desse lote já existem no banco
        if (op.ingressos.length > 0) {
          const idsLocais = op.ingressos.map((i) => i.id);
          const { data: existentes, error: errCheckIng } = await supabase
            .from('ingressos')
            .select('id')
            .in('id', idsLocais);

          if (errCheckIng) throw errCheckIng;

          const setExistentes = new Set((existentes ?? []).map((row) => row.id));
          const faltantes = op.ingressos
            .filter((item) => !setExistentes.has(item.id))
            .map((item) => ({
              id: item.id,
              evento_id: item.evento_id,
              numero_sequencial: item.numero_sequencial,
              status: item.status,
              validado_em: item.validado_em,
            }));

          if (faltantes.length > 0) {
            const { error: errInsIng } = await supabase.from('ingressos').insert(faltantes);
            if (errInsIng) throw errInsIng;
          }
        }

        sincronizados++;
      } else if (op.tipo === 'VALIDAR_INGRESSO') {
        // Verifica se o ingresso existe no banco
        const { data: atual, error: errBusca } = await supabase
          .from('ingressos')
          .select('id, status, validado_em')
          .eq('id', op.ingresso_id)
          .maybeSingle();

        if (errBusca) throw errBusca;

        if (atual && atual.status !== 'utilizado') {
          const { error: errUpd } = await supabase
            .from('ingressos')
            .update({
              status: 'utilizado',
              validado_em: atual.validado_em ?? op.validado_em,
            })
            .eq('id', op.ingresso_id);

          if (errUpd) throw errUpd;
        }

        sincronizados++;
      } else if (op.tipo === 'REVERTER_INGRESSO') {
        const { data: atual, error: errBusca } = await supabase
          .from('ingressos')
          .select('id')
          .eq('id', op.ingresso_id)
          .maybeSingle();

        if (errBusca) throw errBusca;

        if (atual) {
          const { error: errUpd } = await supabase
            .from('ingressos')
            .update({
              status: 'disponivel',
              validado_em: null,
            })
            .eq('id', op.ingresso_id);

          if (errUpd) throw errUpd;
        }

        sincronizados++;
      }
    } catch (err) {
      console.error('Falha ao sincronizar operação, mantendo na fila:', op, err);
      filaRestante.push(op);
      erros++;
    }
  }

  salvarFilaPendente(filaRestante);

  // Marca itens no cache como sincronizados quando a fila esvaziar
  if (filaRestante.length === 0) {
    salvarEventosCache(
      obterEventosCache().map((ev) => ({ ...ev, pendente_sync: false }))
    );
    salvarIngressosCache(
      obterIngressosCache().map((ing) => ({ ...ing, pendente_sync: false }))
    );
  }

  return { sincronizados, erros };
}