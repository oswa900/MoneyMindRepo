import { Router } from 'express';
import { validateGasto } from '../validators.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { categoriasDeGasto } from '../categorias.js';

const NO_EXISTE = 'El gasto ya no existe';

/** Convierte una fila de la BD en el objeto que ve la app. */
function toGasto(row) {
  return {
    id: row.id_gasto,
    descripcion: row.descripcion,
    monto: Number(row.monto),
    fecha: row.fecha_gasto,
    categoria: {
      id: row.id_categoria,
      nombre: row.categoria,
      icono: row.icono,
      color: row.color_hex,
    },
    creadoEn: row.creado_en,
    esRecurrente: Boolean(row.es_recurrente),
    ia: {
      sugeridaId: row.categoria_sugerida_ia,
      confianza: row.confianza_ia === null ? null : Number(row.confianza_ia),
      corregido: Boolean(row.fue_corregido),
    },
  };
}

const SELECT_GASTO = `
  SELECT g.id_gasto, g.descripcion, g.monto, g.fecha_gasto, g.creado_en,
         g.categoria_sugerida_ia, g.confianza_ia, g.fue_corregido, g.es_recurrente,
         c.id_categoria, c.nombre AS categoria, c.icono, c.color_hex
    FROM gastos g
    JOIN categorias c ON c.id_categoria = g.id_categoria`;

