-- =====================================================================
-- FarmaGestor: completar los datos de prueba
--
-- Va DESPUÉS de productos-prueba.sql (los 132 productos de prueba).
-- Llena lo que esos productos no traían y agrega datos nuevos:
--   1. Costo de cada producto (lo que le pagas al proveedor).
--   2. Caducidades con su número de lote. Incluye algunos casos para
--      probar avisos: 1 lote ya caducado y 5 que caducan pronto.
--   3. Dónde está cada producto (estante, nivel y espacio).
--   4. 5 proveedores con su agente, días de visita, RFC y dirección.
--   5. 2 pedidos "por llegar" con productos que están en su mínimo,
--      para probar Recibir pedido.
--   6. 6 pacientes para el consultorio.
--
-- Cómo usarlo en Neon: abre el SQL Editor de tu proyecto, pega todo
-- y dale Run.
--
-- Se guarda en la farmacia del gerente con usuario 'gerente'. Si tu
-- gerente es otro, cámbialo en las DOS partes donde dice 'gerente'
-- entre comillas (una al principio y otra al final). Sirve su usuario
-- (con el que entra a la app) o su nombre.
--
-- Solo toca los productos de prueba (código que empieza con 2750000) y
-- nunca cambia lo que ya tenga datos: si un producto ya tiene costo,
-- ubicación o caducidades, se deja como está. Se puede correr varias
-- veces sin que se dupliquen las cosas.
--
-- Los proveedores y pacientes van sin teléfono a propósito: si pones uno
-- inventado, al probar "Mandar por WhatsApp" le podría llegar el mensaje
-- a una persona real. Para probarlo, ponle a un proveedor tu número.
-- =====================================================================
DO $$
DECLARE
  usuario_gerente CONSTANT text := 'gerente';  -- <== 1 de 2: usuario (o nombre) de tu gerente

  v_farmacia uuid;
  v_gerente uuid;
  v_hoy date := (now() AT TIME ZONE 'America/Mexico_City')::date;
  v_folio integer;
  v_pedido uuid;
  v_proveedor uuid;
  r record;
  n integer;
  h integer;
  primero integer;
  resto integer;

  -- Para probar avisos de Por caducar: código y en cuántos meses caduca (0 = a fin de este mes).
  pronto CONSTANT jsonb := '{"2750000000538": 0, "2750000000040": 1, "2750000001184": 1, "2750000000255": 2, "2750000000552": 3}';
  -- Para probar lo caducado: 2 piezas de Visine caducaron el mes pasado.
  caducado CONSTANT text := '2750000001146';
  -- No llevan caducidad: algodón, venda elástica, cubrebocas y pañales.
  sin_caducidad CONSTANT text[] := ARRAY['2750000001177', '2750000001207', '2750000001221', '2750000001252'];
