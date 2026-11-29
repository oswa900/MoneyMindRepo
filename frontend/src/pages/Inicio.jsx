import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatDate, formatMoney, monthName } from '../lib/format.js';
import { useAuth } from '../auth.jsx';
import BottomNav from '../components/BottomNav.jsx';
import Hero from '../components/Hero.jsx';
import { ArrowRightIcon, CategoryIcon, LogoutIcon } from '../components/icons.jsx';

// Inicio (HU06): gasto total del mes actual y su desglose por categoría, de mayor a menor.
export default function Inicio() {
  const { user, endSession } = useAuth();
  const navigate = useNavigate();
  const [resumen, setResumen] = useState(null);
  const [presupuestos, setPresupuestos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [presCatId, setPresCatId] = useState('');
  const [presMonto, setPresMonto] = useState('');
  const [nuevaCat, setNuevaCat] = useState('');
  const [accionError, setAccionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [resData, presData, catData] = await Promise.all([
        api('/resumen/mes'),
        api('/presupuestos').catch(() => ({ presupuestos: [] })),
        api('/categorias').catch(() => ({ categorias: [] })),
      ]);
      setResumen(resData);
      setPresupuestos(presData.presupuestos || []);
      setCategorias(catData.categorias || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleSavePresupuesto(e) {
    e.preventDefault();
    setAccionError('');
    try {
      await api('/presupuestos', {
        method: 'PUT',
        body: { categoriaId: Number(presCatId), montoLimite: Number(presMonto) },
      });
      setPresCatId('');
      setPresMonto('');
      load();
    } catch (err) {
      setAccionError(err.message);
    }
  }

  async function handleDeletePresupuesto(categoriaId) {
    setAccionError('');
    try {
      await api(`/presupuestos/${categoriaId}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setAccionError(err.message);
    }
  }

  async function handleCreateCategoria(e) {
    e.preventDefault();
    setAccionError('');
    try {
      await api('/categorias', { method: 'POST', body: { nombre: nuevaCat } });
      setNuevaCat('');
      load();
    } catch (err) {
      setAccionError(err.message);
    }
  }

  async function handleDeleteCategoria(id) {
    setAccionError('');
    try {
      await api(`/categorias/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setAccionError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [load]);

  function handleLogout() {
    endSession();
    navigate('/login');
  }

  const guardado = Boolean(useLocation().state?.guardado); // viene de guardar un gasto
  const sinGastos = resumen && resumen.categorias.length === 0;

  return (
    <main className="phone with-nav">
      <Hero
        illustration="chart"
        title="Inicio"
        tagline={`Hola, ${user?.nombre?.split(' ')[0]}. Este es tu mes.`}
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
        {guardado && (
          <p className="aviso-guardado" role="status">
            Gasto guardado
          </p>
        )}
        {error && (
          <div role="alert">
            <p className="form-error">No pudimos cargar tu resumen. Intenta de nuevo.</p>
            <button className="btn outline" type="button" onClick={load}>
              Reintentar
            </button>
          </div>
        )}
        {loading && !resumen && <p className="subtitle">Cargando…</p>}

        {resumen && (
          <>
            <div className="resumen-total">
              <span className="resumen-label">Gastaste en {monthName(resumen.mes)}</span>
              <strong className="resumen-monto">{formatMoney(resumen.total, user?.moneda)}</strong>
              <span className="resumen-rango">
                {user?.moneda ?? 'MXN'} · 1 al {formatDate(resumen.hasta)}
              </span>
              <Link className="resumen-enlace" to="/reportes">
                Comparar con {monthName(resumen.mes, -1)} ›
              </Link>
            </div>

            {sinGastos && (
              <div className="empty">
                <h2>Aún no hay gastos este mes</h2>
                <p className="subtitle">
                  Registra tu primer gasto para ver el desglose por categoría.
                </p>
                <Link className="btn" to="/gastos/nuevo">
                  Registrar gasto <ArrowRightIcon size={18} />
                </Link>
              </div>
            )}

            {!sinGastos && (
              <>
                <h2 className="list-title">Por categoría</h2>
                <ul className="desglose">
                  {resumen.categorias.map((cat) => (
                    <li className="desglose-fila" key={cat.id}>
                      <span
                        className="desglose-icon"
                        style={{ background: `${cat.color}26`, color: cat.color }}
                      >
                        <CategoryIcon name={cat.icono} size={20} />
                      </span>
                      <div className="desglose-info">
                        <div className="desglose-linea">
                          <strong>{cat.nombre}</strong>
                          <span className="desglose-monto">
                            {formatMoney(cat.total, user?.moneda)}
                          </span>
                        </div>
                        <div className="desglose-linea">
                          <span className="desglose-barra" aria-hidden="true">
                            <i style={{ width: `${cat.porcentaje}%`, background: cat.color }} />
                          </span>
                          <span className="desglose-pct">{cat.porcentaje} %</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="panel-extra">
              <h2 className="list-title">Presupuestos del mes</h2>
              {accionError && (
                <p className="form-error" role="alert">
                  {accionError}
                </p>
              )}
              {presupuestos.length > 0 && (
                <ul className="presupuestos-list">
                  {presupuestos.map((p) => (
                    <li className="presupuesto-item" key={p.id}>
                      <div className="desglose-linea">
                        <strong>
                          {p.categoria}
                          {p.estado === 'cercano' && (
                            <span className="alerta-badge cercano">Cerca del límite</span>
                          )}
                          {p.estado === 'superado' && (
                            <span className="alerta-badge superado">Límite superado</span>
                          )}
                        </strong>
                        <button
                          type="button"
                          className="btn-link-danger"
                          onClick={() => handleDeletePresupuesto(p.categoriaId)}
                        >
                          Quitar
                        </button>
                      </div>
                      <div className="desglose-linea">
                        <span className="desglose-barra" aria-hidden="true">
                          <i
                            className={`barra-${p.estado}`}
                            style={{ width: `${Math.min(p.porcentaje, 100)}%` }}
                          />
                        </span>
                        <span className="desglose-pct">{p.porcentaje} %</span>
                      </div>
                      <span className="presupuesto-sub">
                        {formatMoney(p.gastado, user?.moneda)} de{' '}
                        {formatMoney(p.limite, user?.moneda)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <form className="mini-form" onSubmit={handleSavePresupuesto}>
                <select
                  className="filter-select"
                  value={presCatId}
                  onChange={(e) => setPresCatId(e.target.value)}
                  required
                  aria-label="Categoría para presupuesto"
                >
                  <option value="">Categoría…</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  className="filter-input"
                  placeholder="Límite mensual"
                  value={presMonto}
                  onChange={(e) => setPresMonto(e.target.value)}
                  required
                />
                <button type="submit" className="btn-mini">
                  Guardar
                </button>
              </form>
            </div>

            <div className="panel-extra">
              <h2 className="list-title">Mis categorías</h2>
              <form className="mini-form" onSubmit={handleCreateCategoria}>
                <input
                  type="text"
                  className="filter-input"
                  placeholder="Nueva categoría…"
                  value={nuevaCat}
                  onChange={(e) => setNuevaCat(e.target.value)}
                  maxLength={60}
                  required
                />
                <button type="submit" className="btn-mini">
                  Crear
                </button>
              </form>
              {categorias.some((c) => c.personalizada) && (
                <ul className="cat-custom-list">
                  {categorias
                    .filter((c) => c.personalizada)
                    .map((c) => (
                      <li className="cat-custom-chip" key={c.id}>
                        <span>{c.nombre}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategoria(c.id)}
                          aria-label={`Eliminar ${c.nombre}`}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </>
        )}
      </section>

      <BottomNav active="inicio" />
    </main>
  );
}
