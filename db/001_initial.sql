BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS jornadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 120),
  fecha date NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  ubicacion text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','pausada','finalizada')),
  inicio timestamptz NOT NULL DEFAULT now(),
  fin timestamptz,
  creada timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada_id uuid NOT NULL REFERENCES jornadas(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 120),
  precio_centavos integer NOT NULL CHECK (precio_centavos >= 0),
  costo_centavos integer CHECK (costo_centavos >= 0),
  existencias_iniciales integer CHECK (existencias_iniciales >= 0),
  categoria text NOT NULL DEFAULT '',
  imagen text NOT NULL DEFAULT '',
  retirado boolean NOT NULL DEFAULT false,
  creado timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, jornada_id)
);
CREATE TABLE IF NOT EXISTS movimientos (
  id uuid PRIMARY KEY,
  jornada_id uuid NOT NULL REFERENCES jornadas(id) ON DELETE CASCADE,
  producto_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('venta','correccion')),
  venta_id uuid REFERENCES movimientos(id),
  nombre_producto text NOT NULL,
  precio_centavos integer NOT NULL CHECK (precio_centavos >= 0),
  costo_centavos integer CHECK (costo_centavos >= 0),
  cantidad integer NOT NULL CHECK (cantidad > 0),
  importe_centavos integer NOT NULL CHECK (importe_centavos >= 0),
  metodo text NOT NULL CHECK (metodo IN ('efectivo','transferencia','sin_especificar')),
  fecha_hora timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (producto_id, jornada_id) REFERENCES productos(id, jornada_id)
);
CREATE INDEX IF NOT EXISTS movimientos_jornada_fecha ON movimientos(jornada_id, fecha_hora DESC);
CREATE INDEX IF NOT EXISTS movimientos_venta ON movimientos(venta_id);
CREATE INDEX IF NOT EXISTS productos_jornada ON productos(jornada_id);
CREATE TABLE IF NOT EXISTS acceso_intentos (
  clave text PRIMARY KEY,
  ventana timestamptz NOT NULL DEFAULT now(),
  intentos integer NOT NULL DEFAULT 0
);
COMMIT;