export function gastosRoutes({ db }) {
  const router = Router();
  router.use(requireAuth(db));

  const hoy = async () => {
    const [rows] = await db.query('SELECT CURDATE() AS hoy');
    return rows[0].hoy;
  };

  async function findGasto(idGasto, idUsuario) {
    const [rows] = await db.query(`${SELECT_GASTO} WHERE g.id_gasto = ? AND g.id_usuario = ?`, [
      idGasto,
      idUsuario,
    ]);
    return rows[0] ? toGasto(rows[0]) : null;
  }

  function buildGastosWhere(idUsuario, query) {
    const conditions = ['g.id_usuario = ?'];
    const params = [idUsuario];

    const q = typeof query.q === 'string' ? query.q.trim() : '';
    if (q) {
      conditions.push('LOWER(g.descripcion) LIKE ?');
      params.push(`%${q.toLowerCase()}%`);
    }

    const categoriaId = parseInt(query.categoriaId, 10);
    if (Number.isInteger(categoriaId) && categoriaId > 0) {
      conditions.push('g.id_categoria = ?');
      params.push(categoriaId);
    }

    const fechaRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (typeof query.desde === 'string' && fechaRegex.test(query.desde)) {
      conditions.push('g.fecha_gasto >= ?');
      params.push(query.desde);
    }
    if (typeof query.hasta === 'string' && fechaRegex.test(query.hasta)) {
      conditions.push('g.fecha_gasto <= ?');
      params.push(query.hasta);
    }

    return { whereSql: conditions.join(' AND '), params };
  }

  function csvCell(value) {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  // Ver: los gastos más recientes primero (soporta filtros por q, categoriaId, desde, hasta)
  router.get('/', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit ?? '10', 10) || 10, 1), 100);
      const { whereSql, params } = buildGastosWhere(req.user.id_usuario, req.query);
      const [rows] = await db.query(
        `${SELECT_GASTO} WHERE ${whereSql}
          ORDER BY g.fecha_gasto DESC, g.creado_en DESC, g.id_gasto DESC LIMIT ?`,
        [...params, limit]
      );
      const [[{ total }]] = await db.query(
        `SELECT COUNT(*) AS total FROM gastos g WHERE ${whereSql}`,
        params
      );
      res.json({ gastos: rows.map(toGasto), total });
    } catch (err) {
      next(err);
    }
  });

  // Exportar gastos filtrados a CSV
  router.get('/exportar', async (req, res, next) => {
    try {
      const { whereSql, params } = buildGastosWhere(req.user.id_usuario, req.query);
      const [rows] = await db.query(
        `${SELECT_GASTO} WHERE ${whereSql}
          ORDER BY g.fecha_gasto DESC, g.creado_en DESC, g.id_gasto DESC LIMIT 1000`,
        params
      );
      const header = ['Fecha', 'Descripción', 'Categoría', 'Monto'].join(',');
      const lines = rows.map((r) => {
        const fecha =
          r.fecha_gasto instanceof Date
            ? r.fecha_gasto.toISOString().slice(0, 10)
            : String(r.fecha_gasto).slice(0, 10);
        return [
          csvCell(fecha),
          csvCell(r.descripcion),
          csvCell(r.categoria),
          csvCell(Number(r.monto).toFixed(2)),
        ].join(',');
      });
      const csv = `\uFEFF${[header, ...lines].join('\r\n')}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="gastos.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const gasto = await findGasto(req.params.id, req.user.id_usuario);
      if (!gasto) return res.status(404).json({ message: NO_EXISTE });
      return res.json({ gasto });
    } catch (err) {
      return next(err);
    }
  });

  // Crear
  router.post('/', async (req, res, next) => {
    try {
      const { errors, data } = validateGasto(req.body, await hoy());
      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ message: Object.values(errors)[0], errors });
      }
      const permitidas = await categoriasDeGasto(db, req.user.id_usuario);
      const esPermitida = (id) => permitidas.some((c) => c.id === Number(id));
      const { idCategoria, sugerencia } = req.body ?? {};

      // Lo que la IA sugirió (si la app lo manda) se guarda siempre, aunque el usuario lo cambie
      let sugeridaId = null;
      let confianza = null;
      if (sugerencia) {
        const c = Number(sugerencia.confianza);
        if (!esPermitida(sugerencia.idCategoria) || !(c >= 0 && c <= 1)) {
          return res.status(422).json({ message: 'La categoría sugerida no es válida' });
        }
        sugeridaId = Number(sugerencia.idCategoria);
        confianza = c;
      }
      if (idCategoria !== undefined && !esPermitida(idCategoria)) {
        return res.status(422).json({ message: 'La categoría no es válida' });
      }
      // Categoría final: la que eligió el usuario, o la sugerida, o "Otros" si no hubo sugerencia
      const otros = permitidas.find((c) => c.nombre === 'Otros' && !c.personalizada);
      const final = idCategoria !== undefined ? Number(idCategoria) : (sugeridaId ?? otros.id);
      const fueCorregido = sugeridaId !== null && final !== sugeridaId;

      const esRecurrente = Boolean(req.body?.esRecurrente);
      const [result] = await db.query(
        `INSERT INTO gastos (id_usuario, id_categoria, monto, descripcion, fecha_gasto,
                             categoria_sugerida_ia, confianza_ia, fue_corregido, es_recurrente)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id_usuario,
          final,
          data.monto,
          data.descripcion,
          data.fecha,
          sugeridaId,
          confianza,
          fueCorregido,
          esRecurrente,
        ]
      );
      const gasto = await findGasto(result.insertId, req.user.id_usuario);
      return res.status(201).json({ gasto });
    } catch (err) {
      return next(err);
    }
  });

  // Editar
  router.put('/:id', async (req, res, next) => {
    try {
      if (!(await findGasto(req.params.id, req.user.id_usuario))) {
        return res.status(404).json({ message: NO_EXISTE });
      }
      const { errors, data } = validateGasto(req.body, await hoy());
      if (Object.keys(errors).length > 0) {
        return res.status(422).json({ message: Object.values(errors)[0], errors });
      }
      const esRecurrente = Boolean(req.body?.esRecurrente);
      await db.query(
        `UPDATE gastos SET descripcion = ?, monto = ?, fecha_gasto = ?, es_recurrente = ?
          WHERE id_gasto = ? AND id_usuario = ?`,
        [data.descripcion, data.monto, data.fecha, esRecurrente, req.params.id, req.user.id_usuario]
      );
      return res.json({ gasto: await findGasto(req.params.id, req.user.id_usuario) });
    } catch (err) {
      return next(err);
    }
  });

  // Duplicar un gasto (útil para gastos recurrentes / suscripciones) con fecha de hoy
  router.post('/:id/duplicar', async (req, res, next) => {
    try {
      const original = await findGasto(req.params.id, req.user.id_usuario);
      if (!original) return res.status(404).json({ message: NO_EXISTE });
      const fechaHoy = await hoy();
      const [result] = await db.query(
        `INSERT INTO gastos (id_usuario, id_categoria, monto, descripcion, fecha_gasto, es_recurrente)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          req.user.id_usuario,
          original.categoria.id,
          original.monto,
          original.descripcion,
          fechaHoy,
          original.esRecurrente,
        ]
      );
      const gasto = await findGasto(result.insertId, req.user.id_usuario);
      return res.status(201).json({ gasto });
    } catch (err) {
      return next(err);
    }
  });

  // Eliminar (la app pide confirmación antes de llamar aquí)
  router.delete('/:id', async (req, res, next) => {
    try {
      const [result] = await db.query('DELETE FROM gastos WHERE id_gasto = ? AND id_usuario = ?', [
        req.params.id,
        req.user.id_usuario,
      ]);
      if (result.affectedRows === 0) return res.status(404).json({ message: NO_EXISTE });
      return res.status(204).end();
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
