CREATE TABLE users(id SERIAL PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN('customer','seller','admin')),created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE products(id SERIAL PRIMARY KEY,seller_id INT REFERENCES users(id),name TEXT NOT NULL,
 category TEXT NOT NULL,emoji TEXT DEFAULT '📦',price_cents INT NOT NULL CHECK(price_cents>0),
 stock INT NOT NULL CHECK(stock>=0),created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX idx_products_name ON products(lower(name));
CREATE TABLE orders(id SERIAL PRIMARY KEY,user_id INT NOT NULL REFERENCES users(id),total_cents INT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','paid','refunded')),
 idem_key TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),UNIQUE(user_id,idem_key));
CREATE TABLE order_items(id SERIAL PRIMARY KEY,order_id INT REFERENCES orders(id),product_id INT REFERENCES products(id),
 qty INT NOT NULL CHECK(qty>0),price_cents INT NOT NULL);
CREATE TABLE payment_events(event_id TEXT PRIMARY KEY,order_id INT,received_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE refunds(order_id INT PRIMARY KEY REFERENCES orders(id),created_at TIMESTAMPTZ DEFAULT now());
INSERT INTO products(name,category,emoji,price_cents,stock) VALUES
('Handloom Cotton Kurta','fashion','👕',129900,25),('Brass Diya Set','home','🪔',49900,40),
('Wireless Earbuds','electronics','🎧',199900,15),('Masala Chai Box','grocery','🍵',34900,60),
('Yoga Mat Pro','fitness','🧘',89900,20),('Limited Edition Sneakers (LAST 1)','fashion','👟',499900,1),
('Smart LED Lamp','electronics','💡',69900,30),('Terracotta Planter','home','🪴',29900,50);
