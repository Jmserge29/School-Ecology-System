// =========================================================
// M5 · SERVICIO DE COMPOSTAJE Y HUERTO
// Toda comunicación con Supabase para M5 pasa por aquí.
// =========================================================
import { supabase, q } from '../../core/supabase.js';
import { getConfiguracion } from '../m2-catalogos/catalogos.api.js';

export const TIPOS_CULTIVO = [
  { value: 'verdura', label: 'Verdura' },
  { value: 'fruto', label: 'Fruto' },
  { value: 'planta', label: 'Planta / Aromática' },
];

export const ESTADOS_CULTIVO = {
  sembrado: { label: 'Sembrado', tone: 'info' },
  en_crecimiento: { label: 'En crecimiento', tone: 'primary' },
  cosechado: { label: 'Cosechado', tone: 'success' },
  perdido: { label: 'Perdido', tone: 'danger' },
};

export const ESTADOS_COMPOST = {
  activo: { label: 'Activo', tone: 'info' },
  maduro: { label: 'Maduro', tone: 'success' },
  aplicado: { label: 'Aplicado', tone: 'neutral' },
};

export const CALIDAD_COMPOST = {
  buena: { label: 'Buena', tone: 'success' },
  regular: { label: 'Regular', tone: 'warning' },
  mala: { label: 'Mala', tone: 'danger' },
};

const DEFAULT_RANGOS = {
  temperatura: { min: 40, max: 65 },
  humedad: { min: 40, max: 60 },
  ph: { min: 6.5, max: 8.5 },
};

export async function getRangosCompost() {
  try {
    const cfg = await getConfiguracion('rangos_compost');
    return {
      temperatura: cfg?.temperatura || DEFAULT_RANGOS.temperatura,
      humedad: cfg?.humedad || DEFAULT_RANGOS.humedad,
      ph: cfg?.ph || DEFAULT_RANGOS.ph,
    };
  } catch {
    return DEFAULT_RANGOS;
  }
}

export function evaluarRangos(lectura, rangos) {
  const alertas = [];
  if (lectura.temperatura_c !== null && lectura.temperatura_c !== undefined && lectura.temperatura_c !== '') {
    const t = Number(lectura.temperatura_c);
    if (t < rangos.temperatura.min || t > rangos.temperatura.max) {
      alertas.push(`Temp. ${t}°C fuera de rango (${rangos.temperatura.min}–${rangos.temperatura.max}°C)`);
    }
  }
  if (lectura.humedad_pct !== null && lectura.humedad_pct !== undefined && lectura.humedad_pct !== '') {
    const h = Number(lectura.humedad_pct);
    if (h < rangos.humedad.min || h > rangos.humedad.max) {
      alertas.push(`Humedad ${h}% fuera de rango (${rangos.humedad.min}–${rangos.humedad.max}%)`);
    }
  }
  if (lectura.ph !== null && lectura.ph !== undefined && lectura.ph !== '') {
    const p = Number(lectura.ph);
    if (p < rangos.ph.min || p > rangos.ph.max) {
      alertas.push(`pH ${p} fuera de rango (${rangos.ph.min}–${rangos.ph.max})`);
    }
  }
  return alertas;
}

// ---------- Camas del huerto ----------
export async function listarCamas({ soloActivas = false } = {}) {
  let query = supabase.from('camas_huerto').select('*').order('nombre');
  if (soloActivas) query = query.eq('activo', true);
  return q(query);
}

export async function guardarCama(payload, id = null) {
  if (id) {
    return q(supabase.from('camas_huerto').update(payload).eq('id', id).select('id').single());
  }
  return q(supabase.from('camas_huerto').insert(payload).select('id').single());
}

export async function toggleCama(id, activo) {
  return q(supabase.from('camas_huerto').update({ activo }).eq('id', id).select('id').single());
}

