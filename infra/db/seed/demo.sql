-- Synthetic local inventory only. Seed is repeatable and never includes traveler accounts.
INSERT INTO users (id, email, password_hash, full_name, role) VALUES
  ('00000000-0000-4000-8000-000000000101', 'demo-manager@example.test', '$2b$12$/Axa9mgmTsbbXFKIxDu34.C4mZaWxEbdfgj.NAxV1FxIhUgOSq8b2', 'Demo Property Manager', 'property_manager')
ON CONFLICT (id) DO NOTHING;

INSERT INTO properties (id, manager_id, name, slug, description, city, country_code, timezone) VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 'Ubud Garden Stay', 'ubud-garden-stay', 'A quiet garden hotel near central Ubud with a small pool and breakfast terrace.', 'Ubud, Bali', 'ID', 'Asia/Makassar'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101', 'Seminyak Coast House', 'seminyak-coast-house', 'A relaxed coastal stay a short walk from Seminyak beach and cafes.', 'Seminyak, Bali', 'ID', 'Asia/Makassar'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000101', 'Panaji River Rooms', 'panaji-river-rooms', 'Bright guest rooms overlooking the Mandovi river in the heart of Panaji.', 'Panaji, Goa', 'IN', 'Asia/Kolkata')
ON CONFLICT (id) DO NOTHING;

INSERT INTO room_types (id, property_id, name, capacity, sellable_units) VALUES
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201', 'Garden Queen', 2, 4),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000201', 'Family Courtyard Room', 4, 2),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-000000000202', 'Coast King', 2, 3),
  ('00000000-0000-4000-8000-000000000304', '00000000-0000-4000-8000-000000000203', 'River View Double', 2, 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO rate_plans (id, room_type_id, name, currency, nightly_minor_units, cancellation_terms) VALUES
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000301', 'Flexible breakfast rate', 'IDR', 850000, '{"refundable":true,"deadlineDays":2}'::jsonb),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000302', 'Family breakfast rate', 'IDR', 1450000, '{"refundable":true,"deadlineDays":2}'::jsonb),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000303', 'Coast flexible rate', 'IDR', 1250000, '{"refundable":true,"deadlineDays":3}'::jsonb),
  ('00000000-0000-4000-8000-000000000404', '00000000-0000-4000-8000-000000000304', 'River view breakfast', 'INR', 680000, '{"refundable":true,"deadlineDays":1}'::jsonb)
ON CONFLICT (id) DO NOTHING;
