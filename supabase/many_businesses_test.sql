-- CHECKS THAT ONE BUSINESS CANNOT REACH ANOTHER. FOR A TEST DATABASE ONLY.
-- Everything it adds is undone at the end. Stops with an error at the first fault.
BEGIN;

CREATE TEMP TABLE who (name text PRIMARY KEY, user_id uuid, business_id uuid) ON COMMIT DROP;
GRANT SELECT ON who TO authenticated, anon;
INSERT INTO who SELECT n, gen_random_uuid(), CASE WHEN n <> 'admin' THEN gen_random_uuid() END FROM unnest(ARRAY['a', 'b', 'paused', 'admin']) n;
INSERT INTO auth.users (id, email) SELECT user_id, user_id || '@example.com' FROM who;
INSERT INTO businesses (id, name, name_key, is_paused) SELECT business_id, 'Test ' || name, 'isolationtest' || name, name = 'paused' FROM who WHERE business_id IS NOT NULL;
INSERT INTO app_users (user_id, business_id, is_admin, is_owner) SELECT user_id, business_id, business_id IS NULL, business_id IS NOT NULL FROM who;

CREATE FUNCTION pg_temp.sign_in(p_name text, viewing uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE id uuid := (SELECT user_id FROM who WHERE name = p_name);
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', id::text, true), set_config('request.uid', id::text, true),
    set_config('request.headers', json_build_object('x-view-business', viewing)::text, true);
END $$;
CREATE FUNCTION pg_temp.must(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAULT: %', what; END IF; END $$;
CREATE FUNCTION pg_temp.refused(command text, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE command; EXCEPTION WHEN insufficient_privilege OR foreign_key_violation OR not_null_violation THEN RETURN; END;
  RAISE EXCEPTION 'FAULT: %', what;
END $$;

-- One record in every table for business a and for business b, added the way the app does it.
DO $$
DECLARE n text;
BEGIN
  FOREACH n IN ARRAY ARRAY['a', 'b'] LOOP
    PERFORM pg_temp.sign_in(n);
    SET LOCAL ROLE authenticated;
    INSERT INTO shops (name, type) VALUES ('Shop', 'Wine');
    INSERT INTO materials (name, category) VALUES ('Beer', 'Beer Bottles');
    INSERT INTO buyers (name) VALUES ('Same buyer');
    INSERT INTO purchases (shop_id, grand_total) SELECT id, 100 FROM shops;
    INSERT INTO purchases (shop_id, grand_total) SELECT id, 200 FROM shops;
    INSERT INTO purchase_items (purchase_id, material_id, quantity, unit, rate, total) SELECT p.id, m.id, 1, 'Kg', 1, 1 FROM purchases p, materials m;
    INSERT INTO sales (buyer_name, total_amount) VALUES ('Same buyer', 50);
    INSERT INTO sale_items (sale_id, material_id, quantity, unit, rate, total) SELECT s.id, m.id, 1, 'Kg', 1, 1 FROM sales s, materials m;
    INSERT INTO employees (name, daily_wage) VALUES ('Worker', 500);
    INSERT INTO attendance (employee_id, status) SELECT id, 'Present' FROM employees;
    INSERT INTO completed_loadings (shop_id, shop_name, shop_type, loading_date) SELECT id, name, type, current_date FROM shops;
    INSERT INTO expenses (category, description, amount) VALUES ('Food', 'Tea', 20);
    INSERT INTO recycle_bin (item_id, title, data) VALUES ('1', 'x', '{}');
    INSERT INTO buyer_advance_transactions (buyer_name, transaction_type, amount, transaction_date, sale_id) SELECT 'Same buyer', 'received', 5, current_date, id FROM sales;
    INSERT INTO buyer_old_balances (buyer_name, original_amount, remaining_amount, entry_date) VALUES ('Same buyer', 5, 5, current_date);
    INSERT INTO cash_transactions (type) VALUES ('Paid');
    INSERT INTO bank_accounts (bank_name, account_nickname) VALUES ('Bank', 'Main');
    INSERT INTO bank_transactions (account_id, type) SELECT id, 'Credit' FROM bank_accounts;
    PERFORM pg_temp.must((SELECT array_agg(bill_number ORDER BY bill_number) FROM purchases) = ARRAY[1, 2], 'bill numbers do not start at 1 for ' || n);
    RESET ROLE;
  END LOOP;
END $$;

DO $$
DECLARE
  a uuid := (SELECT business_id FROM who WHERE name = 'a');
  b uuid := (SELECT business_id FROM who WHERE name = 'b');
  t text; n bigint; tables text[] := ARRAY(SELECT private.business_tables());
  other_shop uuid := (SELECT id FROM shops WHERE business_id = b);
  other_bill uuid := (SELECT id FROM purchases WHERE business_id = b LIMIT 1);
  copy jsonb;
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE business_id = $1', t) INTO n USING b;
    PERFORM pg_temp.must(n > 0, 'this test adds no record to ' || t);

    PERFORM pg_temp.sign_in('a', b); -- a business that names another one in its request
    SET LOCAL ROLE authenticated;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE business_id IS DISTINCT FROM $1', t) INTO n USING a;
    PERFORM pg_temp.must(n = 0, 'a can see b in ' || t);
    EXECUTE format('UPDATE public.%I SET business_id = business_id WHERE business_id = $1', t) USING b;
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.must(n = 0, 'a can change b in ' || t);
    EXECUTE format('DELETE FROM public.%I WHERE business_id = $1', t) USING b;
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.must(n = 0, 'a can delete b in ' || t);
    PERFORM pg_temp.refused(format('UPDATE public.%I SET business_id = %L', t, b), 'a can give its records to b in ' || t);

    PERFORM pg_temp.sign_in('paused');
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    PERFORM pg_temp.must(n = 0, 'a paused business can see ' || t);

    PERFORM pg_temp.sign_in('admin');
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    PERFORM pg_temp.must(n = 0, 'admin sees records without opening a business in ' || t);
    PERFORM pg_temp.sign_in('admin', b);
    EXECUTE format('SELECT count(*) FROM public.%I WHERE business_id = $1', t) INTO n USING b;
    PERFORM pg_temp.must(n > 0, 'admin cannot open b in ' || t);
    EXECUTE format('SELECT count(*) FROM public.%I WHERE business_id <> $1', t) INTO n USING b;
    PERFORM pg_temp.must(n = 0, 'admin sees two businesses together in ' || t);
    EXECUTE format('UPDATE public.%I SET business_id = business_id', t);
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.must(n = 0, 'admin can change ' || t);
    EXECUTE format('DELETE FROM public.%I', t);
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.must(n = 0, 'admin can delete in ' || t);
    RESET ROLE;

    SET LOCAL ROLE anon;
    PERFORM pg_temp.refused(format('SELECT 1 FROM public.%I', t), 'a visitor can read ' || t);
    RESET ROLE;
  END LOOP;

  PERFORM pg_temp.sign_in('a');
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.refused(format('INSERT INTO shops (name, type, business_id) VALUES (''x'', ''Wine'', %L)', b), 'a can add a shop to b');
  PERFORM pg_temp.refused(format('INSERT INTO purchases (grand_total, business_id) VALUES (1, %L)', b), 'a can add a bill to b');
  PERFORM pg_temp.refused(format('INSERT INTO purchases (shop_id, grand_total) VALUES (%L, 1)', other_shop), 'a can use the shop of b');
  PERFORM pg_temp.refused(format('INSERT INTO purchase_items (purchase_id, quantity, unit, rate, total) VALUES (%L, 1, ''Kg'', 1, 1)', other_bill), 'a can add a line to the bill of b');
  PERFORM pg_temp.must((SELECT count(*) = 1 FROM businesses), 'a can see the list of businesses');
  PERFORM pg_temp.refused('UPDATE businesses SET is_paused = false', 'a can change its business entry');
  PERFORM pg_temp.refused('UPDATE app_users SET is_admin = true', 'a can make itself admin');
  PERFORM pg_temp.must((SELECT count(*) = 1 FROM app_users), 'a can see other sign-ins');
  PERFORM pg_temp.must((SELECT sum(total_purchased) = 2 FROM current_stock), 'the stock view mixes businesses');
  PERFORM pg_temp.refused('SELECT begin_sign_in(''x'', ''y'')', 'a can call the sign-in counter');
  PERFORM pg_temp.refused('SELECT end_sessions(gen_random_uuid())', 'a can sign others out');
  copy := public.download_backup();
  PERFORM pg_temp.must((copy ->> 'row_count')::int > 0 AND position(b::text IN copy::text) = 0, 'the backup of a holds records of b');
  PERFORM pg_temp.must(NOT copy -> 'tables' ? 'app_users', 'the backup of a holds sign-ins');
  DELETE FROM purchases WHERE bill_number = 2;
  INSERT INTO purchases (shop_id, grand_total) SELECT id, 300 FROM shops;
  PERFORM pg_temp.must((SELECT max(bill_number) = 3 FROM purchases), 'the number of a deleted bill was given out again');
  RESET ROLE;

  PERFORM pg_temp.sign_in('admin', b);
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.refused('INSERT INTO shops (name, type) VALUES (''x'', ''Wine'')', 'admin can add a shop');
  PERFORM pg_temp.refused('INSERT INTO purchases (grand_total) VALUES (1)', 'admin can add a bill');
  RESET ROLE;

  -- Wrong passwords: 5 from one place, others can still try.
  FOR i IN 1..5 LOOP PERFORM pg_temp.must(begin_sign_in('testname', '1.1.1.1'), 'sign in is stopped too early'); END LOOP;
  PERFORM pg_temp.must(NOT begin_sign_in('testname', '1.1.1.1'), 'a sixth wrong password is allowed');
  PERFORM pg_temp.must(begin_sign_in('testname', '2.2.2.2'), 'one place can lock out another');

  -- Put back one business without touching the other.
  PERFORM set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.uid', '', true);
  copy := private.only_business(private.read_all_tables(), b);
  DELETE FROM shops WHERE business_id = b; -- its bills go with it
  PERFORM private.restore_missing_rows(copy);
  PERFORM pg_temp.must((SELECT count(*) = 2 FROM purchases WHERE business_id = b), 'restoring one business failed');
  PERFORM pg_temp.must((SELECT count(*) = 2 FROM purchases WHERE business_id = a), 'restoring b changed a');
END $$;
ROLLBACK;
SELECT 'All checks passed' AS result;