BEGIN
  -- Primero por usuario; si no hay, por nombre (el que empiece así).
  SELECT farmacia_id, id INTO v_farmacia, v_gerente
  FROM usuarios
  WHERE usuario = lower(usuario_gerente) AND rol = 'GERENTE'
  LIMIT 1;
  IF v_farmacia IS NULL THEN
    SELECT count(*) INTO n FROM usuarios WHERE rol = 'GERENTE' AND lower(nombre) LIKE lower(usuario_gerente) || '%';
    IF n > 1 THEN
      RAISE EXCEPTION 'Hay % gerentes cuyo nombre empieza con "%". Escribe su usuario (con el que entra a la app).', n, usuario_gerente;
    END IF;
    SELECT farmacia_id, id INTO v_farmacia, v_gerente
    FROM usuarios
    WHERE rol = 'GERENTE' AND lower(nombre) LIKE lower(usuario_gerente) || '%'
    LIMIT 1;
  END IF;
  IF v_farmacia IS NULL THEN
    RAISE EXCEPTION 'No encontré a ningún gerente con usuario o nombre "%". Cámbialo al principio y al final del script.', usuario_gerente;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM productos WHERE farmacia_id = v_farmacia AND codigo_barras LIKE '2750000%') THEN
    RAISE EXCEPTION 'La farmacia de "%" no tiene los productos de prueba. Corre primero productos-prueba.sql con ese mismo gerente.', usuario_gerente;
  END IF;

  -- ---------------------------------------------------------------
  -- 1. Costos. Genéricos: les cuestan del 48 al 59 % de su precio;
  --    material de curación, bebés e higiene: del 62 al 71 %;
  --    de patente: del 68 al 79 %. Como en la app, las ventas que ya
  --    se hicieron sin costo toman este mismo costo.
  -- ---------------------------------------------------------------
  WITH con_costo AS (
    UPDATE productos p
    SET costo = round(p.precio * (
          CASE
            WHEN p.nombre ILIKE '%genérico%' THEN 0.48 + (('x' || substr(md5(p.codigo_barras), 1, 4))::bit(16)::int % 12) / 100.0
            WHEN p.categoria IN ('Material de curación', 'Higiene personal', 'Bebés', 'Hidratación')
              THEN 0.62 + (('x' || substr(md5(p.codigo_barras), 1, 4))::bit(16)::int % 10) / 100.0
            ELSE 0.68 + (('x' || substr(md5(p.codigo_barras), 1, 4))::bit(16)::int % 12) / 100.0
          END), 2),
        actualizado_en = now()
    WHERE p.farmacia_id = v_farmacia
      AND p.codigo_barras LIKE '2750000%'
      AND p.costo IS NULL
    RETURNING p.id, p.costo
  )
  UPDATE detalle_venta d
  SET costo_unitario = c.costo
  FROM con_costo c
  WHERE d.producto_id = c.id AND d.costo_unitario IS NULL;

  -- ---------------------------------------------------------------
  -- 2. Caducidades. A cada producto con existencia y sin caducidades
  --    se le reparten sus piezas en uno o dos lotes (nunca más piezas
  --    de las que hay). La caducidad es el último día del mes, como
  --    la toma la app.
  -- ---------------------------------------------------------------
  FOR r IN
    SELECT p.id, p.codigo_barras AS codigo, p.existencia,
           ('x' || substr(md5(p.codigo_barras), 5, 4))::bit(16)::int AS hash
    FROM productos p
    WHERE p.farmacia_id = v_farmacia
      AND p.codigo_barras LIKE '2750000%'
      AND p.existencia > 0
      AND NOT (p.codigo_barras = ANY (sin_caducidad))
      AND NOT EXISTS (SELECT 1 FROM lotes l WHERE l.producto_id = p.id AND l.existencia > 0)
  LOOP
    h := r.hash;
    IF r.codigo = caducado THEN
      -- Lo caducado: 2 piezas del mes pasado; lo demás, buena caducidad.
      primero := least(2, r.existencia);
      INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
      VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '1'), 1, 6)),
              (date_trunc('month', v_hoy) - interval '1 day')::date, primero, primero);
      resto := r.existencia - primero;
      IF resto > 0 THEN
        INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
        VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '2'), 1, 6)),
                (date_trunc('month', v_hoy) + make_interval(months => 19) - interval '1 day')::date, resto, resto);
      END IF;

    ELSIF (pronto ->> r.codigo) IS NOT NULL THEN
      -- Caduca pronto: la mitad (o todo, si son pocas) en un lote que vence en 0 a 3 meses.
      primero := CASE WHEN r.existencia <= 4 THEN r.existencia ELSE ceil(r.existencia / 2.0)::int END;
      INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
      VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '1'), 1, 6)),
              (date_trunc('month', v_hoy) + make_interval(months => (pronto ->> r.codigo)::int + 1) - interval '1 day')::date,
              primero, primero);
      resto := r.existencia - primero;
      IF resto > 0 THEN
        INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
        VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '2'), 1, 6)),
                (date_trunc('month', v_hoy) + make_interval(months => 16 + h % 10) - interval '1 day')::date, resto, resto);
      END IF;

    ELSIF r.existencia >= 10 THEN
      -- Dos lotes: el más viejo (8 a 14 meses) con 40 % y el nuevo (18 a 30 meses) con lo demás.
      primero := round(r.existencia * 0.4)::int;
      INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
      VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '1'), 1, 6)),
              (date_trunc('month', v_hoy) + make_interval(months => 9 + h % 7) - interval '1 day')::date, primero, primero);
      resto := r.existencia - primero;
      INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
      VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '2'), 1, 6)),
              (date_trunc('month', v_hoy) + make_interval(months => 19 + h % 13) - interval '1 day')::date, resto, resto);

    ELSE
      -- Un solo lote, de 10 a 30 meses.
      INSERT INTO lotes (farmacia_id, producto_id, numero, caduca, existencia, recibido)
      VALUES (v_farmacia, r.id, 'L' || upper(substr(md5(r.codigo || '1'), 1, 6)),
              (date_trunc('month', v_hoy) + make_interval(months => 11 + h % 21) - interval '1 day')::date,
              r.existencia, r.existencia);
    END IF;
  END LOOP;

  -- ---------------------------------------------------------------
  -- 3. Ubicación. Un estante por tipo de medicamento; en cada estante
  --    se acomodan por nombre: 6 espacios por nivel, 4 niveles.
  --    Salud sexual va en el mostrador.
  -- ---------------------------------------------------------------
  WITH sin_lugar AS (
    SELECT p.id, p.nombre, p.concentracion,
           CASE
             WHEN p.categoria IN ('Analgésico', 'Antiinflamatorio') THEN '1'
             WHEN p.categoria IN ('Antigripal', 'Respiratorio', 'Antihistamínico') THEN '2'
             WHEN p.categoria IN ('Antibiótico', 'Antimicótico', 'Antiparasitario') THEN '3'
             WHEN p.categoria IN ('Gastrointestinal', 'Hidratación') THEN '4'
             WHEN p.categoria IN ('Antihipertensivo', 'Cardiovascular', 'Antidiabético', 'Sistema nervioso', 'Hormonal') THEN '5'
             WHEN p.categoria IN ('Vitaminas y suplementos', 'Dermatológico', 'Oftálmico') THEN '6'
             WHEN p.categoria = 'Salud sexual' THEN 'Mostrador'
             ELSE '7'
           END AS estante
    FROM productos p
    WHERE p.farmacia_id = v_farmacia
      AND p.codigo_barras LIKE '2750000%'
      AND p.estante IS NULL AND p.nivel IS NULL AND p.espacio IS NULL
  ),
  acomodados AS (
    SELECT id, estante, (row_number() OVER (PARTITION BY estante ORDER BY nombre, concentracion) - 1)::int AS k
    FROM sin_lugar
  )
  UPDATE productos p
  SET estante = a.estante,
      nivel = (a.k / 6) % 4 + 1,
      espacio = a.k % 6 + 1,
      actualizado_en = now()
  FROM acomodados a
  WHERE p.id = a.id;

  -- ---------------------------------------------------------------
  -- 4. Proveedores (días: 1 = lunes ... 7 = domingo).
  -- ---------------------------------------------------------------
  INSERT INTO proveedores (farmacia_id, nombre, telefono, agente, dias_visita, rfc, direccion)
  VALUES
    (v_farmacia, 'Distribuidora Farmacéutica del Pacífico', NULL, 'Laura Mendoza', '{1,4}', 'DFP0803124K7', 'Av. Ignacio Sandoval 1520, Colima, Col.'),
    (v_farmacia, 'Genéricos de Occidente', NULL, 'Jorge Ramírez', '{2,5}', 'GOC1106207T3', 'Calzada Galván Norte 845, Colima, Col.'),
    (v_farmacia, 'Droguería Jalisco Colima', NULL, 'Martha Salazar', '{3}', 'DJC9910158N2', 'Av. Tecnológico 330, Villa de Álvarez, Col.'),
    (v_farmacia, 'Material de Curación del Centro', NULL, 'Ricardo Chávez', '{5}', NULL, 'Calle Madero 210, Centro, Colima, Col.'),
    (v_farmacia, 'Bebés y Cuidado Personal Mayoreo', NULL, NULL, '{}', NULL, 'Av. Felipe Sevilla del Río 1200, Colima, Col.')
  ON CONFLICT (farmacia_id, (lower(nombre))) DO NOTHING;

  -- ---------------------------------------------------------------
  -- 5. Dos pedidos por llegar con lo que está en su mínimo o abajo.
  --    Se pide para tener el doble del mínimo. Solo se crean una vez.
  -- ---------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pedidos WHERE farmacia_id = v_farmacia AND nota LIKE 'Pedido de prueba%') THEN
    -- Ayer, a Distribuidora Farmacéutica del Pacífico: los 6 más urgentes.
    SELECT id INTO v_proveedor FROM proveedores WHERE farmacia_id = v_farmacia AND lower(nombre) = lower('Distribuidora Farmacéutica del Pacífico');
    SELECT coalesce(max(folio), 0) + 1 INTO v_folio FROM pedidos WHERE farmacia_id = v_farmacia;
    INSERT INTO pedidos (farmacia_id, folio, proveedor_id, estado, nota, creado_por, creado_en)
    VALUES (v_farmacia, v_folio, v_proveedor, 'PENDIENTE', 'Pedido de prueba: llega el jueves', v_gerente, now() - interval '1 day')
    RETURNING id INTO v_pedido;
    INSERT INTO pedido_detalle (pedido_id, producto_id, cantidad)
    SELECT v_pedido, p.id, greatest(p.stock_minimo * 2 - p.existencia, 1)
    FROM productos p
    WHERE p.farmacia_id = v_farmacia AND p.codigo_barras LIKE '2750000%' AND p.activo
      AND p.existencia <= p.stock_minimo
    ORDER BY p.existencia::numeric / greatest(p.stock_minimo, 1), p.nombre
    LIMIT 6;

    -- Hoy, a Genéricos de Occidente: los 4 que siguen.
    SELECT id INTO v_proveedor FROM proveedores WHERE farmacia_id = v_farmacia AND lower(nombre) = lower('Genéricos de Occidente');
    INSERT INTO pedidos (farmacia_id, folio, proveedor_id, estado, nota, creado_por)
    VALUES (v_farmacia, v_folio + 1, v_proveedor, 'PENDIENTE', 'Pedido de prueba', v_gerente)
    RETURNING id INTO v_pedido;
    INSERT INTO pedido_detalle (pedido_id, producto_id, cantidad)
    SELECT v_pedido, p.id, greatest(p.stock_minimo * 2 - p.existencia, 1)
    FROM productos p
    WHERE p.farmacia_id = v_farmacia AND p.codigo_barras LIKE '2750000%' AND p.activo
      AND p.existencia <= p.stock_minimo
    ORDER BY p.existencia::numeric / greatest(p.stock_minimo, 1), p.nombre
    OFFSET 6 LIMIT 4;
  END IF;

  -- ---------------------------------------------------------------
  -- 6. Pacientes para el consultorio (si ya existe el nombre, se salta).
  -- ---------------------------------------------------------------
  INSERT INTO pacientes (farmacia_id, nombre, sexo, fecha_nacimiento, domicilio, alergias, notas)
  SELECT v_farmacia, x.nombre, x.sexo::sexo, x.nacimiento::date, x.domicilio, x.alergias, x.notas
  FROM (VALUES
    ('María Guadalupe Torres Ruiz', 'FEMENINO', '1985-03-14', 'Calle Hidalgo 45, Centro, Colima', 'Penicilina', NULL),
    ('José Luis Hernández Cárdenas', 'MASCULINO', '1962-11-02', 'Av. San Fernando 780, Colima', NULL, 'Hipertenso, toma losartán'),
    ('Ana Sofía Ramírez Ochoa', 'FEMENINO', '2019-06-21', 'Calle Jazmín 12, Villa de Álvarez', NULL, 'Viene con su mamá'),
    ('Carlos Alberto Méndez Silva', 'MASCULINO', '1994-09-08', 'Calle Reforma 301, Colima', 'Sulfas', NULL),
    ('Rosa Elena Vázquez Pinto', 'FEMENINO', '1958-01-30', 'Av. Niños Héroes 1105, Colima', NULL, 'Diabetes tipo 2'),
    ('Luis Fernando Gómez Larios', 'MASCULINO', '2003-04-17', 'Calle Morelos 88, Comala', NULL, NULL)
  ) AS x(nombre, sexo, nacimiento, domicilio, alergias, notas)
  WHERE NOT EXISTS (
    SELECT 1 FROM pacientes pa WHERE pa.farmacia_id = v_farmacia AND lower(pa.nombre) = lower(x.nombre)
  );
