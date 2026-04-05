require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const initSqlJs = require('sql.js');
const app = express();
const PORT = process.env.PORT || 3001;

const DB_PATH = path.join(__dirname, 'data', 'awwal.db');

let db;
async function initDB() {
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }
  db.run(`
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, hide_name INTEGER DEFAULT 0,
      email TEXT, content TEXT NOT NULL, approved INTEGER DEFAULT 0, pinned INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  db.run(`CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT);`);
  db.run(`CREATE TABLE IF NOT EXISTS admin_users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT);`);

  // Seed admin
  const admins = db.exec("SELECT COUNT(*) as c FROM admin_users");
  const adminCount = admins[0] ? admins[0].values[0][0] : 0;
  if (adminCount === 0) {
    db.run("INSERT INTO admin_users (username, password) VALUES (?, ?)", [
      process.env.ADMIN_USERNAME || 'admin',
      bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'admin123', 10)
    ]);
  }

  // Seed settings
  const defaults = [['site_title','يا ليت'],['site_description','أشياء ندمت عليها وأشياء تمنيت لو فعلتها'],['require_approval','0'],['require_email','0']];
  const stmt = db.prepare("INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)");
  defaults.forEach(([k,v]) => { stmt.run([k,v]); });
  stmt.free();

  // Seed stories
  const storyCount = db.exec("SELECT COUNT(*) as c FROM stories");
  const sc = storyCount[0] ? storyCount[0].values[0][0] : 0;
  if (sc === 0) {
    const is = db.prepare("INSERT INTO stories (name, hide_name, content, approved, pinned, created_at) VALUES (?, ?, ?, 1, ?, ?)");
    const stories = [
      ['فهد العتيبي', 0, 'أول مرة أركب الطائرة كان عمري 12 سنة، قلبي يدق بجنون والمضيفة تبتسم وتقول "لا تقلق يا بطل"', 1, '2024-03-15 10:00:00'],
      ['مجهول', 1, 'أول مرة أسوي فلوظ جاهز من الصفر، حرقته 3 مرات قبل ما يطلع شكله مقبول، بس أهلي أكلوه كأنه أفضل أكلة بالعالم', 0, '2024-03-15 11:30:00'],
      ['نورة الشمري', 0, 'أول مرة أقود السيارة لوحدي، طريق مافيه أحد وقلبي يطير من الفرحة والخوف في نفس الوقت', 0, '2024-03-14 09:00:00'],
      ['خالد الحربي', 0, 'أول مرة أسافر برا السعودية، وصلت تركيا والجو برد والدنيا ثلج، أول مرة أشوف ثلج بعيوني', 1, '2024-03-14 14:00:00'],
      ['سارة القحطاني', 0, 'أول مرة أتخرج من الجامعة، دمعت عيني وأمي تصورني وأبويا يقول "الحمد لله يا بنت"', 0, '2024-03-13 16:00:00'],
      ['مجهول', 1, 'أول مرة أعمل مقابلة وظيفية، صوتي يرتجف وكنت أحفظ الأسئلة وإجاباتها من يوتيوب', 0, '2024-03-13 10:00:00'],
      ['عبدالله المطيري', 0, 'أول مرة ألعب كرة قدم في ملعب حقيقي، شعرت أني نجم الدوري مباشرة وإن كان الفريق الخصم فاز علينا 6-0', 0, '2024-03-12 17:00:00'],
      ['ريم الدوسري', 0, 'أول مرة أكتب قصة قصيرة ونشرتها في تويتر، الردود كانت أحلى ما فيها، أحسست إن في أحد يسمعني', 0, '2024-03-12 08:00:00'],
      ['سلطان العنزي', 0, 'أول مرة أصوم رمضان كامل وأنا صغير، آخر يوم كنت أعد الثواني لأذان المغرب', 1, '2024-03-11 19:00:00'],
      ['مجهول', 1, 'أول مرة أشتري بيت بأسمي، بكيت وأنا أوقع العقد، حسيت إن الدنيا تغيرت', 0, '2024-03-11 11:00:00'],
    ];
    stories.forEach(s => is.run(s));
    is.free();
  }
  saveDB();
}

function saveDB() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

// Query helpers for sql.js
function queryAll(sql, params = []) {
  const results = db.exec(sql, params);
  if (!results.length) return [];
  const cols = results[0].columns;
  return results[0].values.map(row => {
    const obj = {};
    cols.forEach((c, i) => obj[c] = row[i]);
    return obj;
  });
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows[0] || null;
}

function runSql(sql, params = []) {
  db.run(sql, params);
  saveDB();
}

function getSetting(key) {
  const row = queryOne('SELECT value FROM site_settings WHERE key = ?', [key]);
  return row ? row.value : null;
}
function setSetting(key, value) {
  runSql('INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)', [key, value]);
}

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({ secret: 'awwal-secret-2024', resave: false, saveUninitialized: false }));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

function requireAuth(req, res, next) {
  if (req.session.adminId) return next();
  res.redirect('/admin/login');
}

// ====== ROUTES ======

app.get('/', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = 12;
  const offset = (page - 1) * limit;
  const pinned = queryAll('SELECT * FROM stories WHERE approved = 1 AND pinned = 1 ORDER BY created_at DESC');
  const stories = queryAll('SELECT * FROM stories WHERE approved = 1 AND pinned = 0 ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
  const total = queryOne('SELECT COUNT(*) as c FROM stories WHERE approved = 1 AND pinned = 0').c;
  const totalPages = Math.ceil(total / limit);
  res.render('index', { stories, pinned, page, totalPages, title: getSetting('site_title'), tagline: getSetting('site_description'), success: req.query.success });
});

app.get('/load-more', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = 12;
  const offset = (page - 1) * limit;
  const stories = queryAll('SELECT * FROM stories WHERE approved = 1 AND pinned = 0 ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
  const total = queryOne('SELECT COUNT(*) as c FROM stories WHERE approved = 1 AND pinned = 0').c;
  const totalPages = Math.ceil(total / limit);
  res.render('partials/stories', { stories, page, totalPages }, (err, html) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ html, hasMore: page < totalPages });
  });
});

app.get('/story/:id', (req, res) => {
  const story = queryOne('SELECT * FROM stories WHERE id = ? AND approved = 1', [req.params.id]);
  if (!story) return res.status(404).send('القصة غير موجودة');
  runSql('UPDATE stories SET views = views + 1 WHERE id = ?', [story.id]);
  story.views++;
  res.render('story', { story, title: getSetting('site_title') });
});

app.get('/submit', (req, res) => {
  res.render('submit', { title: getSetting('site_title'), requireEmail: getSetting('require_email') === '1', error: req.query.error });
});

app.post('/submit', (req, res) => {
  const { name, content, email, hide_name } = req.body;
  if (!name || !content) {
    if (req.xhr || req.headers['x-requested-with']) return res.status(400).json({ error: 'الاسم والمحتوى مطلوبان' });
    return res.redirect('/submit?error=1');
  }
  const requireApproval = getSetting('require_approval') === '1';
  runSql('INSERT INTO stories (name, hide_name, email, content, approved) VALUES (?, ?, ?, ?, ?)',
    [name, hide_name ? 1 : 0, email || null, content, requireApproval ? 0 : 1]);
  if (req.xhr || req.headers['x-requested-with']) {
    return res.json({ success: true, message: requireApproval ? 'تم إرسال قصتك وستُعرض بعد الموافقة' : 'تم نشر قصتك بنجاح!' });
  }
  res.redirect('/?success=1');
});

// Admin
app.get('/admin/login', (req, res) => {
  if (req.session.adminId) return res.redirect('/admin');
  res.render('admin/login', { error: req.query.error });
});

app.post('/admin/login', (req, res) => {
  const { username, password } = req.body;
  const user = queryOne('SELECT * FROM admin_users WHERE username = ?', [username]);
  if (user && bcrypt.compareSync(password, user.password)) {
    req.session.adminId = user.id;
    return res.redirect('/admin');
  }
  res.redirect('/admin/login?error=1');
});

app.get('/admin/logout', (req, res) => { req.session.destroy(); res.redirect('/admin/login'); });

app.get('/admin', requireAuth, (req, res) => {
  const total = queryOne('SELECT COUNT(*) as c FROM stories').c;
  const approved = queryOne('SELECT COUNT(*) as c FROM stories WHERE approved = 1').c;
  const pending = queryOne('SELECT COUNT(*) as c FROM stories WHERE approved = 0').c;
  const pinned = queryOne('SELECT COUNT(*) as c FROM stories WHERE pinned = 1').c;
  res.render('admin/dashboard', { total, approved, pending, pinned, title: getSetting('site_title') });
});

app.get('/admin/stories', requireAuth, (req, res) => {
  const stories = queryAll('SELECT * FROM stories ORDER BY pinned DESC, created_at DESC');
  res.render('admin/stories', { stories, title: getSetting('site_title') });
});

app.post('/admin/stories/:id/approve', requireAuth, (req, res) => {
  runSql('UPDATE stories SET approved = 1 WHERE id = ?', [req.params.id]);
  res.redirect('/admin/stories');
});

app.post('/admin/stories/:id/delete', requireAuth, (req, res) => {
  runSql('DELETE FROM stories WHERE id = ?', [req.params.id]);
  res.redirect('/admin/stories');
});

app.post('/admin/stories/:id/pin', requireAuth, (req, res) => {
  const story = queryOne('SELECT pinned FROM stories WHERE id = ?', [req.params.id]);
  if (story) runSql('UPDATE stories SET pinned = ? WHERE id = ?', [story.pinned ? 0 : 1, req.params.id]);
  res.redirect('/admin/stories');
});

app.get('/admin/settings', requireAuth, (req, res) => {
  res.render('admin/settings', {
    title: getSetting('site_title'),
    description: getSetting('site_description'),
    requireApproval: getSetting('require_approval') === '1',
    requireEmail: getSetting('require_email') === '1',
    saved: req.query.saved,
  });
});

app.post('/admin/settings', requireAuth, (req, res) => {
  setSetting('site_title', req.body.site_title || 'يا ليت');
  setSetting('site_description', req.body.site_description || '');
  setSetting('require_approval', req.body.require_approval ? '1' : '0');
  setSetting('require_email', req.body.require_email ? '1' : '0');
  res.redirect('/admin/settings?saved=1');
});

initDB().then(() => {
  app.listen(PORT, () => console.log(`awwal-wall running on port ${PORT}`));
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
