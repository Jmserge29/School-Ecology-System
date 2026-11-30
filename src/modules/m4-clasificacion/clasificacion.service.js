// =========================================================
// M4 · SERVICIO DE CLASIFICACIÓN Y APROVECHAMIENTO
// Toda comunicación con Supabase para M4 pasa por aquí.
// =========================================================
import { supabase, q } from '../../core/supabase.js';
import { getCategorias } from '../m2-catalogos/catalogos.api.js';

export const ESTADOS_LOTE = {
  abierto: { label: 'Abierto', tone: 'success' },
  cerrado: { label: 'Cerrado', tone: 'warning' },
  despachado: { label: 'Despachado', tone: 'neutral' },
};

export async function listarInventario() {
  const [categorias, invRows] = await Promise.all([
    getCategorias({ soloActivos: false }),
    q(supabase.from('v_inventario_categoria').select('*')),
  ]);
  const map = new Map((invRows || []).map((r) => [r.categoria_id, r]));
  return categorias.map((c) => {
    const inv = map.get(c.id) || {};
    return {
      categoria_id: c.id,
      nombre: c.nombre,
      color: c.color,
      es_organico: c.es_organico,
      activo: c.activo,
      kg_recolectado: Number(inv.kg_recolectado || 0),
      kg_vendido: Number(inv.kg_vendido || 0),
      kg_compostado: Number(inv.kg_compostado || 0),
      kg_disponible: Number(inv.kg_disponible || 0),
    };
  });
}

export async function listarLotes({ categoriaId = '', estado = '' } = {}) {
  let query = supabase
    .from('v_lotes_almacenamiento')
    .select('*')
    .order('created_at', { ascending: false });
  if (categoriaId) query = query.eq('categoria_id', categoriaId);
  if (estado) query = query.eq('estado', estado);
  return q(query);
}

export async function guardarLote(payload, id = null) {
  if (id) {
    return q(
      supabase
        .from('lotes_almacenamiento')
        .update(payload)
        .eq('id', id)
        .select('id')
        .single(),
    );
  }
  return q(
    supabase
      .from('lotes_almacenamiento')
      .insert(payload)
      .select('id')
      .single(),
  );
}

export async function cambiarEstadoLote(id, estado) {
  return q(
    supabase
      .from('lotes_almacenamiento')
      .update({ estado })
      .eq('id', id)
      .select('id')
      .single(),
  );
}

export async function listarMovimientos({
  categoriaId = '',
  destinoId = '',
  loteId = '',
  desde = '',
  hasta = '',
  page = 1,
  pageSize = 15,
} = {}) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('movimientos_aprovechamiento')
    .select(
      `*,
      categoria:categorias_residuo (id, nombre, color),
      destino:destinos_aprovechamiento (id, nombre, tipo),
      lote:lotes_almacenamiento (id, codigo, nombre),
      registrador:perfiles!movimientos_aprovechamiento_registrado_por_fkey (id, nombre)`,
      { count: 'exact' },
    )
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (categoriaId) query = query.eq('categoria_id', categoriaId);
  if (destinoId) query = query.eq('destino_id', destinoId);
  if (loteId) query = query.eq('lote_id', loteId);
  if (desde) query = query.gte('fecha', desde);
  if (hasta) query = query.lte('fecha', hasta);

  const { data, error, count } = await query;
  if (error) return q(Promise.resolve({ data, error }));
  return { rows: data || [], total: count || 0 };
}

export async function guardarMovimiento(payload, id = null) {
  if (id) {
    return q(
      supabase
        .from('movimientos_aprovechamiento')
        .update(payload)
        .eq('id', id)
        .select('id')
        .single(),
    );
  }
  return q(
    supabase
      .from('movimientos_aprovechamiento')
      .insert(payload)
      .select('id')
      .single(),
  );
}

export async function eliminarMovimiento(id) {
  return q(supabase.from('movimientos_aprovechamiento').delete().eq('id', id));
}
