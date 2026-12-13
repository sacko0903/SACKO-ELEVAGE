const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

let win, db, SQL;
let authenticated = false;
const DB_FILE = () => path.join(app.getPath('userData'), 'sacko-elevage.db.enc');

function encryptAndSave() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Le chiffrement Windows n'est pas disponible. La base n'a pas été enregistrée.");
  const bytes = db.export();
  const encrypted = safeStorage.encryptString(Buffer.from(bytes).toString('base64'));
  fs.writeFileSync(DB_FILE(), encrypted, { mode: 0o600 });
}
function loadDb() {
  const file = DB_FILE();
  if (fs.existsSync(file)) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Impossible de déchiffrer la base : chiffrement système indisponible.");
    const encrypted = fs.readFileSync(file);
    const base64 = safeStorage.decryptString(encrypted);
    db = new SQL.Database(Buffer.from(base64, 'base64'));
  } else {
    db = new SQL.Database();
    db.run(`CREATE TABLE products(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,description TEXT DEFAULT '',price INTEGER NOT NULL DEFAULT 0,stock INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,promo_price INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE users(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,password_hash TEXT NOT NULL);
      CREATE TABLE orders(id INTEGER PRIMARY KEY AUTOINCREMENT,product_name TEXT NOT NULL,quantity INTEGER NOT NULL,customer_name TEXT,customer_phone TEXT,total INTEGER NOT NULL,status TEXT DEFAULT 'Demande WhatsApp',created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
    const defaults = [['phone','22366788357'],['capacity','100'],['promo_enabled','0'],['promo_text','']];
    const stmt = db.prepare('INSERT INTO settings(key,value) VALUES(?,?)');
    defaults.forEach(x => stmt.run(x)); stmt.free();
    encryptAndSave();
  }
}
function rows(sql, params=[]) { const st=db.prepare(sql); st.bind(params); const out=[]; while(st.step()) out.push(st.getAsObject()); st.free(); return out; }
function run(sql, params=[]) { db.run(sql, params); encryptAndSave(); }
function setting(key) { return rows('SELECT value FROM settings WHERE key=?',[key])[0]?.value ?? ''; }
function setSetting(key,value) { db.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,String(value)]); }
function makeWindow() {
  win = new BrowserWindow({ width: 1280, height: 850, minWidth: 900, minHeight: 650, title: 'SACKO ELEVAGE', backgroundColor: '#f7faf5', webPreferences: { preload: path.join(__dirname,'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile('index.html');
  win.webContents.setWindowOpenHandler(({url}) => { if (url.startsWith('https://wa.me/')) shell.openExternal(url); return {action:'deny'}; });
}
app.whenReady().then(async()=>{ SQL=await initSqlJs({locateFile:f=>path.join(__dirname,'node_modules','sql.js','dist',f)}); loadDb(); makeWindow(); });
app.on('window-all-closed',()=>{ if(process.platform!=='darwin') app.quit(); });
app.on('activate',()=>{ if(BrowserWindow.getAllWindows().length===0) makeWindow(); });

ipcMain.handle('setup-status',()=>({configured:rows('SELECT id FROM users WHERE id=1').length>0}));
ipcMain.handle('setup-admin',(_e,password)=>{
  if(rows('SELECT id FROM users WHERE id=1').length) throw new Error('Le compte administrateur existe déjà.');
  if(typeof password!=='string'||password.length<10) throw new Error('Choisissez un mot de passe de 10 caractères minimum.');
  const salt=crypto.randomBytes(16).toString('hex'); const hash=crypto.scryptSync(password,salt,64).toString('hex');
  db.run('INSERT INTO users(id,salt,password_hash) VALUES(1,?,?)',[salt,hash]); encryptAndSave(); authenticated=true; return true;
});
ipcMain.handle('login-admin',(_e,password)=>{
  const u=rows('SELECT salt,password_hash FROM users WHERE id=1')[0]; if(!u) throw new Error('Créez d’abord le compte administrateur.');
  const hash=crypto.scryptSync(String(password),u.salt,64); const expected=Buffer.from(u.password_hash,'hex');
  authenticated=expected.length===hash.length && crypto.timingSafeEqual(expected,hash);
  if(!authenticated) throw new Error('Mot de passe incorrect.'); return true;
});
ipcMain.handle('logout-admin',()=>{authenticated=false;return true;});
ipcMain.handle('get-store',()=>({products:rows('SELECT * FROM products WHERE active=1 ORDER BY id DESC'),phone:setting('phone'),capacity:setting('capacity'),promo:{enabled:setting('promo_enabled')==='1',text:setting('promo_text')}}));
ipcMain.handle('admin-get',()=>{if(!authenticated) throw new Error('Accès administrateur requis.'); return {products:rows('SELECT * FROM products ORDER BY id DESC'),orders:rows('SELECT * FROM orders ORDER BY id DESC LIMIT 100'),phone:setting('phone'),capacity:setting('capacity'),promo:{enabled:setting('promo_enabled')==='1',text:setting('promo_text')}};});
ipcMain.handle('save-product',(_e,p)=>{if(!authenticated)throw new Error('Accès refusé.'); if(!p.name||!Number.isInteger(+p.price)||+p.price<0||!Number.isInteger(+p.stock)||+p.stock<0)throw new Error('Vérifiez le nom, le prix et le stock.'); if(p.id) db.run('UPDATE products SET name=?,description=?,price=?,stock=?,active=?,promo_price=? WHERE id=?',[p.name,p.description||'',+p.price,+p.stock,p.active?1:0,p.promo_price===''||p.promo_price==null?null:+p.promo_price,+p.id]); else db.run('INSERT INTO products(name,description,price,stock,active,promo_price) VALUES(?,?,?,?,?,?)',[p.name,p.description||'',+p.price,+p.stock,p.active?1:0,p.promo_price===''||p.promo_price==null?null:+p.promo_price]); encryptAndSave(); return true;});
ipcMain.handle('delete-product',(_e,id)=>{if(!authenticated)throw new Error('Accès refusé.');db.run('DELETE FROM products WHERE id=?',[+id]);encryptAndSave();return true;});
ipcMain.handle('save-settings',(_e,s)=>{if(!authenticated)throw new Error('Accès refusé.');const phone=String(s.phone||'').replace(/\D/g,'');if(phone.length<8)throw new Error('Numéro WhatsApp invalide.');setSetting('phone',phone);setSetting('capacity',Math.max(1,parseInt(s.capacity,10)||100));setSetting('promo_enabled',s.promo_enabled?'1':'0');setSetting('promo_text',s.promo_text||'');encryptAndSave();return true;});
ipcMain.handle('record-order',(_e,o)=>{db.run('INSERT INTO orders(product_name,quantity,customer_name,customer_phone,total) VALUES(?,?,?,?,?)',[o.product_name,+o.quantity,o.customer_name||'',o.customer_phone||'',+o.total||0]);encryptAndSave();return true;});
ipcMain.handle('backup-db',()=>{if(!authenticated)throw new Error('Accès refusé.');const file=path.join(app.getPath('documents'),'SACKO_ELEVAGE_sauvegarde.db.enc');fs.copyFileSync(DB_FILE(),file);return file;});
