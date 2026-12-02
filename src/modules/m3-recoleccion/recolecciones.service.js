import { supabase, q, normalizeError } from '../../core/supabase.js';

const SELECT = `id, consecutivo, fecha, estado, salon_id, punto_id, observaciones, comentario_validacion, foto_ruta, created_at, salon:salones(id,nombre), punto:puntos_recoleccion(id,nombre), responsable:perfiles!recolecciones_responsable_id_fkey(nombre), recoleccion_detalle(id,categoria_id,kg,categoria:categorias_residuo(nombre,color))`;
const conKg = (r) => ({ ...r, kg: r.recoleccion_detalle.reduce((s, d) => s + Number(d.kg), 0) });
export async function listarRecolecciones(f = {}, { page = 1, pageSize = 10 } = {}) {
  let query = supabase.from('recolecciones').select(SELECT, { count: 'exact' }).order('fecha', { ascending: false }).order('consecutivo', { ascending: false });
  if (f.desde) query = query.gte('fecha', f.desde); if (f.hasta) query = query.lte('fecha', f.hasta); if (f.salonId) query = query.eq('salon_id', f.salonId); if (f.estado) query = query.eq('estado', f.estado);
  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1); if (error) throw normalizeError(error);
  return { total: count || 0, rows: data.map(conKg) };
}
export async function resumenRecolecciones(f = {}) { const { rows } = await listarRecolecciones(f, { page: 1, pageSize: 1000 }); const vigentes = rows.filter((r) => r.estado === 'pendiente' || r.estado === 'validada'); return { kg: vigentes.reduce((s, r) => s + r.kg, 0), registros: vigentes.length, pendientes: rows.filter((r) => r.estado === 'pendiente').length, validadas: rows.filter((r) => r.estado === 'validada').length }; }
export async function obtenerRecoleccion(id) { return conKg(await q(supabase.from('recolecciones').select(SELECT).eq('id', id).single())); }
export async function guardarRecoleccion({ id = null, fecha, salonId, puntoId, observaciones, detalle, foto = null }) {
  let ruta = null; try { if (foto) { const ext = foto.type === 'image/png' ? 'png' : 'jpg'; ruta = `recolecciones/${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`; const { error } = await supabase.storage.from('soportes').upload(ruta, foto, { contentType: foto.type, upsert: false }); if (error) throw normalizeError(error); } const { data, error } = await supabase.rpc('guardar_recoleccion', { p_id: id, p_fecha: fecha, p_salon_id: salonId, p_punto_id: puntoId, p_observaciones: observaciones || null, p_detalle: detalle, p_foto_ruta: ruta }); if (error) throw normalizeError(error); return data; } catch (e) { if (ruta) await supabase.storage.from('soportes').remove([ruta]).catch(() => {}); throw e; }
}
export const validarRecoleccion = (p_id, p_comentario = null) => q(supabase.rpc('validar_recoleccion', { p_id, p_comentario }));
export const rechazarRecoleccion = (p_id, p_comentario) => q(supabase.rpc('rechazar_recoleccion', { p_id, p_comentario }));
export const anularRecoleccion = (p_id, p_comentario) => q(supabase.rpc('anular_recoleccion', { p_id, p_comentario }));
