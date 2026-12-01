// =========================================================
// M5 · CAMAS DEL HUERTO Y CULTIVOS (RF-23 … RF-25)
// =========================================================
import { esc, on, setLoading } from '../../shared/utils/dom.js';
import { formatDate, formatNumber, todayISO } from '../../shared/utils/format.js';
import { isPositive } from '../../shared/utils/validators.js';
import { icon } from '../../shared/icons.js';
import { badge, loader, errorState } from '../../shared/components/ui.js';
import { renderTable } from '../../shared/components/table.js';
import { openModal } from '../../shared/components/modal.js';
import { confirmDialog } from '../../shared/components/confirm.js';
import { toast, toastError } from '../../shared/components/toast.js';
import { renderFields, readForm, validateFields, showErrors } from '../../shared/components/form.js';
import {
  TIPOS_CULTIVO,
  ESTADOS_CULTIVO,
  listarCamas,
  guardarCama,
  toggleCama,
  listarCultivos,
  guardarCultivo,
} from './huerto.service.js';

function openCamaForm({ row = null, onSaved }) {
  const fields = [
    { name: 'nombre', label: 'Nombre de la cama / parcela', type: 'text', required: true, placeholder: 'Ej. Cama A1', maxLength: 80 },
    { name: 'ubicacion', label: 'Ubicación', type: 'text', placeholder: 'Ej. Zona norte del huerto', maxLength: 120 },
    {
      name: 'area_m2',
      label: 'Área (m²)',
      type: 'number',
      min: 0.1,
      step: 0.1,
      validate: (v) => (v !== null && !isPositive(v) ? 'Debe ser mayor a 0.' : null),
    },
    { name: 'observaciones', label: 'Observaciones', type: 'textarea', full: true, rows: 2, maxLength: 300 },
  ];

  const m = openModal({
    title: row ? 'Editar cama del huerto' : 'Nueva cama del huerto',
    subtitle: 'Gestiona las parcelas disponibles para siembra (RF-23).',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, row || {})}</div></div>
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
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await guardarCama(values, row?.id || null);
      toast(row ? 'Cama actualizada' : 'Cama creada', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

function openCultivoForm({ row = null, camas = [], onSaved }) {
  const camasActivas = camas.filter((c) => c.activo || c.id === row?.cama_id);
  if (!camasActivas.length) {
    toast('Primero crea al menos una cama activa en el huerto.', 'warning');
    return;
  }

  const fields = [
    {
      name: 'cama_id',
      label: 'Cama del huerto',
      type: 'select',
      required: true,
      options: camasActivas.map((c) => ({ value: c.id, label: c.nombre })),
    },
    {
      name: 'tipo',
      label: 'Tipo',
      type: 'select',
      required: true,
      options: TIPOS_CULTIVO,
    },
    { name: 'especie', label: 'Especie / cultivo', type: 'text', required: true, placeholder: 'Ej. Tomate chonto, Lechuga', maxLength: 80 },
    { name: 'fecha_siembra', label: 'Fecha de siembra', type: 'date', required: true, default: todayISO() },
    {
      name: 'cosecha_estimada',
      label: 'Cosecha estimada',
      type: 'date',
      validate: (v, vals) => (v && vals.fecha_siembra && v < vals.fecha_siembra ? 'No puede ser anterior a la siembra.' : null),
    },
    {
      name: 'estado',
      label: 'Estado del cultivo',
      type: 'select',
      required: true,
      default: 'sembrado',
      options: Object.entries(ESTADOS_CULTIVO).map(([value, info]) => ({ value, label: info.label })),
    },
    {
      name: 'cosecha_real',
      label: 'Fecha de cosecha real',
      type: 'date',
      validate: (v, vals) => (v && vals.fecha_siembra && v < vals.fecha_siembra ? 'No puede ser anterior a la siembra.' : null),
    },
    {
      name: 'cantidad_cosechada',
      label: 'Cantidad cosechada (kg)',
      type: 'number',
      min: 0,
      step: 0.1,
    },
    { name: 'observaciones', label: 'Observaciones', type: 'textarea', full: true, rows: 2, maxLength: 300 },
  ];

  const m = openModal({
    title: row ? `Editar cultivo: ${row.especie}` : 'Registrar cultivo',
    subtitle: 'Siembra, seguimiento de estado y cosecha real (RF-24, RF-25).',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, row || { fecha_siembra: todayISO(), estado: 'sembrado' })}</div></div>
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
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await guardarCultivo(values, row?.id || null);
      toast(row ? 'Cultivo actualizado' : 'Cultivo registrado', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

export async function mountHuerto(container, { ctx }) {
  const canGestionar = ctx.can('huerto.gestionar');
  const canRegistrar = ctx.can('huerto.registrar');   // RF-24/25: docentes y estudiantes registran cultivos
  const filtros = { camaId: '', estado: '' };
  let camas = [];
  let cultivos = [];

  container.innerHTML = `
    <div class="hu-stack">
      <section class="card card--flush">
        <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
          <div>
            <h2 class="card__title">Cultivos del huerto</h2>
            <p class="card__subtitle">Seguimiento de siembras, estados y cosecha real (RF-24, RF-25).</p>
          </div>
          ${canRegistrar ? `<button class="btn btn--primary" data-action="nuevo-cultivo">${icon('plus', 16)}Registrar cultivo</button>` : ''}
        </div>
        <div class="toolbar" style="padding:0 20px 16px">
          <div class="field">
            <select class="input input--sm" data-filtro="camaId" aria-label="Filtrar por cama">
              <option value="">Todas las camas</option>
            </select>
          </div>
          <div class="field">
            <select class="input input--sm" data-filtro="estado" aria-label="Filtrar por estado">
              <option value="">Todos los estados</option>
              ${Object.entries(ESTADOS_CULTIVO).map(([v, info]) => `<option value="${v}">${info.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div data-slot="cultivos">${loader()}</div>
      </section>

      <section class="card card--flush">
        <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
          <div>
            <h2 class="card__title">Camas o parcelas del huerto</h2>
            <p class="card__subtitle">Espacios disponibles para sembrar y aplicar compost (RF-23).</p>
          </div>
          ${canGestionar ? `<button class="btn btn--outline" data-action="nueva-cama">${icon('plus', 16)}Nueva cama</button>` : ''}
        </div>
        <div data-slot="camas">${loader()}</div>
      </section>
    </div>`;

  const cultivosSlot = container.querySelector('[data-slot="cultivos"]');
  const camasSlot = container.querySelector('[data-slot="camas"]');
  const camaSelect = container.querySelector('[data-filtro="camaId"]');

  async function cargarCultivos() {
    cultivosSlot.innerHTML = loader();
    try {
      cultivos = await listarCultivos(filtros);
      const tipoLabel = (t) => TIPOS_CULTIVO.find((x) => x.value === t)?.label || t;
      const cols = [
        { label: 'Especie', render: (r) => `<strong>${esc(r.especie)}</strong>` },
        { label: 'Tipo', render: (r) => esc(tipoLabel(r.tipo)) },
        { label: 'Cama', render: (r) => esc(r.cama?.nombre || '—') },
        { label: 'Siembra', render: (r) => formatDate(r.fecha_siembra) },
        { label: 'Cosecha est.', render: (r) => formatDate(r.cosecha_estimada) },
        {
          label: 'Cosecha real',
          render: (r) =>
            r.cosecha_real || r.cantidad_cosechada !== null
              ? `${formatDate(r.cosecha_real)} ${r.cantidad_cosechada !== null ? `(${formatNumber(r.cantidad_cosechada)} kg)` : ''}`
              : '—',
        },
        {
          label: 'Estado',
          render: (r) => {
            const st = ESTADOS_CULTIVO[r.estado] || { label: r.estado, tone: 'neutral' };
            return badge(st.label, st.tone);
          },
        },
      ];
      if (canRegistrar) {
        cols.push({
          label: '',
          className: 'col-actions',
          render: (r) => `<button class="icon-btn icon-btn--sm icon-btn--plain" data-action="editar-cultivo" data-id="${r.id}" title="Editar / registrar cosecha">${icon('edit', 15)}</button>`,
        });
      }
      cultivosSlot.innerHTML = renderTable({
        columns: cols,
        rows: cultivos,
        empty: { icon: 'sprout', title: 'Sin cultivos registrados', text: canRegistrar ? 'Registra el primer cultivo del huerto.' : '' },
      });
    } catch (err) {
      cultivosSlot.innerHTML = errorState(err);
    }
  }

  async function cargarTodo() {
    try {
      camas = await listarCamas();
      const prev = filtros.camaId;
      camaSelect.innerHTML = `<option value="">Todas las camas</option>` +
        camas.map((c) => `<option value="${esc(c.id)}" ${c.id === prev ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('');

      const camasCols = [
        { label: 'Nombre', key: 'nombre' },
        { label: 'Ubicación', render: (r) => esc(r.ubicacion || '—') },
        { label: 'Área', align: 'right', render: (r) => (r.area_m2 ? `${formatNumber(r.area_m2)} m²` : '—') },
        { label: 'Estado', render: (r) => (r.activo ? badge('Activa', 'success') : badge('Inactiva', 'neutral')) },
      ];
      if (canGestionar) {
        camasCols.push({
          label: '',
          className: 'col-actions',
          render: (r) => `<div class="row" style="justify-content:flex-end;gap:4px">
            <button class="icon-btn icon-btn--sm icon-btn--plain" data-action="editar-cama" data-id="${r.id}" title="Editar">${icon('edit', 15)}</button>
            <button class="icon-btn icon-btn--sm icon-btn--plain" data-action="toggle-cama" data-id="${r.id}" title="${r.activo ? 'Inactivar' : 'Activar'}">${icon('power', 15)}</button>
          </div>`,
        });
      }
      camasSlot.innerHTML = renderTable({
        columns: camasCols,
        rows: camas,
        rowClass: (r) => (!r.activo ? 'is-muted' : ''),
        empty: { icon: 'map-pin', title: 'Aún no hay camas en el huerto', text: canGestionar ? 'Crea la primera cama para empezar a sembrar.' : '' },
      });

      await cargarCultivos();
    } catch (err) {
      camasSlot.innerHTML = errorState(err);
    }
  }

  container.querySelector('[data-action="nuevo-cultivo"]')?.addEventListener('click', () => {
    openCultivoForm({ camas, onSaved: cargarTodo });
  });
  container.querySelector('[data-action="nueva-cama"]')?.addEventListener('click', () => {
    openCamaForm({ onSaved: cargarTodo });
  });

  container.querySelectorAll('[data-filtro]').forEach((el) => {
    el.addEventListener('change', () => {
      filtros[el.dataset.filtro] = el.value;
      cargarCultivos();
    });
  });

  on(cultivosSlot, 'click', '[data-action="editar-cultivo"]', (e, btn) => {
    const row = cultivos.find((r) => r.id === btn.dataset.id);
    if (row) openCultivoForm({ row, camas, onSaved: cargarCultivos });
  });

  on(camasSlot, 'click', '[data-action]', async (e, btn) => {
    const row = camas.find((r) => r.id === btn.dataset.id);
    if (!row) return;
    if (btn.dataset.action === 'editar-cama') {
      openCamaForm({ row, onSaved: cargarTodo });
    } else if (btn.dataset.action === 'toggle-cama') {
      const activar = !row.activo;
      if (!activar) {
        const ok = await confirmDialog({
          title: `¿Inactivar cama "${row.nombre}"?`,
          message: 'No aparecerá para nuevos cultivos ni aplicaciones, pero se conserva su historial.',
          confirmText: 'Inactivar',
          danger: true,
        });
        if (!ok) return;
      }
      try {
        await toggleCama(row.id, activar);
        toast(activar ? 'Cama activada' : 'Cama inactivada', 'success');
        cargarTodo();
      } catch (err) {
        toastError(err);
      }
    }
  });

  await cargarTodo();
  return { recargar: cargarTodo };
}
