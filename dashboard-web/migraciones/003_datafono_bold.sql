-- =====================================================================
-- Farmacia Glosar · Migracion 003: ventas del datafono (Bold)
--
-- La corre scripts/migrar.js dentro de UNA transaccion (sin BEGIN/COMMIT
-- aqui). Es idempotente.
--
-- De donde salen los datos: los scripts de Python (procesar_pagos.py,
-- escuchar_pagos.py, reconciliar.py) leen dos clases de correo de
-- no-responder@bold.co:
--
--   * El comprobante de cada venta ("Compra por $X en Glosar", a veces sin
--     asunto). Va a `ventas_tarjeta`, una fila por venta.
--   * El cierre de turno ("¡Tienes un nuevo cierre de ventas!"). Va a
--     `cierres_bold`, una fila por turno.
--
-- Por que se guardan los dos: Bold NO manda todos los comprobantes. Desde
-- julio de 2026 conto 742 ventas y llegaron ~700 comprobantes, y algunos
-- llegan dias tarde. El cierre de turno si cuadra siempre, asi que el total
-- del dia sale de ahi; los comprobantes son el detalle (hora, tarjeta) y
-- cubren lo que se vende despues del ultimo cierre (el turno abierto de hoy).
--
-- La tarjeta del cierre de caja deja de escribirse a mano: sale sola de Bold.
-- Gloria todavia puede corregirla; en ese caso `cierres_caja.tarjeta_editada`
-- queda en true y se respeta lo que ella escribio.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Una fila por venta con tarjeta.
--    `id_bold` ("ID de transaccion Bold") es el UNIQUE que evita duplicados,
--    igual que numero_transaccion en `transacciones`.
--    `fecha_hora` viene del comprobante y ya esta en hora de Bogota.
--    De la tarjeta solo se guardan los 4 ultimos digitos.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ventas_tarjeta (
  id            SERIAL PRIMARY KEY,
  id_bold       TEXT        NOT NULL UNIQUE,
  monto         BIGINT      NOT NULL CHECK (monto >= 0),
  propina       BIGINT      NOT NULL DEFAULT 0 CHECK (propina >= 0),
  estado        TEXT        NOT NULL,                 -- 'Aprobada' | 'Anulada'
  fecha_hora    TIMESTAMP   NOT NULL,
  terminal      TEXT,
  autorizacion  TEXT,
  ultimos4      TEXT        CHECK (ultimos4 IS NULL OR ultimos4 ~ '^[0-9]{4}$'),
  descripcion   TEXT,                                 -- "Mastercard débito"
  franquicia    TEXT,                                 -- tal cual: "Debit Mastercard"
  tipo_cuenta   TEXT,                                 -- "Ahorros", "Crédito"
  captura       TEXT,                                 -- "Sin contacto"
  cuotas        SMALLINT,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ventas_tarjeta_fecha_hora ON ventas_tarjeta (fecha_hora);

-- ---------------------------------------------------------------------
-- 2. Una fila por cierre de turno de Bold.
--    Bold a veces manda el mismo cierre dos veces: el UNIQUE (desde, hasta)
--    lo deja entrar una sola vez. `fecha` es el dia del `desde`.
--    valor = ventas exitosas - anulaciones (el "Valor de tu cierre").
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cierres_bold (
  id                    SERIAL PRIMARY KEY,
  fecha                 DATE        NOT NULL,
  desde                 TIMESTAMP   NOT NULL,
  hasta                 TIMESTAMP   NOT NULL,
  valor                 BIGINT      NOT NULL CHECK (valor >= 0),
  ventas_total          BIGINT      NOT NULL CHECK (ventas_total >= 0),
  ventas_cantidad       INTEGER     NOT NULL CHECK (ventas_cantidad >= 0),
  anulaciones_total     BIGINT      NOT NULL DEFAULT 0 CHECK (anulaciones_total >= 0),
  anulaciones_cantidad  INTEGER     NOT NULL DEFAULT 0 CHECK (anulaciones_cantidad >= 0),
  creado_en             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (desde, hasta)
);
CREATE INDEX IF NOT EXISTS idx_cierres_bold_fecha ON cierres_bold (fecha);

-- ---------------------------------------------------------------------
-- 3. La tarjeta del cierre de caja: automatica salvo que Gloria la corrija.
-- ---------------------------------------------------------------------
ALTER TABLE cierres_caja
  ADD COLUMN IF NOT EXISTS tarjeta_editada BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------
-- 4. El datafono por dia. Es la UNICA fuente del total de tarjeta.
--
--    total = cierres de turno de Bold del dia
--          + comprobantes que llegaron DESPUES del ultimo cierre de ese dia
--            (el turno que sigue abierto; un minuto de margen porque el
--            "hasta" de Bold viene sin segundos)
--    Si el dia todavia no tiene cierre de Bold, es la suma de comprobantes.
--
--    `faltan` = ventas que Bold conto y cuyo comprobante no llego. Es solo
--    un aviso: el total ya las incluye.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_tarjeta_diaria AS
WITH comp AS (
  SELECT fecha_hora::date AS fecha,
         SUM(monto)::bigint AS total,
         COUNT(*)::int      AS cantidad
    FROM ventas_tarjeta
   WHERE estado = 'Aprobada'
   GROUP BY 1
),
cb AS (
  SELECT fecha,
         SUM(valor)::bigint           AS total,
         SUM(ventas_cantidad)::int    AS cantidad,
         MAX(hasta)                   AS hasta
    FROM cierres_bold
   GROUP BY fecha
),
despues AS (
  SELECT cb.fecha,
         SUM(v.monto)::bigint AS total,
         COUNT(*)::int        AS cantidad
    FROM cb
    JOIN ventas_tarjeta v
      ON v.estado = 'Aprobada'
     AND v.fecha_hora >= cb.hasta + interval '1 minute'
     AND v.fecha_hora <  cb.fecha + 1
   GROUP BY cb.fecha
)
SELECT
  COALESCE(cb.fecha, comp.fecha)                                        AS fecha,
  (CASE WHEN cb.fecha IS NULL THEN comp.total
        ELSE cb.total + COALESCE(d.total, 0) END)::bigint               AS total,
  (CASE WHEN cb.fecha IS NULL THEN comp.cantidad
        ELSE cb.cantidad + COALESCE(d.cantidad, 0) END)::int            AS cantidad,
  COALESCE(comp.total, 0)::bigint                                       AS comprobantes_total,
  COALESCE(comp.cantidad, 0)::int                                       AS comprobantes,
  (cb.fecha IS NOT NULL)                                                AS con_cierre_bold,
  GREATEST(0, CASE WHEN cb.fecha IS NULL THEN 0
                   ELSE cb.cantidad + COALESCE(d.cantidad, 0) - COALESCE(comp.cantidad, 0) END)::int AS faltan
FROM cb
FULL JOIN comp ON comp.fecha = cb.fecha
LEFT JOIN despues d ON d.fecha = cb.fecha;

-- ---------------------------------------------------------------------
-- 5. Ventas por dia, ahora con la tarjeta automatica.
--    Misma vista de la migracion 001 (mismas columnas, mismo orden), con dos
--    cambios:
--      * los dias con ventas de datafono tambien aparecen, aunque no tengan
--        Bre-B ni cierre;
--      * tarjeta_total = lo que Gloria escribio si lo corrigio a mano; si no,
--        lo de Bold; y si Bold no tiene nada ese dia, lo que quedo guardado.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_ventas_diarias AS
WITH breb_vivo AS (
  SELECT fecha_hora::date    AS fecha,
         SUM(monto)::BIGINT  AS breb_total,
         COUNT(*)::INT       AS breb_cantidad
  FROM transacciones
  WHERE estado = 'Aprobada'
  GROUP BY 1
),
eg AS (
  SELECT cierre_id,
         SUM(monto)                                        ::BIGINT AS egresos_total,
         SUM(monto) FILTER (WHERE medio = 'efectivo')      ::BIGINT AS egresos_efectivo,
         SUM(monto) FILTER (WHERE medio = 'transferencia') ::BIGINT AS egresos_transferencia
  FROM egresos
  GROUP BY cierre_id
),
dias AS (
  SELECT fecha FROM breb_vivo
  UNION
  SELECT fecha FROM cierres_caja
  UNION
  SELECT fecha FROM v_tarjeta_diaria
),
base AS (
  SELECT
    d.fecha,
    c.id                                   AS cierre_id,
    c.version,
    c.breb_total                           AS breb_al_cerrar,
    COALESCE(b.breb_total, 0)              AS breb_total,
    COALESCE(b.breb_cantidad, 0)           AS breb_cantidad,
    (CASE WHEN c.tarjeta_editada THEN c.tarjeta_total
          ELSE COALESCE(t.total, c.tarjeta_total, 0) END)::BIGINT AS tarjeta_total,
    COALESCE(c.base_inicial, 0)            AS base_inicial,
    COALESCE(c.efectivo_contado, 0)        AS efectivo_contado,
    COALESCE(e.egresos_total, 0)           AS egresos_total,
    COALESCE(e.egresos_efectivo, 0)        AS egresos_efectivo,
    COALESCE(e.egresos_transferencia, 0)   AS egresos_transferencia,
    c.actualizado_en
  FROM dias d
  LEFT JOIN breb_vivo        b ON b.fecha = d.fecha
  LEFT JOIN cierres_caja     c ON c.fecha = d.fecha
  LEFT JOIN eg               e ON e.cierre_id = c.id
  LEFT JOIN v_tarjeta_diaria t ON t.fecha = d.fecha
),
calc AS (
  SELECT
    base.*,
    CASE WHEN cierre_id IS NULL THEN 0
         ELSE GREATEST(0, efectivo_contado - base_inicial + egresos_efectivo)
    END::BIGINT AS efectivo_venta
  FROM base
)
SELECT
  fecha,
  (cierre_id IS NOT NULL)                              AS cerrado,
  COALESCE(version, 0) > 1                             AS editado,
  breb_total,
  breb_cantidad,
  breb_al_cerrar,
  tarjeta_total,
  base_inicial,
  efectivo_contado,
  egresos_total,
  egresos_efectivo,
  egresos_transferencia,
  efectivo_venta,
  (breb_total + tarjeta_total + efectivo_venta)::BIGINT                 AS ventas_total,
  (breb_total + tarjeta_total + efectivo_venta - egresos_total)::BIGINT AS neto,
  actualizado_en
FROM calc;

-- ---------------------------------------------------------------------
-- 6. Todos los pagos en una sola lista: Bre-B (transacciones) y datafono
--    (ventas_tarjeta). La usan Pagos y el Resumen.
--    El id del datafono va en negativo para que nunca choque con el de un
--    pago Bre-B: la lista pagina por (fecha_hora, id).
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_pagos AS
SELECT id,
       'breb'::text        AS origen,
       numero_transaccion,
       monto,
       estado,
       fecha_hora,
       pagador,
       banco,
       referencia,
       NULL::jsonb         AS tarjeta
  FROM transacciones
UNION ALL
SELECT -id,
       'datafono'::text,
       id_bold,
       monto,
       estado,
       fecha_hora,
       concat_ws(' ', COALESCE(descripcion, 'Tarjeta'),
                 CASE WHEN ultimos4 IS NOT NULL THEN '···' || ultimos4 END),
       'Datáfono'::text,
       autorizacion,
       jsonb_build_object(
         'terminal', terminal,
         'autorizacion', autorizacion,
         'ultimos4', ultimos4,
         'descripcion', descripcion,
         'tipoCuenta', tipo_cuenta,
         'captura', captura,
         'cuotas', cuotas
       )
  FROM ventas_tarjeta;
