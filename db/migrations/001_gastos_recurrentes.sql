-- Agrega soporte para gastos recurrentes / suscripciones
ALTER TABLE gastos
  ADD COLUMN es_recurrente BOOLEAN NOT NULL DEFAULT FALSE AFTER fue_corregido;
