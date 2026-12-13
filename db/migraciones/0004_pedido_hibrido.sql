-- Motor 1.1.0 · Pedido híbrido: además de domicilio y recogida, el cliente pide desde la mesa (QR ?mesa=N)
-- o desde el kiosko de autoservicio (?kiosko=1). Llega a cocina como delivery_method = 'local'.
-- El local puede apagarlo con store_settings.table_orders_enabled. El teléfono es opcional solo en el local.

ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS table_orders_enabled boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION process_checkout(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := app_current_user_id();
  v_admin boolean := app_is_admin();
  v_source text := CASE WHEN app_is_admin() AND p->>'source' = 'kiosk' THEN 'kiosk' ELSE 'web' END;
  s store_settings%ROWTYPE;
  v_method text := p->>'delivery_method';
  v_payment text := COALESCE(p->>'payment_method', 'cash');
  v_sched timestamptz := NULLIF(p->>'scheduled_for', '')::timestamptz;
  v_key uuid := NULLIF(p->>'idempotency_key', '')::uuid;
  v_calc jsonb; v_subtotal numeric(10,2); v_discount numeric(10,2) := 0; v_fee numeric(10,2) := 0;
  v_total numeric(10,2); v_redeem boolean := COALESCE((p->>'points_redeemed')::boolean, false);
  v_prof profiles%ROWTYPE; v_order uuid; v_owner uuid; v_cp text; v_existing uuid;
BEGIN
  -- Idempotencia: el mismo intento de pedido nunca crea dos pedidos.
  IF v_key IS NOT NULL THEN
    SELECT id, user_id INTO v_existing, v_owner FROM orders WHERE idempotency_key = v_key;
    IF FOUND THEN
      IF v_owner IS NOT DISTINCT FROM v_user OR v_admin THEN RETURN motor_resumen_pedido(v_existing); END IF;
      PERFORM motor_error('Pedido duplicado.');
    END IF;
  END IF;

  SELECT * INTO s FROM store_settings WHERE id = 1;

  IF v_source = 'web' THEN
    IF v_method NOT IN ('delivery', 'pickup', 'local') THEN PERFORM motor_error('Método de entrega no válido.'); END IF;
    -- Pedido desde la mesa (QR) o el kiosko de autoservicio: «dirección» = «Mesa 7» o «Kiosko · …».
    IF v_method = 'local' THEN
      IF NOT s.table_orders_enabled THEN PERFORM motor_error('El pedido desde la mesa no está disponible.'); END IF;
      IF COALESCE(p->'delivery_address'->>'text', '') !~ '^(Mesa [A-Za-z0-9ÁÉÍÓÚáéíóúÑñ -]{1,12}|Kiosko · para (tomar aquí|llevar))$' THEN
        PERFORM motor_error('Mesa no válida.');
      END IF;
    ELSIF COALESCE(p->>'client_phone', '') = '' THEN
      PERFORM motor_error('El teléfono es obligatorio.');
    END IF;
    IF v_method = 'delivery' AND NOT s.delivery_enabled THEN PERFORM motor_error('El reparto a domicilio no está disponible.'); END IF;
    IF v_method = 'pickup' AND NOT s.pickup_enabled THEN PERFORM motor_error('La recogida en local no está disponible.'); END IF;
    IF v_payment NOT IN ('cash', 'card_delivery', 'physical') THEN PERFORM motor_error('Método de pago no disponible.'); END IF;

    IF v_sched IS NULL THEN
      IF NOT s.is_store_open OR NOT motor_abierto_en(now()) THEN
        PERFORM motor_error('Ahora mismo estamos cerrados. Elige una hora programada para tu pedido.');
      END IF;
    ELSE
      IF v_sched < now() + make_interval(mins => s.prep_minutes) OR v_sched > now() + interval '7 days' THEN
        PERFORM motor_error('La hora programada no es válida.');
      END IF;
      IF NOT motor_abierto_en(v_sched) THEN
        PERFORM motor_error('La hora programada está fuera de nuestro horario.');
      END IF;
    END IF;

    IF v_method = 'delivery' THEN
      IF p->'delivery_address' IS NULL OR jsonb_typeof(p->'delivery_address') <> 'object' THEN
        PERFORM motor_error('La dirección es obligatoria para el reparto a domicilio.');
      END IF;
      IF cardinality(s.postal_codes_allowed) > 0 THEN
        v_cp := COALESCE(p->'delivery_address'->>'postal_code',
                         substring(p->'delivery_address'->>'text' FROM '\m(\d{5})\M'));
        IF v_cp IS NULL OR NOT (v_cp = ANY (s.postal_codes_allowed)) THEN
          PERFORM motor_error('Tu dirección está fuera de nuestra zona de reparto.');
        END IF;
      END IF;
    END IF;
  ELSE
    IF v_method NOT IN ('delivery', 'pickup', 'local') THEN PERFORM motor_error('Método de entrega no válido.'); END IF;
    IF v_payment NOT IN ('cash', 'card_delivery', 'tpv', 'physical') THEN PERFORM motor_error('Método de pago no válido.'); END IF;
  END IF;

  v_calc := motor_calcular_lineas(p->'items');
  v_subtotal := (v_calc->>'subtotal')::numeric;

  -- Titular del pedido: el usuario del JWT; en el kiosko, el cliente por teléfono.
  IF v_source = 'kiosk' THEN
    SELECT id INTO v_owner FROM profiles WHERE phone = p->>'client_phone';
  ELSE
    v_owner := v_user;
  END IF;

  IF v_redeem THEN
    IF v_owner IS NULL THEN PERFORM motor_error('Inicia sesión para canjear tus puntos.'); END IF;
    IF NOT s.loyalty_enabled THEN PERFORM motor_error('El programa de puntos no está activo.'); END IF;
    SELECT * INTO v_prof FROM profiles WHERE id = v_owner FOR UPDATE;
    IF NOT v_prof.is_email_verified THEN
      PERFORM motor_error('Para canjear puntos debes verificar tu correo electrónico.');
    END IF;
    IF v_prof.points < s.loyalty_reward_points THEN PERFORM motor_error('No tienes puntos suficientes.'); END IF;
    v_discount := (v_calc->>'min_unit')::numeric;
    PERFORM set_config('app.trusted', 'on', true);
    UPDATE profiles SET points = points - s.loyalty_reward_points WHERE id = v_owner;
    PERFORM set_config('app.trusted', 'off', true);
  END IF;

  IF v_method = 'delivery' THEN
    IF v_subtotal - v_discount < s.min_order_delivery THEN
      PERFORM motor_error(format('El pedido mínimo para reparto es de %s €.', to_char(s.min_order_delivery, 'FM990D00')));
    END IF;
    v_fee := CASE WHEN s.free_delivery_threshold IS NOT NULL AND v_subtotal - v_discount >= s.free_delivery_threshold
                  THEN 0 ELSE s.delivery_fee END;
  END IF;

  v_total := GREATEST(0, v_subtotal - v_discount) + v_fee;

  INSERT INTO orders (user_id, source, client_name, client_phone, delivery_address, delivery_method,
                      subtotal, discount, delivery_fee, total, points_redeemed, payment_method,
                      notes, scheduled_for, idempotency_key)
  VALUES (v_owner, v_source, p->>'client_name', p->>'client_phone', p->'delivery_address', v_method,
          v_subtotal, v_discount, v_fee, v_total, v_redeem, v_payment,
          NULLIF(p->>'notes', ''), v_sched, v_key)
  RETURNING id INTO v_order;

  PERFORM motor_insertar_lineas(v_order, v_calc->'lines');
  RETURN motor_resumen_pedido(v_order);
END $$;
