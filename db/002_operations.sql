CREATE OR REPLACE FUNCTION registrar_movimiento(p_id uuid, p_jornada uuid, p_producto uuid, p_tipo text, p_cantidad integer, p_metodo text, p_venta uuid DEFAULT NULL)
RETURNS movimientos LANGUAGE plpgsql AS $$
DECLARE j jornadas%ROWTYPE; p productos%ROWTYPE; v movimientos%ROWTYPE; result movimientos%ROWTYPE; disponible integer;
BEGIN
  SELECT * INTO result FROM movimientos WHERE id=p_id;
  IF FOUND THEN
    IF result.jornada_id<>p_jornada OR result.producto_id<>p_producto OR result.tipo<>p_tipo OR result.cantidad<>p_cantidad OR result.metodo<>p_metodo OR result.venta_id IS DISTINCT FROM p_venta THEN RAISE EXCEPTION 'Identificador ya usado para otra operación'; END IF;
    RETURN result;
  END IF;
  IF p_cantidad IS NULL OR p_cantidad < 1 OR p_cantidad > 10000 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
  IF p_tipo NOT IN ('venta','correccion') OR p_metodo NOT IN ('efectivo','transferencia','sin_especificar') THEN RAISE EXCEPTION 'Movimiento inválido'; END IF;
  SELECT * INTO j FROM jornadas WHERE id=p_jornada FOR UPDATE;
  IF NOT FOUND OR j.estado <> 'activa' THEN RAISE EXCEPTION 'La jornada no está activa'; END IF;
  SELECT * INTO result FROM movimientos WHERE id=p_id;
  IF FOUND THEN
    IF result.jornada_id<>p_jornada OR result.producto_id<>p_producto OR result.tipo<>p_tipo OR result.cantidad<>p_cantidad OR result.metodo<>p_metodo OR result.venta_id IS DISTINCT FROM p_venta THEN RAISE EXCEPTION 'Identificador ya usado para otra operación'; END IF;
    RETURN result;
  END IF;
  SELECT * INTO p FROM productos WHERE id=p_producto AND jornada_id=p_jornada FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Producto no encontrado'; END IF;
  IF p_tipo='venta' THEN
    IF p.retirado THEN RAISE EXCEPTION 'Producto retirado'; END IF;
    IF p.existencias_iniciales IS NOT NULL THEN
      SELECT p.existencias_iniciales - COALESCE(sum(CASE WHEN tipo='venta' THEN cantidad ELSE -cantidad END),0) INTO disponible FROM movimientos WHERE producto_id=p.id;
      IF disponible < p_cantidad THEN RAISE EXCEPTION 'Existencias insuficientes'; END IF;
    END IF;
    INSERT INTO movimientos(id,jornada_id,producto_id,tipo,nombre_producto,precio_centavos,costo_centavos,cantidad,importe_centavos,metodo)
    VALUES(p_id,p_jornada,p_producto,'venta',p.nombre,p.precio_centavos,p.costo_centavos,p_cantidad,p.precio_centavos*p_cantidad,p_metodo) RETURNING * INTO result;
  ELSE
    SELECT * INTO v FROM movimientos WHERE id=p_venta AND jornada_id=p_jornada AND producto_id=p_producto AND tipo='venta' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Venta original no encontrada'; END IF;
    SELECT v.cantidad-COALESCE(sum(cantidad),0) INTO disponible FROM movimientos WHERE venta_id=v.id AND tipo='correccion';
    IF disponible < p_cantidad THEN RAISE EXCEPTION 'La corrección supera las unidades vendidas'; END IF;
    INSERT INTO movimientos(id,jornada_id,producto_id,tipo,venta_id,nombre_producto,precio_centavos,costo_centavos,cantidad,importe_centavos,metodo)
    VALUES(p_id,p_jornada,p_producto,'correccion',v.id,v.nombre_producto,v.precio_centavos,v.costo_centavos,p_cantidad,v.precio_centavos*p_cantidad,v.metodo) RETURNING * INTO result;
  END IF;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION crear_jornada(p_nombre text,p_fecha date,p_descripcion text,p_ubicacion text,p_productos jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE nueva uuid; item jsonb;
BEGIN
  IF length(trim(p_nombre)) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Nombre inválido'; END IF;
  INSERT INTO jornadas(nombre,fecha,descripcion,ubicacion) VALUES(trim(p_nombre),p_fecha,COALESCE(p_descripcion,''),COALESCE(p_ubicacion,'')) RETURNING id INTO nueva;
  FOR item IN SELECT value FROM jsonb_array_elements(p_productos) LOOP
    INSERT INTO productos(jornada_id,nombre,precio_centavos,costo_centavos,existencias_iniciales,categoria,imagen)
    VALUES(nueva,item->>'nombre',(item->>'precio')::integer,(item->>'costo')::integer,(item->>'stock')::integer,COALESCE(item->>'categoria',''),COALESCE(item->>'imagen',''));
  END LOOP;
  RETURN nueva;
END $$;

CREATE OR REPLACE FUNCTION clonar_jornada(p_origen uuid, p_nombre text, p_fecha date, p_descripcion text, p_ubicacion text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE nueva uuid;
BEGIN
  IF length(trim(p_nombre)) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Nombre inválido'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jornadas WHERE id=p_origen) THEN RAISE EXCEPTION 'Jornada original no encontrada'; END IF;
  INSERT INTO jornadas(nombre,fecha,descripcion,ubicacion) VALUES(trim(p_nombre),p_fecha,COALESCE(p_descripcion,''),COALESCE(p_ubicacion,'')) RETURNING id INTO nueva;
  INSERT INTO productos(jornada_id,nombre,precio_centavos,costo_centavos,categoria,imagen)
  SELECT nueva,nombre,precio_centavos,costo_centavos,categoria,imagen FROM productos WHERE jornada_id=p_origen AND NOT retirado;
  RETURN nueva;
END $$;