// ---------- Cultivos ----------
export async function listarCultivos({ camaId = '', estado = '' } = {}) {
  let query = supabase
    .from('cultivos')
    .select('*, cama:camas_huerto (id, nombre)')
    .order('fecha_siembra', { ascending: false });
  if (camaId) query = query.eq('cama_id', camaId);
  if (estado) query = query.eq('estado', estado);
  return q(query);
}

export async function guardarCultivo(payload, id = null) {
  if (id) {
    return q(supabase.from('cultivos').update(payload).eq('id', id).select('id').single());
  }
  return q(supabase.from('cultivos').insert(payload).select('id').single());
}

// ---------- Lotes de compost ----------
export async function listarLotesCompost({ estado = '' } = {}) {
  let query = supabase
    .from('lotes_compost')
    .select('*')
    .order('fecha_inicio', { ascending: false })
    .order('created_at', { ascending: false });
  if (estado) query = query.eq('estado', estado);
  return q(query);
}

export async function guardarLoteCompost(payload, id = null) {
  if (id) {
    return q(supabase.from('lotes_compost').update(payload).eq('id', id).select('id').single());
  }
  return q(supabase.from('lotes_compost').insert(payload).select('id').single());
}

export async function cambiarEstadoLoteCompost(id, estado) {
  return q(supabase.from('lotes_compost').update({ estado }).eq('id', id).select('id').single());
}

// Orgánico disponible en el inventario de M4 (cada lote de compost lo descuenta, RF-26)
export async function listarOrganicoDisponible() {
  const [cats, inv] = await Promise.all([
    q(supabase.from('categorias_residuo').select('id, nombre, activo').eq('es_organico', true).order('nombre')),
    q(supabase.from('v_inventario_categoria').select('categoria_id, kg_disponible')),
  ]);
  const disp = new Map(inv.map((i) => [i.categoria_id, Number(i.kg_disponible || 0)]));
  return cats.map((c) => ({ ...c, kg_disponible: disp.get(c.id) ?? 0 }));
}

// ---------- Bitácora diaria ----------
export async function listarBitacora({ loteId = '', page = 1, pageSize = 15 } = {}) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  let query = supabase
    .from('bitacora_compost')
    .select(
      `*,
      lote:lotes_compost (id, codigo, nombre),
      registrador:perfiles!bitacora_compost_registrado_por_fkey (id, nombre)`,
      { count: 'exact' },
    )
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to);
  if (loteId) query = query.eq('lote_id', loteId);

  const { data, error, count } = await query;
  if (error) return q(Promise.resolve({ data, error }));
  return { rows: data || [], total: count || 0 };
}

export async function registrarBitacora(payload) {
  return q(supabase.from('bitacora_compost').insert(payload).select('id').single());
}

export async function eliminarBitacora(id) {
  return q(supabase.from('bitacora_compost').delete().eq('id', id));
}

// ---------- Fotos de bitácora en Storage ----------
export async function subirFotoCompost(file, loteId) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const ruta = `${loteId}/${nombre}`;
  const { error } = await supabase.storage
    .from('compost-fotos')
    .upload(ruta, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return ruta;
}

export async function obtenerUrlFotoCompost(ruta) {
  const { data, error } = await supabase.storage.from('compost-fotos').createSignedUrl(ruta, 600);
  if (error) throw error;
  return data.signedUrl;
}

// ---------- Aplicaciones de compost al huerto ----------
export async function listarAplicaciones({ loteId = '', camaId = '' } = {}) {
  let query = supabase
    .from('aplicaciones_compost')
    .select(
      `*,
      lote:lotes_compost (id, codigo, nombre),
      cama:camas_huerto (id, nombre),
      registrador:perfiles!aplicaciones_compost_registrado_por_fkey (id, nombre)`,
    )
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false });
  if (loteId) query = query.eq('lote_id', loteId);
  if (camaId) query = query.eq('cama_id', camaId);
  return q(query);
}

export async function registrarAplicacion(payload) {
  return q(supabase.from('aplicaciones_compost').insert(payload).select('id').single());
}
