import { getCategorias, getSalones, getPuntos, getDestinos } from '../m2-catalogos/catalogos.api.js';
import { obtenerRecolecciones, obtenerMovimientos, obtenerBitacora, obtenerVentas } from './reportes.service.js';
import { esc } from '../../shared/utils/dom.js';
import { formatKg } from '../../shared/utils/format.js';
import { loader, errorState } from '../../shared/components/ui.js';
import { renderTable } from '../../shared/components/table.js';

const opciones = (rows, label = (r) => r.nombre) => rows.map((r) => `<option value="${esc(r.id)}">${esc(label(r))}</option>`).join('');

export async function mountAmbiental(container, { periodos, ctx }) {
  container.innerHTML = loader();
  try {
    const [categorias, salones, puntos, destinos] = await Promise.all([
      getCategorias({ soloActivos: false }), getSalones({ soloActivos: false }), getPuntos({ soloActivos: false }), getDestinos({ soloActivos: false }),
    ]);
    container.innerHTML = `<section class="card"><h2 class="card__title">Recolección, aprovechamiento y compost</h2><form data-ambiental>
      <div class="row" style="gap:12px;flex-wrap:wrap;align-items:end">
      <div><label for="a-periodo">Periodo</label><select class="input" id="a-periodo" name="periodo"><option value="">Todos</option>${periodos.map((p) => `<option value="${esc(p.id)}" ${p.es_actual ? 'selected' : ''}>${esc(`${p.nombre} · ${p.anio}`)}</option>`).join('')}</select></div>
      <div><label for="a-desde">Desde</label><input class="input" type="date" id="a-desde" name="desde"></div><div><label for="a-hasta">Hasta</label><input class="input" type="date" id="a-hasta" name="hasta"></div>
      <div><label for="a-categoria">Categoría</label><select class="input" id="a-categoria" name="categoria"><option value="">Todas</option>${opciones(categorias)}</select></div>
      <div><label for="a-salon">Salón</label><select class="input" id="a-salon" name="salon"><option value="">Todos</option>${opciones(salones)}</select></div>
      <div><label for="a-punto">Punto</label><select class="input" id="a-punto" name="punto"><option value="">Todos</option>${opciones(puntos)}</select></div>
      <div><label for="a-destino">Destino</label><select class="input" id="a-destino" name="destino"><option value="">Todos</option>${opciones(destinos)}</select></div>
      <button class="btn btn--primary">Consultar</button></div></form>
      <p class="text-muted text-sm">Los filtros de salón y punto aplican a recolecciones; destino aplica a movimientos. No existe una relación directa entre ambas operaciones.</p></section><div data-ambiental-result style="margin-top:16px"></div>`;
    const form = container.querySelector('form');
    const result = container.querySelector('[data-ambiental-result]');
    let version = 0;
    async function consultar(event) {
      event?.preventDefault();
      const id = ++version;
      const f = new FormData(form);
      const periodo = periodos.find((p) => p.id === f.get('periodo'));
      const desde = [f.get('desde'), periodo?.fecha_inicio].filter(Boolean).sort().at(-1) || '';
      const hasta = [f.get('hasta'), periodo?.fecha_fin].filter(Boolean).sort()[0] || '';
      if (desde && hasta && desde > hasta) { result.innerHTML = errorState(new Error('El rango de fechas no coincide con el periodo seleccionado.')); return; }
      result.innerHTML = loader();
      try {
        const [recolecciones, movimientos, bitacora] = await Promise.all([
          obtenerRecolecciones({ desde, hasta, salonId: f.get('salon') }),
          obtenerMovimientos({ desde, hasta, categoriaId: f.get('categoria'), destinoId: f.get('destino') }),
          obtenerBitacora({ desde, hasta }),
        ]);
        if (id !== version) return;
        const detalle = recolecciones.filter((r) => !f.get('punto') || r.punto?.id === f.get('punto')).flatMap((r) => r.recoleccion_detalle.filter((d) => !f.get('categoria') || d.categoria_id === f.get('categoria')).map((d) => ({ fecha: r.fecha, salon: r.salon?.nombre, punto: r.punto?.nombre, estado: r.estado, categoria: d.categoria?.nombre, kg: Number(d.kg) })));
        const validado = detalle.filter((r) => r.estado === 'validada');
        const porSalon = new Map();
        for (const row of validado) porSalon.set(row.salon || 'Sin salón', (porSalon.get(row.salon || 'Sin salón') || 0) + row.kg);
        const resumenSalones = [...porSalon].map(([salon, kg]) => ({ salon, kg }));
        const tabla = (rows, columns) => renderTable({ rows, columns: columns.map(([label, key]) => ({ label, render: (r) => esc(r[key] ?? '—') })) });
        const mov = movimientos.map((m) => ({ fecha: m.fecha, categoria: m.categoria?.nombre, destino: m.destino?.nombre, kg: Number(m.kg) }));
        const bit = bitacora.map((b) => ({ fecha: b.fecha, lote: b.lote?.nombre, temperatura: b.temperatura_c, humedad: b.humedad_pct, ph: b.ph, calidad: b.calidad }));
        const recoleccionCols = [['Fecha', 'fecha'], ['Salón', 'salon'], ['Punto', 'punto'], ['Estado', 'estado'], ['Categoría', 'categoria'], ['Kg', 'kg']];
        const movCols = [['Fecha', 'fecha'], ['Categoría', 'categoria'], ['Destino', 'destino'], ['Kg', 'kg']];
        const bitCols = [['Fecha', 'fecha'], ['Lote', 'lote'], ['Temperatura °C', 'temperatura'], ['Humedad %', 'humedad'], ['pH', 'ph'], ['Calidad', 'calidad']];
        result.innerHTML = `<section class="card"><div class="card__head"><div><h2 class="card__title">Recolecciones</h2><p class="card__subtitle">${formatKg(validado.reduce((s, r) => s + r.kg, 0))} validados; se muestran también otros estados.</p></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn--outline" data-xlsx>Exportar Excel</button>${ctx.can('reportes.ministerio') ? '<button class="btn btn--outline" data-ministerio>Consolidado Ministerio</button>' : ''}<button class="btn btn--outline" data-print>Imprimir / PDF</button></div></div>${tabla(detalle, recoleccionCols)}</section>
          <section class="card" style="margin-top:16px"><h2 class="card__title">Movimientos por destino</h2>${tabla(mov, movCols)}</section>
          <section class="card" style="margin-top:16px"><h2 class="card__title">Recolección validada por salón</h2>${tabla(resumenSalones, [['Salón', 'salon'], ['Kg', 'kg']])}</section>
          <section class="card" style="margin-top:16px"><h2 class="card__title">Bitácora de compost</h2><p class="text-muted">Filtrada por fechas; los demás filtros no aplican a la bitácora.</p>${tabla(bit, bitCols)}</section>`;
        result.querySelector('[data-print]').onclick = () => window.print();
        result.querySelector('[data-xlsx]').onclick = async () => {
          try {
            const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
            const book = XLSX.utils.book_new();
            for (const [name, cols, rows] of [['Recolecciones', recoleccionCols, detalle], ['Destinos', movCols, mov], ['Bitacora', bitCols, bit]]) {
              XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => r[c[1]] ?? ''))]), name);
            }
            XLSX.writeFile(book, 'reporte-ambiental.xlsx');
          } catch (error) { alert(`No se pudo exportar Excel: ${error.message}`); }
        };
        const ministerio = result.querySelector('[data-ministerio]');
        if (ministerio) ministerio.onclick = async () => {
          if (!periodo) { alert('Selecciona un periodo para generar el consolidado.'); return; }
          if (f.get('desde') || f.get('hasta') || f.get('categoria') || f.get('salon') || f.get('punto') || f.get('destino')) { alert('Para el consolidado completo, deja vacíos los demás filtros y selecciona solo el periodo.'); return; }
          ministerio.disabled = true;
          try {
            const ventas = await obtenerVentas({ periodoId: periodo.id });
            const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
            const book = XLSX.utils.book_new();
            for (const [name, cols, rows] of [['Recolecciones', recoleccionCols, detalle], ['Destinos', movCols, mov], ['Bitacora', bitCols, bit]]) {
              XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => r[c[1]] ?? ''))]), name);
            }
            const ventaRows = [['Número', 'Fecha', 'Estado', 'Recolectora', 'NIT', 'Total', 'Soportes']];
            for (const v of ventas) ventaRows.push([v.consecutivo, v.fecha, v.estado, v.recolectora?.razon_social || '', v.recolectora?.nit || '', Number(v.total), (v.venta_soportes || []).map((s) => s.nombre_archivo).join(', ')]);
            XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(ventaRows), 'Ventas y soportes');
            const detalles = [['Venta', 'Estado', 'Categoría', 'Kg', 'Precio por kg', 'Subtotal']];
            for (const v of ventas) for (const d of v.venta_detalle || []) detalles.push([v.consecutivo, v.estado, d.categoria?.nombre || '', Number(d.kg), Number(d.precio_kg), Number(d.subtotal)]);
            XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(detalles), 'Detalle de ventas');
            XLSX.writeFile(book, `consolidado-${periodo.anio}-${periodo.nombre}.xlsx`);
          } catch (error) { alert(`No se pudo generar el consolidado: ${error.message}`); }
          finally { ministerio.disabled = false; }
        };
      } catch (error) { if (id === version) result.innerHTML = errorState(error); }
    }
    form.addEventListener('submit', consultar);
    await consultar();
  } catch (error) { container.innerHTML = errorState(error); }
}