END $$;

-- Para confirmar cómo quedó la farmacia.
WITH g AS (SELECT 'gerente'::text AS quien),  -- <== 2 de 2: usuario (o nombre) de tu gerente
f AS (
  SELECT u.farmacia_id AS id FROM usuarios u, g
  WHERE u.rol = 'GERENTE' AND (u.usuario = lower(g.quien) OR lower(u.nombre) LIKE lower(g.quien) || '%')
  ORDER BY (u.usuario = lower(g.quien)) DESC
  LIMIT 1
),
hoy AS (SELECT (now() AT TIME ZONE 'America/Mexico_City')::date AS d)
SELECT
  (SELECT count(*) FROM productos p, f WHERE p.farmacia_id = f.id) AS productos,
  (SELECT count(*) FROM productos p, f WHERE p.farmacia_id = f.id AND p.costo IS NOT NULL) AS con_costo,
  (SELECT count(*) FROM productos p, f WHERE p.farmacia_id = f.id AND p.estante IS NOT NULL) AS con_ubicacion,
  (SELECT count(*) FROM lotes l, f WHERE l.farmacia_id = f.id AND l.existencia > 0) AS lotes,
  (SELECT count(*) FROM lotes l, f, hoy WHERE l.farmacia_id = f.id AND l.existencia > 0 AND l.caduca < hoy.d) AS lotes_caducados,
  (SELECT count(*) FROM lotes l, f, hoy WHERE l.farmacia_id = f.id AND l.existencia > 0 AND l.caduca >= hoy.d
     AND l.caduca <= (date_trunc('month', hoy.d + interval '3 months') + interval '1 month - 1 day')::date) AS lotes_por_caducar,
  (SELECT count(*) FROM proveedores pr, f WHERE pr.farmacia_id = f.id) AS proveedores,
  (SELECT count(*) FROM pedidos pe, f WHERE pe.farmacia_id = f.id AND pe.estado = 'PENDIENTE') AS pedidos_por_llegar,
  (SELECT count(*) FROM pacientes pa, f WHERE pa.farmacia_id = f.id) AS pacientes;
