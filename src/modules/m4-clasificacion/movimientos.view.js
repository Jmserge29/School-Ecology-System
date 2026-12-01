// =========================================================
// M4 · HISTORIAL Y REGISTRO DE MOVIMIENTOS (RF-19, RF-22)
// =========================================================
import { esc, on, setLoading } from '../../shared/utils/dom.js';
import { formatDate, formatKg, todayISO, padConsecutivo } from '../../shared/utils/format.js';
import { isFutureDate, isPositive } from '../../shared/utils/validators.js';
import { icon } from '../../shared/icons.js';
import { badge, loader, errorState } from '../../shared/components/ui.js';
import { renderTable, renderPagination } from '../../shared/components/table.js';
import { openModal } from '../../shared/components/modal.js';
import { confirmDialog } from '../../shared/components/confirm.js';
import { toast, toastError } from '../../shared/components/toast.js';
import { renderFields, readForm, validateFields, showErrors } from '../../shared/components/form.js';
import {
  listarMovimientos,
  listarLotes,
  guardarMovimiento,
  eliminarMovimiento,
} from './clasificacion.service.js';

export async function openMovimientoForm({
  row = null,
  categorias = [],
  destinos = [],
  defaultCategoriaId = '',
  onSaved,
}) {
  let lotesAbiertos = [];
  try {
    lotesAbiertos = await listarLotes({ estado: 'abierto' });
  } catch (err) {
    toastError(err);
    return;
  }

  const catActivas = categorias.filter((c) => c.activo || c.id === row?.categoria_id);
  // El compostaje se registra creando un lote de compost en M5 (descuenta el inventario automáticamente)
  const destActivos = destinos.filter((d) => d.tipo !== 'compostaje' && (d.activo || d.id === row?.destino_id));

  const buildLoteOptions = (catId) =>
    lotesAbiertos
      .filter((l) => !catId || l.categoria_id === catId)
      .map((l) => ({ value: l.id, label: `${padConsecutivo(l.codigo)} · ${l.nombre}` }));

  const initialCat = row?.categoria_id || defaultCategoriaId || '';
  const fields = [
    {
      name: 'fecha',
      label: 'Fecha',
      type: 'date',
      required: true,
      default: todayISO(),
      validate: (v) => (isFutureDate(v) ? 'La fecha no puede ser futura.' : null),
    },
    {
      name: 'categoria_id',
      label: 'Categoría de residuo',
      type: 'select',
      required: true,
      options: catActivas.map((c) => ({ value: c.id, label: c.nombre })),
    },
    {
      name: 'destino_id',
      label: 'Destino de aprovechamiento',
      type: 'select',
      required: true,
      options: destActivos.map((d) => ({ value: d.id, label: d.nombre })),
      help: 'Para enviar orgánico a compostaje, crea un lote en Compostaje y huerto.',
    },
    {
      name: 'kg',
      label: 'Cantidad (kg)',
      type: 'number',
      required: true,
      min: 0.01,
      step: 0.01,
      validate: (v) => (!isPositive(v) ? 'Ingresa un peso mayor a 0.' : null),
    },
    {
      name: 'lote_id',
      label: 'Lote de almacenamiento (opcional)',
      type: 'select',
      placeholder: 'Sin lote asignado',
      options: buildLoteOptions(initialCat),
    },
    {
      name: 'origen',
      label: 'Origen / referencia',
      type: 'text',
      placeholder: 'Ej. Recolección patio central o #00012',
      maxLength: 160,
    },
    {
      name: 'observaciones',
      label: 'Observaciones',
      type: 'textarea',
      full: true,
      rows: 2,
      maxLength: 500,
    },
  ];

  const initialValues = row
    ? {
        fecha: row.fecha,
        categoria_id: row.categoria_id,
        destino_id: row.destino_id,
        kg: row.kg,
        lote_id: row.lote_id || '',
        origen: row.origen || '',
        observaciones: row.observaciones || '',
      }
    : { fecha: todayISO(), categoria_id: initialCat };

  const m = openModal({
    title: row ? 'Editar movimiento' : 'Registrar movimiento de aprovechamiento',
    subtitle: 'Asigna destino, peso y lote opcional al material clasificado.',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, initialValues)}</div></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${icon('check', 16)}Guardar</button>
      </div>
    </form>`,
  });

  const form = m.content.querySelector('form');
  const catSelect = form.elements.categoria_id;
  const loteSelect = form.elements.lote_id;

  catSelect?.addEventListener('change', () => {
    const opts = buildLoteOptions(catSelect.value);
    const current = loteSelect.value;
    loteSelect.innerHTML = `<option value="">Sin lote asignado</option>` +
      opts.map((o) => `<option value="${esc(o.value)}" ${o.value === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await guardarMovimiento(values, row?.id || null);
      toast(row ? 'Movimiento actualizado' : 'Movimiento registrado', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

export async function mountMovimientos(container, { ctx, categorias, destinos, lotes }) {
  const canGestionar = ctx.can('clasificacion.gestionar');
  const isAdmin = ctx.user?.rol === 'admin';
  const filtros = { categoriaId: '', destinoId: '', loteId: '', desde: '', hasta: '' };
  let page = 1;
  const pageSize = 15;
  let lastRows = [];

  container.innerHTML = `
    <section class="card card--flush">
      <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
        <div>
          <h2 class="card__title">Historial de movimientos</h2>
          <p class="card__subtitle">Trazabilidad de material clasificado por destino y lote (RF-22).</p>
        </div>
      </div>
      <div class="toolbar" style="padding:0 20px 16px">
        <div class="field">
          <select class="input input--sm" data-filtro="categoriaId" aria-label="Filtrar por categoría">
            <option value="">Todas las categorías</option>
            ${categorias.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <select class="input input--sm" data-filtro="destinoId" aria-label="Filtrar por destino">
            <option value="">Todos los destinos</option>
            ${destinos.map((d) => `<option value="${esc(d.id)}">${esc(d.nombre)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <select class="input input--sm" data-filtro="loteId" aria-label="Filtrar por lote">
            <option value="">Todos los lotes</option>
            ${lotes.map((l) => `<option value="${esc(l.id)}">${esc(padConsecutivo(l.codigo))} · ${esc(l.nombre)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <input class="input input--sm" type="date" data-filtro="desde" aria-label="Desde">
        </div>
        <div class="field">
          <input class="input input--sm" type="date" data-filtro="hasta" aria-label="Hasta">
        </div>
        <button class="btn btn--ghost btn--sm" data-action="limpiar">Limpiar</button>
      </div>
      <div data-slot="tabla">${loader()}</div>
      <div data-slot="paginacion"></div>
    </section>`;

  const tablaSlot = container.querySelector('[data-slot="tabla"]');
  const pagSlot = container.querySelector('[data-slot="paginacion"]');

  async function cargar() {
    tablaSlot.innerHTML = loader();
    try {
      const { rows, total } = await listarMovimientos({ ...filtros, page, pageSize });
      lastRows = rows;
      const columns = [
        { label: 'Fecha', render: (r) => formatDate(r.fecha) },
        {
          label: 'Categoría',
          render: (r) => `<span class="cl-cat-cell"><span class="cl-dot" style="background:${esc(r.categoria?.color || '#5a7a2b')}"></span>${esc(r.categoria?.nombre || '—')}</span>`,
        },
        {
          label: 'Destino',
          render: (r) => badge(r.destino?.nombre || '—', r.destino?.tipo === 'compostaje' ? 'success' : 'info'),
        },
        {
          label: 'Lote',
          render: (r) => (r.lote ? `${padConsecutivo(r.lote.codigo)} · ${esc(r.lote.nombre)}` : (r.destino?.tipo === 'compostaje' ? '<span class="text-muted">Lote de compost (M5)</span>' : '<span class="text-muted">Sin lote</span>')),
        },
        { label: 'Peso', align: 'right', render: (r) => `<strong>${formatKg(r.kg)}</strong>` },
        { label: 'Origen', render: (r) => esc(r.origen || '—') },
        { label: 'Registrado por', render: (r) => esc(r.registrador?.nombre || '—') },
      ];

      if (canGestionar) {
        columns.push({
          label: '',
          className: 'col-actions',
          render: (r) => (r.destino?.tipo === 'compostaje'
            ? '<span class="text-muted text-sm" title="Se gestiona desde Compostaje y huerto">Desde M5</span>'
            : `<div class="row" style="justify-content:flex-end;gap:4px">
            <button class="icon-btn icon-btn--sm icon-btn--plain" data-action="editar" data-id="${r.id}" title="Editar">${icon('edit', 15)}</button>
            ${isAdmin ? `<button class="icon-btn icon-btn--sm icon-btn--plain" data-action="eliminar" data-id="${r.id}" title="Eliminar">${icon('trash', 15)}</button>` : ''}
          </div>`),
        });
      }

      tablaSlot.innerHTML = renderTable({
        columns,
        rows,
        empty: {
          icon: 'recycle',
          title: 'Sin movimientos registrados',
          text: canGestionar ? 'Registra el primer movimiento con el botón superior.' : '',
        },
      });
      pagSlot.innerHTML = renderPagination({ page, pageSize, total });
    } catch (err) {
      tablaSlot.innerHTML = errorState(err);
      pagSlot.innerHTML = '';
    }
  }

  container.querySelectorAll('[data-filtro]').forEach((el) => {
    el.addEventListener('change', () => {
      filtros[el.dataset.filtro] = el.value;
      page = 1;
      cargar();
    });
  });

  container.querySelector('[data-action="limpiar"]')?.addEventListener('click', () => {
    Object.keys(filtros).forEach((k) => { filtros[k] = ''; });
    container.querySelectorAll('[data-filtro]').forEach((el) => { el.value = ''; });
    page = 1;
    cargar();
  });

  on(pagSlot, 'click', '[data-page]', (e, btn) => {
    const p = Number(btn.dataset.page);
    if (p > 0) {
      page = p;
      cargar();
    }
  });

  on(tablaSlot, 'click', '[data-action]', async (e, btn) => {
    const row = lastRows.find((r) => r.id === btn.dataset.id);
    if (!row) return;
    if (btn.dataset.action === 'editar') {
      openMovimientoForm({ row, categorias, destinos, onSaved: cargar });
    } else if (btn.dataset.action === 'eliminar') {
      const ok = await confirmDialog({
        title: '¿Eliminar movimiento?',
        message: 'Esta acción revertirá los kilos de este movimiento en el inventario.',
        confirmText: 'Eliminar',
        danger: true,
      });
      if (!ok) return;
      try {
        await eliminarMovimiento(row.id);
        toast('Movimiento eliminado', 'success');
        cargar();
      } catch (err) {
        toastError(err);
      }
    }
  });

  await cargar();
  return { recargar: cargar };
}
