-- =====================================================================
-- FarmaGestor: 132 productos de prueba
-- Datos inventados con precios aproximados de farmacias en México (2026).
--
-- Cómo usarlo en DBeaver: abre un editor SQL sobre la base "farmagestor",
-- pega todo y presiona Alt+X (ejecutar script).
--
-- Se guardan en la farmacia del gerente con usuario 'gerente'. Si tu
-- gerente es otro, cámbialo en las DOS partes donde dice 'gerente' entre
-- comillas. Sirve su usuario (con el que entra a la app) o su nombre.
-- No importan las mayúsculas.
--
-- Se puede correr varias veces: si un código de barras ya existe en esa
-- farmacia, ese producto se salta (no se duplica).
-- Los códigos empiezan con 2: ese rango es de uso interno, así que nunca
-- chocan con el código de una caja real que escanees después.
--
-- Incluye: 18 en su mínimo o abajo (salen en Por reabastecer),
-- 4 agotados, 17 antibióticos y 2 desactivados.
-- =====================================================================
WITH g AS (SELECT 'gerente'::text AS quien),  -- <== 1 de 2: usuario (o nombre) de tu gerente
farmacia AS (
  SELECT u.farmacia_id AS id, u.id AS usuario_id
  FROM usuarios u, g
  WHERE u.rol = 'GERENTE' AND (u.usuario = lower(g.quien) OR lower(u.nombre) LIKE lower(g.quien) || '%')
  ORDER BY (u.usuario = lower(g.quien)) DESC
  LIMIT 1
),
datos (nombre, sustancia_activa, concentracion, presentacion, categoria, codigo_barras, precio, existencia, stock_minimo, requiere_receta, es_antibiotico, activo) AS (
  VALUES
    ('Tempra', 'Paracetamol', '500 mg', 'Tabletas, caja con 20', 'Analgésico', '2750000000019', 72.00, 25, 8, false, false, true),
    ('Paracetamol genérico', 'Paracetamol', '500 mg', 'Tabletas, caja con 10', 'Analgésico', '2750000000026', 19.00, 60, 15, false, false, true),
    ('Paracetamol genérico', 'Paracetamol', '750 mg', 'Tabletas, caja con 10', 'Analgésico', '2750000000033', 24.00, 30, 10, false, false, true),
    ('Tempra Infantil', 'Paracetamol', '160 mg/5 ml', 'Suspensión, frasco 120 ml', 'Analgésico', '2750000000040', 89.00, 12, 5, false, false, true),
    ('Advil', 'Ibuprofeno', '200 mg', 'Tabletas, caja con 24', 'Antiinflamatorio', '2750000000057', 98.00, 18, 6, false, false, true),
    ('Ibuprofeno genérico', 'Ibuprofeno', '400 mg', 'Tabletas, caja con 10', 'Antiinflamatorio', '2750000000064', 22.00, 45, 12, false, false, true),
    ('Ibuprofeno infantil genérico', 'Ibuprofeno', '100 mg/5 ml', 'Suspensión, frasco 120 ml', 'Antiinflamatorio', '2750000000071', 38.00, 10, 4, false, false, true),
    ('Naproxeno genérico', 'Naproxeno', '250 mg', 'Tabletas, caja con 30', 'Antiinflamatorio', '2750000000088', 32.00, 3, 8, false, false, true),
    ('Flanax', 'Naproxeno sódico', '275 mg', 'Tabletas, caja con 20', 'Antiinflamatorio', '2750000000095', 115.00, 9, 5, false, false, true),
    ('Voltaren', 'Diclofenaco sódico', '50 mg', 'Grageas, caja con 20', 'Antiinflamatorio', '2750000000101', 145.00, 7, 4, true, false, true),
    ('Diclofenaco genérico', 'Diclofenaco sódico', '100 mg', 'Tabletas, caja con 20', 'Antiinflamatorio', '2750000000118', 35.00, 22, 8, true, false, true),
    ('Voltaren Emulgel', 'Diclofenaco dietilamina', '1.16 %', 'Gel, tubo 60 g', 'Antiinflamatorio', '2750000000125', 189.00, 6, 3, false, false, true),
    ('Neo-Melubrina', 'Metamizol sódico', '500 mg', 'Tabletas, caja con 10', 'Analgésico', '2750000000132', 68.00, 14, 5, false, false, true),
    ('Metamizol genérico', 'Metamizol sódico', '500 mg', 'Tabletas, caja con 10', 'Analgésico', '2750000000149', 21.00, 0, 10, false, false, true),
    ('Aspirina', 'Ácido acetilsalicílico', '500 mg', 'Tabletas, caja con 20', 'Analgésico', '2750000000156', 62.00, 20, 6, false, false, true),
    ('Ketorolaco genérico', 'Ketorolaco trometamina', '10 mg', 'Tabletas, caja con 10', 'Analgésico', '2750000000163', 29.00, 16, 6, true, false, true),
    ('Dolo-Neurobión', 'Diclofenaco, tiamina, piridoxina, cianocobalamina', '50 mg / 50 mg / 50 mg / 1 mg', 'Tabletas, caja con 30', 'Analgésico', '2750000000170', 285.00, 5, 4, true, false, true),
    ('Tramadol genérico', 'Tramadol', '50 mg', 'Cápsulas, caja con 10', 'Analgésico', '2750000000187', 85.00, 4, 3, true, false, true),
    ('Celebrex', 'Celecoxib', '200 mg', 'Cápsulas, caja con 10', 'Antiinflamatorio', '2750000000194', 389.00, 3, 3, true, false, true),
    ('XL-3', 'Paracetamol, clorfenamina, fenilefrina', '500 mg / 2 mg / 5 mg', 'Tabletas, caja con 12', 'Antigripal', '2750000000200', 64.00, 24, 8, false, false, true),
    ('Tabcin Active', 'Paracetamol, clorfenamina, fenilefrina', '500 mg / 2 mg / 10 mg', 'Tabletas efervescentes, caja con 12', 'Antigripal', '2750000000217', 75.00, 15, 6, false, false, true),
    ('Theraflu Día', 'Paracetamol, fenilefrina', '650 mg / 10 mg', 'Sobres, caja con 6', 'Antigripal', '2750000000224', 155.00, 7, 4, false, false, true),
    ('Desenfriol-D', 'Paracetamol, clorfenamina, fenilefrina', '500 mg / 2 mg / 5 mg', 'Tabletas, caja con 24', 'Antigripal', '2750000000231', 68.00, 2, 6, false, false, true),
    ('Antigripal genérico', 'Paracetamol, clorfenamina, fenilefrina', '300 mg / 2 mg / 5 mg', 'Cápsulas, caja con 12', 'Antigripal', '2750000000248', 28.00, 35, 10, false, false, true),
    ('Ambroxol genérico', 'Ambroxol', '30 mg/5 ml', 'Jarabe, frasco 120 ml', 'Respiratorio', '2750000000255', 36.00, 18, 6, false, false, true),
    ('Mucosolvan Infantil', 'Ambroxol', '15 mg/5 ml', 'Jarabe, frasco 120 ml', 'Respiratorio', '2750000000262', 135.00, 6, 3, false, false, true),
    ('Bisolvon', 'Bromhexina', '4 mg/5 ml', 'Jarabe, frasco 120 ml', 'Respiratorio', '2750000000279', 128.00, 5, 3, false, false, true),
    ('Dextrometorfano genérico', 'Dextrometorfano', '15 mg/5 ml', 'Jarabe, frasco 120 ml', 'Respiratorio', '2750000000286', 45.00, 9, 4, false, false, true),
    ('Salbutamol genérico', 'Salbutamol', '100 mcg por dosis', 'Inhalador, 200 dosis', 'Respiratorio', '2750000000293', 95.00, 8, 4, true, false, true),
    ('Ventolin', 'Salbutamol', '100 mcg por dosis', 'Inhalador, 200 dosis', 'Respiratorio', '2750000000309', 215.00, 4, 3, true, false, true),
    ('Montelukast genérico', 'Montelukast', '10 mg', 'Tabletas, caja con 30', 'Respiratorio', '2750000000316', 155.00, 5, 3, true, false, true),
    ('Vick VapoRub', 'Alcanfor, mentol, aceite de eucalipto', '4.8 % / 2.6 % / 1.2 %', 'Ungüento, frasco 50 g', 'Respiratorio', '2750000000323', 79.00, 20, 6, false, false, true),
    ('Clarityne', 'Loratadina', '10 mg', 'Tabletas, caja con 10', 'Antihistamínico', '2750000000330', 175.00, 6, 3, false, false, true),
    ('Loratadina genérico', 'Loratadina', '10 mg', 'Tabletas, caja con 20', 'Antihistamínico', '2750000000347', 34.00, 40, 10, false, false, true),
    ('Loratadina jarabe genérico', 'Loratadina', '5 mg/5 ml', 'Jarabe, frasco 60 ml', 'Antihistamínico', '2750000000354', 39.00, 10, 4, false, false, true),
    ('Cetirizina genérico', 'Cetirizina', '10 mg', 'Tabletas, caja con 10', 'Antihistamínico', '2750000000361', 32.00, 22, 6, false, false, true),
    ('Allegra', 'Fexofenadina', '120 mg', 'Tabletas, caja con 10', 'Antihistamínico', '2750000000378', 265.00, 4, 3, false, false, true),
    ('Clorfenamina genérico', 'Clorfenamina', '4 mg', 'Tabletas, caja con 20', 'Antihistamínico', '2750000000385', 18.00, 1, 5, false, false, true),
    ('Omeprazol genérico', 'Omeprazol', '20 mg', 'Cápsulas, caja con 14', 'Gastrointestinal', '2750000000392', 32.00, 50, 12, false, false, true),
    ('Ozoken', 'Omeprazol', '20 mg', 'Cápsulas, caja con 14', 'Gastrointestinal', '2750000000408', 189.00, 7, 4, false, false, true),
    ('Pantoprazol genérico', 'Pantoprazol', '40 mg', 'Tabletas, caja con 14', 'Gastrointestinal', '2750000000415', 58.00, 12, 5, true, false, true),
    ('Melox Plus', 'Hidróxido de aluminio, hidróxido de magnesio, simeticona', '3.7 g / 4 g / 0.5 g por 100 ml', 'Suspensión, frasco 360 ml', 'Gastrointestinal', '2750000000422', 128.00, 10, 4, false, false, true),
    ('Sal de Uvas Picot', 'Bicarbonato de sodio, ácido cítrico', '5 g por sobre', 'Sobres, caja con 12', 'Gastrointestinal', '2750000000439', 62.00, 25, 8, false, false, true),
    ('Pepto-Bismol', 'Subsalicilato de bismuto', '262 mg/15 ml', 'Suspensión, frasco 236 ml', 'Gastrointestinal', '2750000000446', 145.00, 8, 4, false, false, true),
    ('Loperamida genérico', 'Loperamida', '2 mg', 'Tabletas, caja con 12', 'Gastrointestinal', '2750000000453', 25.00, 14, 5, false, false, true),
    ('Imodium', 'Loperamida', '2 mg', 'Tabletas, caja con 12', 'Gastrointestinal', '2750000000460', 98.00, 3, 3, false, false, true),
    ('Butilhioscina genérico', 'Butilhioscina', '10 mg', 'Tabletas, caja con 20', 'Gastrointestinal', '2750000000477', 38.00, 18, 6, false, false, true),
    ('Buscapina', 'Butilhioscina', '10 mg', 'Grageas, caja con 20', 'Gastrointestinal', '2750000000484', 135.00, 6, 4, false, false, true),
    ('Metoclopramida genérico', 'Metoclopramida', '10 mg', 'Tabletas, caja con 20', 'Gastrointestinal', '2750000000491', 26.00, 9, 4, true, false, true),
    ('Senósidos genérico', 'Senósidos A y B', '8.6 mg', 'Tabletas, caja con 20', 'Gastrointestinal', '2750000000507', 45.00, 0, 4, false, false, true),
    ('Floratil', 'Saccharomyces boulardii', '200 mg', 'Cápsulas, caja con 6', 'Gastrointestinal', '2750000000514', 158.00, 6, 3, false, false, true),
    ('Electrolit Fresa', 'Electrolitos orales', 'Sodio, potasio y glucosa', 'Solución, botella 625 ml', 'Hidratación', '2750000000521', 28.00, 48, 12, false, false, true),
    ('Vida Suero Oral', 'Electrolitos orales', 'Sodio, potasio y glucosa', 'Solución, botella 500 ml', 'Hidratación', '2750000000538', 22.00, 30, 10, false, false, true),
    ('Ranitidina genérico', 'Ranitidina', '150 mg', 'Tabletas, caja con 20', 'Gastrointestinal', '2750000000545', 25.00, 0, 5, false, false, false),
    ('Amoxil', 'Amoxicilina', '500 mg', 'Cápsulas, caja con 12', 'Antibiótico', '2750000000552', 295.00, 5, 3, true, true, true),
    ('Amoxicilina genérico', 'Amoxicilina', '500 mg', 'Cápsulas, caja con 12', 'Antibiótico', '2750000000569', 45.00, 30, 10, true, true, true),
    ('Amoxicilina suspensión genérico', 'Amoxicilina', '250 mg/5 ml', 'Polvo para suspensión, frasco 75 ml', 'Antibiótico', '2750000000576', 52.00, 12, 5, true, true, true),
    ('Augmentin', 'Amoxicilina, ácido clavulánico', '875 mg / 125 mg', 'Tabletas, caja con 14', 'Antibiótico', '2750000000583', 520.00, 3, 3, true, true, true),
    ('Amoxicilina con clavulanato genérico', 'Amoxicilina, ácido clavulánico', '875 mg / 125 mg', 'Tabletas, caja con 14', 'Antibiótico', '2750000000590', 165.00, 10, 5, true, true, true),
    ('Azitromicina genérico', 'Azitromicina', '500 mg', 'Tabletas, caja con 3', 'Antibiótico', '2750000000606', 68.00, 15, 6, true, true, true),
    ('Ciprofloxacino genérico', 'Ciprofloxacino', '500 mg', 'Tabletas, caja con 14', 'Antibiótico', '2750000000613', 62.00, 12, 5, true, true, true),
    ('Cefalexina genérico', 'Cefalexina', '500 mg', 'Cápsulas, caja con 20', 'Antibiótico', '2750000000620', 75.00, 2, 5, true, true, true),
    ('Bactrim', 'Trimetoprima, sulfametoxazol', '160 mg / 800 mg', 'Tabletas, caja con 14', 'Antibiótico', '2750000000637', 175.00, 4, 3, true, true, true),
    ('Trimetoprima con sulfametoxazol genérico', 'Trimetoprima, sulfametoxazol', '160 mg / 800 mg', 'Tabletas, caja con 14', 'Antibiótico', '2750000000644', 38.00, 16, 6, true, true, true),
    ('Clindamicina genérico', 'Clindamicina', '300 mg', 'Cápsulas, caja con 16', 'Antibiótico', '2750000000651', 120.00, 6, 4, true, true, true),
    ('Doxiciclina genérico', 'Doxiciclina', '100 mg', 'Cápsulas, caja con 10', 'Antibiótico', '2750000000668', 72.00, 0, 3, true, true, true),
    ('Claritromicina genérico', 'Claritromicina', '500 mg', 'Tabletas, caja con 10', 'Antibiótico', '2750000000675', 145.00, 5, 3, true, true, true),
    ('Macrodantina', 'Nitrofurantoína', '100 mg', 'Cápsulas, caja con 40', 'Antibiótico', '2750000000682', 365.00, 3, 2, true, true, true),
    ('Levofloxacino genérico', 'Levofloxacino', '500 mg', 'Tabletas, caja con 7', 'Antibiótico', '2750000000699', 98.00, 7, 4, true, true, true),
    ('Benzetacil', 'Bencilpenicilina benzatínica', '1,200,000 UI', 'Polvo para suspensión inyectable, frasco ámpula', 'Antibiótico', '2750000000705', 115.00, 4, 3, true, true, true),
    ('Sophixin Ofteno', 'Ciprofloxacino', '0.3 %', 'Solución oftálmica, gotero 5 ml', 'Antibiótico', '2750000000712', 168.00, 3, 2, true, true, true),
    ('Fluconazol genérico', 'Fluconazol', '150 mg', 'Cápsulas, caja con 1', 'Antimicótico', '2750000000729', 35.00, 14, 5, true, false, true),
    ('Lamisil', 'Terbinafina', '1 %', 'Crema, tubo 30 g', 'Antimicótico', '2750000000736', 245.00, 4, 3, false, false, true),
    ('Clotrimazol genérico', 'Clotrimazol', '1 %', 'Crema, tubo 20 g', 'Antimicótico', '2750000000743', 32.00, 12, 5, false, false, true),
    ('Albendazol genérico', 'Albendazol', '200 mg', 'Tabletas, caja con 2', 'Antiparasitario', '2750000000750', 22.00, 25, 8, false, false, true),
    ('Vermox', 'Mebendazol', '100 mg', 'Tabletas, caja con 6', 'Antiparasitario', '2750000000767', 98.00, 6, 3, false, false, true),
    ('Nitazoxanida genérico', 'Nitazoxanida', '500 mg', 'Tabletas, caja con 6', 'Antiparasitario', '2750000000774', 75.00, 8, 4, true, false, true),
    ('Losartán genérico', 'Losartán potásico', '50 mg', 'Tabletas, caja con 30', 'Antihipertensivo', '2750000000781', 48.00, 35, 10, true, false, true),
    ('Cozaar', 'Losartán potásico', '50 mg', 'Tabletas, caja con 30', 'Antihipertensivo', '2750000000798', 640.00, 2, 3, true, false, true),
    ('Enalapril genérico', 'Enalapril', '10 mg', 'Tabletas, caja con 30', 'Antihipertensivo', '2750000000804', 32.00, 20, 8, true, false, true),
    ('Amlodipino genérico', 'Amlodipino', '5 mg', 'Tabletas, caja con 30', 'Antihipertensivo', '2750000000811', 45.00, 18, 6, true, false, true),
    ('Captopril genérico', 'Captopril', '25 mg', 'Tabletas, caja con 30', 'Antihipertensivo', '2750000000828', 28.00, 12, 5, true, false, true),
    ('Metoprolol genérico', 'Metoprolol', '100 mg', 'Tabletas, caja con 20', 'Antihipertensivo', '2750000000835', 42.00, 9, 5, true, false, true),
    ('Hidroclorotiazida genérico', 'Hidroclorotiazida', '25 mg', 'Tabletas, caja con 20', 'Antihipertensivo', '2750000000842', 25.00, 4, 5, true, false, true),
    ('Aspirina Protect', 'Ácido acetilsalicílico', '100 mg', 'Tabletas, caja con 28', 'Cardiovascular', '2750000000859', 118.00, 8, 4, false, false, true),
    ('Atorvastatina genérico', 'Atorvastatina', '20 mg', 'Tabletas, caja con 30', 'Cardiovascular', '2750000000866', 95.00, 15, 5, true, false, true),
    ('Lipitor', 'Atorvastatina', '20 mg', 'Tabletas, caja con 15', 'Cardiovascular', '2750000000873', 690.00, 2, 2, true, false, true),
    ('Clopidogrel genérico', 'Clopidogrel', '75 mg', 'Tabletas, caja con 28', 'Cardiovascular', '2750000000880', 120.00, 6, 3, true, false, true),
    ('Metformina genérico', 'Metformina', '850 mg', 'Tabletas, caja con 30', 'Antidiabético', '2750000000897', 35.00, 40, 12, true, false, true),
    ('Glucophage', 'Metformina', '850 mg', 'Tabletas, caja con 30', 'Antidiabético', '2750000000903', 185.00, 6, 4, true, false, true),
    ('Glibenclamida genérico', 'Glibenclamida', '5 mg', 'Tabletas, caja con 50', 'Antidiabético', '2750000000910', 30.00, 14, 6, true, false, true),
    ('Januvia', 'Sitagliptina', '100 mg', 'Tabletas, caja con 28', 'Antidiabético', '2750000000927', 1180.00, 1, 2, true, false, true),
    ('Clonazepam genérico', 'Clonazepam', '2 mg', 'Tabletas, caja con 30', 'Sistema nervioso', '2750000000934', 95.00, 5, 3, true, false, true),
    ('Rivotril', 'Clonazepam', '2 mg', 'Tabletas, caja con 30', 'Sistema nervioso', '2750000000941', 410.00, 2, 2, true, false, true),
    ('Sertralina genérico', 'Sertralina', '50 mg', 'Tabletas, caja con 14', 'Sistema nervioso', '2750000000958', 85.00, 8, 4, true, false, true),
    ('Pregabalina genérico', 'Pregabalina', '75 mg', 'Cápsulas, caja con 14', 'Sistema nervioso', '2750000000965', 165.00, 0, 3, true, false, true),
    ('Dramamine', 'Dimenhidrinato', '50 mg', 'Tabletas, caja con 12', 'Sistema nervioso', '2750000000972', 48.00, 3, 3, false, false, false),
    ('Levotiroxina genérico', 'Levotiroxina sódica', '100 mcg', 'Tabletas, caja con 50', 'Hormonal', '2750000000989', 85.00, 10, 4, true, false, true),
    ('Prednisona genérico', 'Prednisona', '5 mg', 'Tabletas, caja con 20', 'Hormonal', '2750000000996', 28.00, 12, 5, true, false, true),
    ('Microgynon', 'Levonorgestrel, etinilestradiol', '0.15 mg / 0.03 mg', 'Grageas, caja con 21', 'Hormonal', '2750000001009', 165.00, 4, 3, true, false, true),
    ('Redoxon', 'Ácido ascórbico', '1 g', 'Tabletas efervescentes, tubo con 10', 'Vitaminas y suplementos', '2750000001016', 80.00, 14, 5, false, false, true),
    ('Vitamina C genérico', 'Ácido ascórbico', '500 mg', 'Tabletas masticables, frasco con 100', 'Vitaminas y suplementos', '2750000001023', 85.00, 10, 4, false, false, true),
    ('Complejo B genérico', 'Tiamina, piridoxina, cianocobalamina', '100 mg / 5 mg / 50 mcg', 'Tabletas, caja con 30', 'Vitaminas y suplementos', '2750000001030', 45.00, 16, 5, false, false, true),
    ('Centrum Adultos', 'Multivitamínico con minerales', 'Dosis diaria', 'Tabletas, frasco con 30', 'Vitaminas y suplementos', '2750000001047', 245.00, 5, 3, false, false, true),
    ('Ácido fólico genérico', 'Ácido fólico', '5 mg', 'Tabletas, caja con 20', 'Vitaminas y suplementos', '2750000001054', 25.00, 12, 5, false, false, true),
    ('Caltrate 600+D', 'Carbonato de calcio, colecalciferol', '600 mg / 400 UI', 'Tabletas, frasco con 60', 'Vitaminas y suplementos', '2750000001061', 289.00, 4, 3, false, false, true),
    ('Sulfato ferroso genérico', 'Sulfato ferroso', '200 mg', 'Tabletas, caja con 30', 'Vitaminas y suplementos', '2750000001078', 28.00, 9, 4, false, false, true),
    ('Hidrocortisona genérico', 'Hidrocortisona', '1 %', 'Crema, tubo 20 g', 'Dermatológico', '2750000001085', 38.00, 8, 4, false, false, true),
    ('Bepanthen', 'Dexpantenol', '5 %', 'Pomada, tubo 30 g', 'Dermatológico', '2750000001092', 155.00, 6, 3, false, false, true),
    ('Caladryl', 'Calamina, difenhidramina', '8 % / 1 %', 'Loción, frasco 180 ml', 'Dermatológico', '2750000001108', 128.00, 5, 3, false, false, true),
    ('Aciclovir crema genérico', 'Aciclovir', '5 %', 'Crema, tubo 10 g', 'Dermatológico', '2750000001115', 45.00, 7, 4, false, false, true),
    ('Protector solar FPS 50', 'Avobenzona, octocrileno', 'FPS 50', 'Crema, tubo 120 ml', 'Dermatológico', '2750000001122', 265.00, 4, 3, false, false, true),
    ('Lágrimas artificiales genérico', 'Hipromelosa', '0.5 %', 'Solución oftálmica, gotero 15 ml', 'Oftálmico', '2750000001139', 58.00, 10, 4, false, false, true),
    ('Visine Original', 'Tetrahidrozolina', '0.05 %', 'Solución oftálmica, gotero 15 ml', 'Oftálmico', '2750000001146', 115.00, 6, 3, false, false, true),
    ('Alcohol etílico', 'Alcohol etílico', '70 %', 'Frasco 500 ml', 'Material de curación', '2750000001153', 42.00, 20, 6, false, false, true),
    ('Agua oxigenada', 'Peróxido de hidrógeno', '3 %', 'Frasco 480 ml', 'Material de curación', '2750000001160', 28.00, 15, 5, false, false, true),
    ('Algodón absorbente', 'Algodón', '100 % algodón', 'Bolsa 100 g', 'Material de curación', '2750000001177', 35.00, 12, 4, false, false, true),
    ('Gasas estériles', 'Gasa de algodón', '10 x 10 cm', 'Sobres, caja con 10', 'Material de curación', '2750000001184', 48.00, 8, 4, false, false, true),
    ('Curitas', 'Venda adhesiva', 'Tamaño estándar', 'Caja con 20', 'Material de curación', '2750000001191', 45.00, 25, 6, false, false, true),
    ('Venda elástica', 'Algodón y elastano', '10 cm x 5 m', 'Rollo', 'Material de curación', '2750000001207', 38.00, 6, 3, false, false, true),
    ('Jeringa desechable', 'Polipropileno', '5 ml', 'Pieza con aguja 21G', 'Material de curación', '2750000001214', 6.00, 100, 30, false, false, true),
    ('Cubrebocas tricapa', 'Polipropileno', 'Tricapa', 'Caja con 50', 'Material de curación', '2750000001221', 95.00, 10, 4, false, false, true),
    ('Gel antibacterial', 'Alcohol etílico', '70 %', 'Frasco 250 ml', 'Higiene personal', '2750000001238', 39.00, 15, 5, false, false, true),
    ('Sensodyne Repara', 'Fluoruro de sodio', '1450 ppm', 'Pasta dental, tubo 100 g', 'Higiene personal', '2750000001245', 115.00, 7, 3, false, false, true),
    ('Pañales etapa 3', 'Celulosa y gel absorbente', 'Etapa 3 (6 a 11 kg)', 'Paquete con 40', 'Bebés', '2750000001252', 245.00, 6, 3, false, false, true),
    ('Toallitas húmedas', 'Agua y aloe vera', 'Sin alcohol', 'Paquete con 80', 'Bebés', '2750000001269', 48.00, 12, 4, false, false, true),
    ('Fórmula infantil etapa 1', 'Leche en polvo', 'Etapa 1 (0 a 6 meses)', 'Lata 800 g', 'Bebés', '2750000001276', 420.00, 3, 3, false, false, true),
    ('Preservativos Sico', 'Látex', 'Lubricado', 'Caja con 3', 'Salud sexual', '2750000001283', 58.00, 20, 6, false, false, true),
    ('Prueba de embarazo', 'Prueba rápida de hCG', '25 mUI/ml', 'Pieza', 'Salud sexual', '2750000001290', 55.00, 10, 4, false, false, true),
    ('Postday', 'Levonorgestrel', '0.75 mg', 'Tabletas, caja con 2', 'Salud sexual', '2750000001306', 145.00, 5, 3, false, false, true),
    ('Sildenafil genérico', 'Sildenafil', '50 mg', 'Tabletas, caja con 4', 'Salud sexual', '2750000001313', 95.00, 8, 4, true, false, true),
    ('Viagra', 'Sildenafil', '100 mg', 'Tabletas, caja con 1', 'Salud sexual', '2750000001320', 380.00, 2, 2, true, false, true)
),
nuevos AS (
  INSERT INTO productos (farmacia_id, nombre, sustancia_activa, concentracion, presentacion, categoria, codigo_barras, precio, existencia, stock_minimo, requiere_receta, es_antibiotico, activo)
  SELECT f.id, d.nombre, d.sustancia_activa, d.concentracion, d.presentacion, d.categoria, d.codigo_barras, d.precio, d.existencia, d.stock_minimo, d.requiere_receta, d.es_antibiotico, d.activo
  FROM datos d
  CROSS JOIN farmacia f
  ON CONFLICT (farmacia_id, codigo_barras) WHERE codigo_barras IS NOT NULL DO NOTHING
  RETURNING id, farmacia_id, existencia
)
-- Igual que cuando se da de alta en la app: queda la "Existencia inicial" en el historial.
INSERT INTO movimientos_inventario (farmacia_id, producto_id, tipo, cantidad, existencia_despues, motivo, usuario_id)
SELECT n.farmacia_id, n.id, 'ALTA'::tipo_movimiento, n.existencia, n.existencia, 'Existencia inicial', f.usuario_id
FROM nuevos n
CROSS JOIN farmacia f
WHERE n.existencia > 0;
-- Para confirmar: cuántos productos tiene ahora esa farmacia.
WITH g AS (SELECT 'gerente'::text AS quien)  -- <== 2 de 2: usuario (o nombre) de tu gerente
SELECT count(*) AS productos_en_la_farmacia
FROM productos
WHERE farmacia_id = (
  SELECT u.farmacia_id FROM usuarios u, g
  WHERE u.rol = 'GERENTE' AND (u.usuario = lower(g.quien) OR lower(u.nombre) LIKE lower(g.quien) || '%')
  ORDER BY (u.usuario = lower(g.quien)) DESC
  LIMIT 1
);
