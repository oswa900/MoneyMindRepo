import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatDate, formatMoney } from '../lib/format.js';
import { useAuth } from '../auth.jsx';
import BottomNav from '../components/BottomNav.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Hero from '../components/Hero.jsx';
import {
  ArrowRightIcon,
  CategoryIcon,
  LogoutIcon,
  PencilIcon,
  TrashIcon,
} from '../components/icons.jsx';

// Gastos: últimos gastos con búsqueda, filtro por categoría y exportación CSV.
export default function Dashboard() {
  const { user, endSession } = useAuth();
  const navigate = useNavigate();
  const [gastos, setGastos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [q, setQ] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const hasFilters = Boolean(q.trim() || categoriaId || desde || hasta);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '25' });
      if (q.trim()) params.set('q', q.trim());
      if (categoriaId) params.set('categoriaId', categoriaId);
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      const { gastos: latest } = await api(`/gastos?${params.toString()}`);
      setGastos(latest);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, categoriaId, desde, hasta]);

  useEffect(() => {
    api('/categorias')
      .then(({ categorias: list }) => setCategorias(list || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleExport() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (categoriaId) params.set('categoriaId', categoriaId);
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      const base = import.meta.env.VITE_API_URL || '/api';
      const token = localStorage.getItem('token');
      const res = await fetch(`${base}/gastos/exportar?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('No se pudo exportar el archivo');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gastos.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await api(`/gastos/${toDelete.id}`, { method: 'DELETE' });
    } catch (err) {
      if (err.status !== 404) setError(err.message); // 404: ya no existía, solo se refresca
    }
    setToDelete(null);
    setDeleting(false);
    load();
  }

  async function handleDuplicate(gasto) {
    try {
      await api(`/gastos/${gasto.id}/duplicar`, { method: 'POST' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function handleLogout() {
    endSession();
    navigate('/login');
  }

  return (
    <main className="phone with-nav">
      <Hero
        illustration="receipt"
        title="Gastos"
        tagline={`Hola, ${user?.nombre?.split(' ')[0]}. Mantén el control de tus gastos.`}
        action={
          <button
            className="hero-icon"
            type="button"
            onClick={handleLogout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogoutIcon />
          </button>
        }
      />

      <section className="screen-body list-body">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {loading && <p className="subtitle">Cargando…</p>}

        {(gastos.length > 0 || hasFilters) && (
          <div className="gasto-filters">
            <input
              type="search"
              className="filter-input"
              placeholder="Buscar por descripción…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Buscar gastos por descripción"
            />
            <select
              className="filter-select"
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
              aria-label="Filtrar por categoría"
            >
              <option value="">Todas las categorías</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            <input
              type="date"
              className="filter-date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              aria-label="Fecha desde"
              title="Desde"
            />
            <input
              type="date"
              className="filter-date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              aria-label="Fecha hasta"
              title="Hasta"
            />
            {hasFilters && (
              <button
                type="button"
                className="filter-clear"
                onClick={() => {
                  setQ('');
                  setCategoriaId('');
                  setDesde('');
                  setHasta('');
                }}
              >
                Limpiar
              </button>
            )}
          </div>
        )}

        {!loading && gastos.length === 0 && !error && !hasFilters && (
          <div className="empty">
            <div className="empty-art">
              <Hero.Receipt />
            </div>
            <h2>Aún no tienes gastos, registra el primero.</h2>
            <p className="subtitle">
              Comienza a registrar tus gastos para llevar un mejor control de tus finanzas.
            </p>
            <Link className="btn" to="/gastos/nuevo">
              Nuevo gasto <ArrowRightIcon size={18} />
            </Link>
          </div>
        )}

        {!loading && gastos.length === 0 && !error && hasFilters && (
          <div className="empty">
            <h2>Sin resultados</h2>
            <p className="subtitle">No encontramos gastos con esos filtros.</p>
          </div>
        )}

        {gastos.length > 0 && (
          <div className="list-header">
            <h2 className="list-title">Recientes</h2>
            <button
              type="button"
              className="btn-export"
              onClick={handleExport}
              disabled={exporting}
            >
              {exporting ? 'Exportando…' : 'Exportar CSV'}
            </button>
          </div>
        )}
        <ul className="gasto-list">
          {gastos.map((gasto) => (
            <li className="gasto" key={gasto.id}>
              <span
                className="gasto-icon"
                style={{ background: `${gasto.categoria.color}26`, color: gasto.categoria.color }}
              >
                <CategoryIcon name={gasto.categoria.icono} size={22} />
              </span>
              <div className="gasto-info">
                <strong>
                  {gasto.descripcion}
                  {gasto.esRecurrente && <span className="badge-recurrente">Mensual</span>}
                </strong>
                <span>{gasto.categoria.nombre}</span>
                <span>{formatDate(gasto.fecha)}</span>
              </div>
              <div className="gasto-right">
                <span className="gasto-monto">- {formatMoney(gasto.monto, user?.moneda)}</span>
                <div className="gasto-actions">
                  {gasto.esRecurrente && (
                    <button
                      className="btn-repeat"
                      type="button"
                      onClick={() => handleDuplicate(gasto)}
                      title="Registrar de nuevo hoy"
                    >
                      Repetir
                    </button>
                  )}
                  <Link
                    className="icon-btn"
                    to={`/gastos/${gasto.id}/editar`}
                    aria-label={`Editar ${gasto.descripcion}`}
                  >
                    <PencilIcon size={16} />
                  </Link>
                  <button
                    className="icon-btn danger"
                    type="button"
                    onClick={() => setToDelete(gasto)}
                    aria-label={`Eliminar ${gasto.descripcion}`}
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <BottomNav active="gastos" />

      {toDelete && (
        <ConfirmDialog
          title="¿Eliminar este gasto?"
          message={`"${toDelete.descripcion}" por ${formatMoney(toDelete.monto, user?.moneda)} se eliminará de tu registro.`}
          confirmLabel="Eliminar"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </main>
  );
}
