import { getPeriodos, nombrePeriodo } from '../m2-catalogos/catalogos.api.js';
import { obtenerVentas, resumirVentas, urlsFirmadas } from './reportes.service.js';
import { esc } from '../../shared/utils/dom.js';
import { formatDate, formatKg, formatMoney, padConsecutivo } from '../../shared/utils/format.js';
import { pageHeader, loader, errorState } from '../../shared/components/ui.js';
import { renderTable } from '../../shared/components/table.js';
import { mountAmbiental } from './ambiental.view.js';

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function descargarCSV(ventas) {
  const rows = [['Número', 'Fecha', 'Recolectora', 'NIT', 'Estado', 'Categoría', 'Kg', 'Precio por kg', 'Subtotal', 'Total venta', 'Soportes']];
  for (const v of ventas) {
    for (const d of v.venta_detalle?.length ? v.venta_detalle : [{}]) {
      rows.push([v.consecutivo, v.fecha, v.recolectora?.razon_social, v.recolectora?.nit, v.estado, d.categoria?.nombre, d.kg, d.precio_kg, d.subtotal, v.total, v.venta_soportes?.length || 0]);
    }
  }
  const blob = new Blob(['\ufeff', rows.map((row) => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'reporte-ventas.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default {
  async mount(container, ctx) {
    container.innerHTML = `${pageHeader({ title: 'Consultas y reportes', subtitle: 'Consulta las ventas y sus soportes, y exporta los resultados.' })}<div data-content>${loader()}</div>`;
    const content = container.querySelector('[data-content]');
    try {
      const periodos = await getPeriodos();
      const actual = periodos.find((p) => p.es_actual);
      content.innerHTML = `<section class="card"><form data-filtros>
        <div class="row" style="flex-wrap:wrap;gap:16px;align-items:end">
          <div><label for="reporte-periodo">Periodo</label><select class="input" id="reporte-periodo" name="periodo"><option value="">Todos los periodos</option>${periodos.map((p) => `<option value="${esc(p.id)}" ${p.id === actual?.id ? 'selected' : ''}>${esc(nombrePeriodo(p))}</option>`).join('')}</select></div>
          <div><label for="reporte-desde">Desde</label><input class="input" type="date" id="reporte-desde" name="desde"></div>
          <div><label for="reporte-hasta">Hasta</label><input class="input" type="date" id="reporte-hasta" name="hasta"></div>
          <button class="btn btn--primary" type="submit">Consultar</button>
        </div></form></section>
        <div data-result style="margin-top:16px"></div>
        <div data-ambiental-slot style="margin-top:16px"></div>`;
      const form = content.querySelector('form');
      const result = content.querySelector('[data-result]');
      let request = 0;
      async function consultar(event) {
        event?.preventDefault();
        const id = ++request;
        const filters = new FormData(form);
        const desde = filters.get('desde');
        const hasta = filters.get('hasta');
        if (desde && hasta && desde > hasta) { result.innerHTML = errorState(new Error('La fecha inicial no puede ser posterior a la fecha final.')); return; }
        result.innerHTML = loader();
        try {
          const ventas = await obtenerVentas({ periodoId: filters.get('periodo'), desde, hasta });
          if (id !== request) return;
          const resumen = resumirVentas(ventas);
          result.innerHTML = `<section class="card"><div class="card__head"><div><h2 class="card__title">Ventas y soportes</h2><p class="card__subtitle">${resumen.cantidad} ventas vigentes · ${formatKg(resumen.kg)} · ${formatMoney(resumen.ingresos)}. La tabla también muestra ventas anuladas.</p></div>
            <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn btn--outline" data-csv ${ventas.length ? '' : 'disabled'}>Exportar CSV</button><button type="button" class="btn btn--outline" data-xlsx ${ventas.length ? '' : 'disabled'}>Exportar Excel</button><button type="button" class="btn btn--outline" data-print>Imprimir / PDF</button></div></div>
            ${renderTable({ rows: ventas, columns: [
              { label: 'N°', render: (v) => padConsecutivo(v.consecutivo) },
              { label: 'Fecha', render: (v) => formatDate(v.fecha) },
              { label: 'Recolectora', render: (v) => esc(v.recolectora?.razon_social || '—') },
              { label: 'Estado', render: (v) => esc(v.estado) },
              { label: 'Total', render: (v) => formatMoney(v.total) },
              { label: 'Soportes', render: (v) => (v.venta_soportes || []).map((s) => `<button type="button" class="link-btn" data-soporte="${esc(s.id)}">${esc(s.nombre_archivo)}</button>`).join('<br>') || '—' },
            ] })}</section>`;
          result.querySelector('[data-csv]').addEventListener('click', () => descargarCSV(ventas));
          result.querySelector('[data-xlsx]').addEventListener('click', async () => {
            try {
              const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');
              const rows = [['Número', 'Fecha', 'Recolectora', 'NIT', 'Estado', 'Categoría', 'Kg', 'Precio por kg', 'Subtotal', 'Total venta', 'Soportes']];
              for (const v of ventas) for (const d of v.venta_detalle?.length ? v.venta_detalle : [{}]) rows.push([v.consecutivo, v.fecha, v.recolectora?.razon_social || '', v.recolectora?.nit || '', v.estado, d.categoria?.nombre || '', d.kg ?? '', d.precio_kg ?? '', d.subtotal ?? '', v.total, (v.venta_soportes || []).map((s) => s.nombre_archivo).join(', ')]);
              const book = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Ventas');
              XLSX.writeFile(book, 'reporte-ventas.xlsx');
            } catch (error) { alert(`No se pudo exportar Excel: ${error.message}`); }
          });
          result.querySelector('[data-print]').addEventListener('click', () => window.print());
          result.onclick = async (e) => {
            const button = e.target.closest('[data-soporte]');
            if (!button) return;
            const soporte = ventas.flatMap((v) => v.venta_soportes || []).find((s) => s.id === button.dataset.soporte);
            if (!soporte) return;
            const ventana = window.open('', '_blank');
            if (!ventana) { alert('Permite las ventanas emergentes para ver el soporte.'); return; }
            ventana.opener = null;
            button.disabled = true;
            try {
              const urls = await urlsFirmadas([soporte.ruta]);
              if (!urls[soporte.ruta]) throw new Error('No se pudo generar el enlace del soporte.');
              ventana.location.href = urls[soporte.ruta];
            } catch (err) { ventana.close(); alert(err.message); }
            finally { button.disabled = false; }
          };
        } catch (err) { if (id === request) result.innerHTML = errorState(err); }
      }
      form.addEventListener('submit', consultar);
      await Promise.all([consultar(), mountAmbiental(content.querySelector('[data-ambiental-slot]'), { periodos, ctx })]);
    } catch (err) { content.innerHTML = errorState(err); }
  },
};
