// =========================================================
// M4 · LOTES DE ALMACENAMIENTO (RF-20)
// =========================================================
import { esc, on, setLoading } from '../../shared/utils/dom.js';
import { formatDate, formatKg, todayISO, padConsecutivo } from '../../shared/utils/format.js';
import { isFutureDate } from '../../shared/utils/validators.js';
import { icon } from '../../shared/icons.js';
import { badge, loader, errorState } from '../../shared/components/ui.js';
import { renderTable } from '../../shared/components/table.js';
import { openModal } from '../../shared/components/modal.js';
import { confirmDialog } from '../../shared/components/confirm.js';
import { toast, toastError } from '../../shared/components/toast.js';
import { renderFields, readForm, validateFields, showErrors } from '../../shared/components/form.js';
import { ESTADOS_LOTE, listarLotes, guardarLote, cambiarEstadoLote } from './clasificacion.service.js';

function openLoteForm({ row = null, categorias = [], onSaved }) {
  const catActivas = categorias.filter((c) => c.activo || c.id === row?.categoria_id);
  const fields = [
    {
      name: 'nombre',
      label: 'Nombre del lote',
      type: 'text',
      required: true,
      placeholder: 'Ej. Lote plástico octubre',
      maxLength: 100,
    },
    {
      name: 'categoria_id',
      label: 'Categoría',
      type: 'select',
      required: true,
      disabled: Boolean(row && row.total_movimientos > 0),
      options: catActivas.map((c) => ({ value: c.id, label: c.nombre })),
    },
    {
      name: 'fecha_creacion',
      label: 'Fecha de creación',
      type: 'date',
      required: true,
      default: todayISO(),
      validate: (v) => (isFutureDate(v) ? 'La fecha no puede ser futura.' : null),
    },
    {
      name: 'ubicacion',
      label: 'Ubicación en bodega',
      type: 'text',
      placeholder: 'Ej. Estante B2, Centro de acopio',
      maxLength: 120,
    },
    {
      name: 'observaciones',
      label: 'Observaciones',
      type: 'textarea',
      full: true,
      rows: 2,
      maxLength: 400,
    },
  ];

  const m = openModal({
    title: row ? `Editar lote ${padConsecutivo(row.codigo)}` : 'Nuevo lote de almacenamiento',
    subtitle: 'Agrupa material clasificado de una misma categoría.',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, row || { fecha_creacion: todayISO() })}</div></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${icon('check', 16)}Guardar</button>
      </div>
    </form>`,
  });

  const form = m.content.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    if (row?.total_movimientos > 0) values.categoria_id = row.categoria_id;
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await guardarLote(values, row?.id || null);
      toast(row ? 'Lote actualizado' : 'Lote creado', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

export async function mountLotes(container, { ctx, categorias }) {
  const canGestionar = ctx.can('clasificacion.gestionar');
  const filtros = { categoriaId: '', estado: '' };
  let rows = [];

  container.innerHTML = `
    <section class="card card--flush">
      <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
        <div>
          <h2 class="card__title">Lotes de almacenamiento</h2>
          <p class="card__subtitle">Agrupa el material por categoría para su control o despacho (RF-20).</p>
        </div>
        ${canGestionar ? `<button class="btn btn--primary" data-action="nuevo-lote">${icon('plus', 16)}Nuevo lote</button>` : ''}
      </div>
      <div class="toolbar" style="padding:0 20px 16px">
        <div class="field">
          <select class="input input--sm" data-filtro="categoriaId" aria-label="Filtrar por categoría">
            <option value="">Todas las categorías</option>
            ${categorias.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <select class="input input--sm" data-filtro="estado" aria-label="Filtrar por estado">
            <option value="">Todos los estados</option>
            <option value="abierto">Abierto</option>
            <option value="cerrado">Cerrado</option>
            <option value="despachado">Despachado</option>
          </select>
        </div>
      </div>
      <div data-slot="tabla">${loader()}</div>
    </section>`;

  const tablaSlot = container.querySelector('[data-slot="tabla"]');

  async function cargar() {
    tablaSlot.innerHTML = loader();
    try {
      rows = await listarLotes(filtros);
      const columns = [
        { label: 'Código', render: (r) => `<strong>${padConsecutivo(r.codigo)}</strong>` },
        { label: 'Nombre', key: 'nombre' },
        {
          label: 'Categoría',
          render: (r) => `<span class="cl-cat-cell"><span class="cl-dot" style="background:${esc(r.categoria_color || '#5a7a2b')}"></span>${esc(r.categoria)}</span>`,
        },
        { label: 'Creación', render: (r) => formatDate(r.fecha_creacion) },
        { label: 'Ubicación', render: (r) => esc(r.ubicacion || '—') },
        { label: 'Movs.', align: 'center', render: (r) => String(r.total_movimientos) },
        { label: 'Acumulado', align: 'right', render: (r) => `<strong>${formatKg(r.kg_acumulado)}</strong>` },
        {
          label: 'Estado',
          render: (r) => {
            const st = ESTADOS_LOTE[r.estado] || { label: r.estado, tone: 'neutral' };
            return badge(st.label, st.tone);
          },
        },
      ];

      if (canGestionar) {
        columns.push({
          label: '',
          className: 'col-actions',
          render: (r) => `<div class="row" style="justify-content:flex-end;gap:4px">
            <button class="icon-btn icon-btn--sm icon-btn--plain" data-action="editar" data-id="${r.id}" title="Editar">${icon('edit', 15)}</button>
            ${r.estado === 'abierto' ? `<button class="btn btn--outline btn--sm" data-action="cerrar" data-id="${r.id}">Cerrar</button>` : ''}
            ${r.estado === 'cerrado' ? `<button class="btn btn--outline btn--sm" data-action="despachar" data-id="${r.id}">Despachar</button>` : ''}
            ${r.estado !== 'abierto' ? `<button class="btn btn--ghost btn--sm" data-action="abrir" data-id="${r.id}">Reabrir</button>` : ''}
          </div>`,
        });
      }

      tablaSlot.innerHTML = renderTable({
        columns,
        rows,
        empty: {
          icon: 'package',
          title: 'Aún no hay lotes de almacenamiento',
          text: canGestionar ? 'Crea un lote para agrupar el material clasificado.' : '',
        },
      });
    } catch (err) {
      tablaSlot.innerHTML = errorState(err);
    }
  }

  container.querySelector('[data-action="nuevo-lote"]')?.addEventListener('click', () => {
    openLoteForm({ categorias, onSaved: cargar });
  });

  container.querySelectorAll('[data-filtro]').forEach((el) => {
    el.addEventListener('change', () => {
      filtros[el.dataset.filtro] = el.value;
      cargar();
    });
  });

  on(tablaSlot, 'click', '[data-action]', async (e, btn) => {
    const row = rows.find((r) => r.id === btn.dataset.id);
    if (!row) return;
    const action = btn.dataset.action;

    if (action === 'editar') {
      openLoteForm({ row, categorias, onSaved: cargar });
      return;
    }

    const nextEstado = { cerrar: 'cerrado', despachar: 'despachado', abrir: 'abierto' }[action];
    if (!nextEstado) return;

    const ok = await confirmDialog({
      title: `¿Cambiar lote ${padConsecutivo(row.codigo)} a "${ESTADOS_LOTE[nextEstado].label}"?`,
      message: nextEstado === 'abierto'
        ? 'El lote volverá a recibir movimientos de aprovechamiento.'
        : 'Ya no recibirá nuevos movimientos mientras no esté abierto.',
      confirmText: 'Confirmar',
    });
    if (!ok) return;
    try {
      await cambiarEstadoLote(row.id, nextEstado);
      toast('Estado del lote actualizado', 'success');
      cargar();
    } catch (err) {
      toastError(err);
    }
  });

  await cargar();
  return { recargar: cargar };
}
