// =========================================================
// M4 · VISTA DE INVENTARIO POR CATEGORÍA (RF-21)
// =========================================================
import { esc } from '../../shared/utils/dom.js';
import { formatKg } from '../../shared/utils/format.js';
import { icon } from '../../shared/icons.js';
import { statCard, badge, loader, errorState } from '../../shared/components/ui.js';
import { renderTable } from '../../shared/components/table.js';
import { listarInventario } from './clasificacion.service.js';

export async function mountInventario(container, { ctx, onNuevoMovimiento }) {
  const canGestionar = ctx.can('clasificacion.gestionar');

  async function cargar() {
    container.innerHTML = loader();
    try {
      const items = await listarInventario();
      const activos = items.filter((i) => i.activo || i.kg_recolectado > 0 || i.kg_vendido > 0 || i.kg_compostado > 0);
      const totRec = activos.reduce((s, i) => s + i.kg_recolectado, 0);
      const totVen = activos.reduce((s, i) => s + i.kg_vendido, 0);
      const totCom = activos.reduce((s, i) => s + i.kg_compostado, 0);
      const totDisp = activos.reduce((s, i) => s + i.kg_disponible, 0);

      const columns = [
        {
          label: 'Categoría',
          render: (r) => `<span class="cl-cat-cell">
            <span class="cl-dot" style="background:${esc(r.color)}"></span>
            ${esc(r.nombre)}
            ${r.es_organico ? badge('Orgánico', 'success') : ''}
            ${!r.activo ? badge('Inactiva', 'neutral') : ''}
          </span>`,
        },
        { label: 'Recolectado', align: 'right', render: (r) => formatKg(r.kg_recolectado) },
        { label: 'Vendido', align: 'right', render: (r) => formatKg(r.kg_vendido) },
        { label: 'Compostado', align: 'right', render: (r) => formatKg(r.kg_compostado) },
        {
          label: 'Disponible en bodega',
          align: 'right',
          // Negativo = se anuló una recolección cuyo material ya se vendió o compostó
          render: (r) => `<span class="cl-kg-disp">${formatKg(r.kg_disponible)}</span>${r.kg_disponible < 0 ? ` ${badge('Faltante', 'danger')}` : ''}`,
        },
      ];

      if (canGestionar) {
        columns.push({
          label: '',
          className: 'col-actions',
          render: (r) =>
            r.activo
              ? `<button class="btn btn--outline btn--sm" data-action="asignar" data-id="${r.categoria_id}">${icon('plus', 14)}Asignar destino</button>`
              : '',
        });
      }

      container.innerHTML = `
        <div class="cl-kpis">
          ${statCard({ icon: 'package', value: formatKg(totRec), label: 'Total recolectado' })}
          ${statCard({ icon: 'receipt', value: formatKg(totVen), label: 'Total vendido' })}
          ${statCard({ icon: 'sprout', value: formatKg(totCom), label: 'Enviado a compostaje' })}
          ${statCard({ icon: 'scale', value: formatKg(totDisp), label: 'Disponible en bodega', accent: true })}
        </div>
        <section class="card card--flush">
          <div class="card__head" style="padding:20px 20px 12px">
            <div>
              <h2 class="card__title">Inventario por categoría</h2>
              <p class="card__subtitle">Fórmula RF-21: disponible = recolectado − vendido − compostado.</p>
            </div>
          </div>
          ${renderTable({ columns, rows: activos })}
        </section>`;

      container.querySelectorAll('[data-action="asignar"]').forEach((btn) => {
        btn.addEventListener('click', () => onNuevoMovimiento?.(btn.dataset.id));
      });
    } catch (err) {
      container.innerHTML = errorState(err);
    }
  }

  await cargar();
  return { recargar: cargar };
}
