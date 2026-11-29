import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { categoriasDeGasto } from '../categorias.js';

/**
 * Rutas para presupuestos mensuales por categoría.
 */
export function presupuestosRoutes({ db }) {
  const router = Router();
  router.use(requireAuth(db));

  // Lista los presupuestos mensuales del usuario con el gasto del mes actual
  router.get('/', async (req, res, next) => {
    try {
      const [rows] = await db.query(
        `SELECT p.id_presupuesto, p.id_categoria, p.monto_limite,
                c.nombre AS categoria, c.icono, c.color_hex,
                COALESCE(SUM(g.monto), 0) AS gastado
           FROM presupuestos p
           JOIN categorias c ON c.id_categoria = p.id_categoria
           LEFT JOIN gastos g
             ON g.id_categoria = p.id_categoria
            AND g.id_usuario = p.id_usuario
            AND YEAR(g.fecha_gasto) = YEAR(CURDATE())
            AND MONTH(g.fecha_gasto) = MONTH(CURDATE())
          WHERE p.id_usuario = ? AND p.periodo = 'mensual' AND p.activo = TRUE
          GROUP BY p.id_presupuesto, p.id_categoria, p.monto_limite, c.nombre, c.icono, c.color_hex
          ORDER BY c.nombre ASC`,
        [req.user.id_usuario]
      );

      const presupuestos = rows.map((r) => {
        const limite = Number(r.monto_limite);
        const gastado = Number(r.gastado);
        const porcentaje = limite > 0 ? Math.round((gastado / limite) * 100) : 0;
        let estado = 'ok';
        if (porcentaje > 100) estado = 'superado';
        else if (porcentaje >= 80) estado = 'cercano';

        return {
          id: r.id_presupuesto,
          categoriaId: r.id_categoria,
          categoria: r.categoria,
          icono: r.icono,
          color: r.color_hex,
          limite,
          gastado,
          porcentaje,
          estado,
        };
      });

      res.json({ presupuestos });
    } catch (err) {
      next(err);
    }
  });

  // Crea o actualiza el presupuesto mensual de una categoría
  router.put('/', async (req, res, next) => {
    try {
      const categoriaId = parseInt(req.body?.categoriaId, 10);
      const montoLimite = Number(req.body?.montoLimite);

      if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
        return res.status(422).json({ message: 'Selecciona una categoría válida' });
      }
      if (!Number.isFinite(montoLimite) || montoLimite <= 0 || montoLimite > 99999999.99) {
        return res.status(422).json({ message: 'El límite debe ser mayor a 0' });
      }

      const permitidas = await categoriasDeGasto(db, req.user.id_usuario);
      if (!permitidas.some((c) => c.id === categoriaId)) {
        return res.status(404).json({ message: 'La categoría no existe' });
      }

      await db.query(
        `INSERT INTO presupuestos (id_usuario, id_categoria, monto_limite, periodo, fecha_inicio, activo)
         VALUES (?, ?, ?, 'mensual', CURDATE(), TRUE)
         ON DUPLICATE KEY UPDATE monto_limite = VALUES(monto_limite), activo = TRUE`,
        [req.user.id_usuario, categoriaId, montoLimite.toFixed(2)]
      );

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  // Elimina el presupuesto mensual de una categoría
  router.delete('/:categoriaId', async (req, res, next) => {
    try {
      const categoriaId = parseInt(req.params.categoriaId, 10);
      if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
        return res.status(422).json({ message: 'Categoría inválida' });
      }
      await db.query(
        `DELETE FROM presupuestos
          WHERE id_usuario = ? AND id_categoria = ? AND periodo = 'mensual'`,
        [req.user.id_usuario, categoriaId]
      );
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
