/**
 * GCD Electives: publish electives.designfuture.space from this Sheet.
 *
 * Adds an "Electives" menu to the Sheet:
 *   Publish site            sends the courses on the "This semester" tab, with their images,
 *                           to GitHub; the site rebuilds itself about two minutes later.
 *   Set GitHub key…         stores the access key that lets this Sheet update the site.
 *   Set up for publishing   one-time setup: Category column, This semester / Categories tabs,
 *                           Settings rows, image folders for new courses.
 *
 * Kept in the site's repository at apps-script/Code.gs. Paste the whole file into
 * Extensions ▸ Apps Script in the Sheet, replacing what is there.
 */

const REPO = 'admin-gcd/electives';
const BRANCH = 'main';
const SITE_URL = 'https://admin-gcd.github.io/electives/';
const IMAGES_ROOT_ID = '1HUE3BrmQ1hz_brQE3FSBZsEYdfFF_emR';      // GCD Electives Webpage ▸ Images
const CATALOG = 'https://pratt-gr.catalog.prod.coursedog.com/courses/';
const TIME_BUDGET_MS = 4.5 * 60 * 1000;   // Apps Script stops scripts at 6 minutes
const MAX_ORIGINAL_MB = 30;               // GIFs and videos are sent at full size

// ─── Menu ────────────────────────────────────────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Electives')
    .addItem('Publish site', 'publishSite')
    .addSeparator()
    .addItem('Set GitHub key…', 'setGitHubKey')
    .addItem('Set up for publishing (run once)', 'setUpForPublishing')
    .addToUi();
}

// ─── Publish ─────────────────────────────────────────────────────────────

function publishSite() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(2000)) { ui.alert('Someone is already publishing. Try again in a few minutes.'); return; }
  const started = Date.now();
  try {
    SpreadsheetApp.getActive().toast('Reading the Sheet…', 'Publishing', 20);
    const site = readSite_();
    if (site.errors.length) {
      ui.alert('Nothing was published', 'Please fix these first:\n\n• ' + site.errors.join('\n• '), ui.ButtonSet.OK);
      return;
    }

    SpreadsheetApp.getActive().toast('Collecting images from Drive…', 'Publishing', 60);
    const old = readRepoJson_('data/media.json') || {};
    const media = collectMedia_(site.courses, old, started + TIME_BUDGET_MS);

    SpreadsheetApp.getActive().toast('Sending to GitHub…', 'Publishing', 30);
    const files = media.uploads.concat([
      { path: 'data/courses.json', content: JSON.stringify(site.data, null, 1) + '\n' },
      { path: 'data/media.json', content: JSON.stringify(media.state, null, 1) + '\n' },
    ]);
    const user = Session.getActiveUser().getEmail() || 'the Sheet';
    const sha = commit_(files, media.deletions, 'Publish from the Sheet (' + user + ')');

    setSetting_('Last published', Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MMM d, yyyy h:mm a') +
      (user ? ' by ' + user : ''));

    const lines = [];
    lines.push(sha ? 'Sent to GitHub. The site updates in about two minutes:' : 'Nothing had changed since the last publish.');
    if (sha) lines.push(SITE_URL);
    lines.push('');
    lines.push(site.data.courses.length + ' courses · ' + media.count + ' images (' + media.uploadedCount + ' new or changed)');
    if (media.pending) lines.push('\n' + media.pending + ' images are still waiting: press Publish site again to send them.');
    if (media.warnings.length) lines.push('\nSkipped:\n• ' + media.warnings.join('\n• '));
    ui.alert(sha ? 'Published' : 'Up to date', lines.join('\n'), ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Publishing stopped', String(err && err.message || err), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/** Reads Settings, Categories, Courses and This semester into the site's data. */
function readSite_() {
  const errors = [];
  const settings = readSettings_();
  const cats = readTable_('Categories');
  const master = readTable_('Courses');
  const sem = readTable_('This semester');
  if (!cats) errors.push('There is no "Categories" tab. Run Electives ▸ Set up for publishing first.');
  if (!sem) errors.push('There is no "This semester" tab. Run Electives ▸ Set up for publishing first.');
  if (!master) errors.push('There is no "Courses" tab.');
  if (errors.length) return { errors };

  const categories = cats.rows.map(r => field_(r, 'category')).filter(Boolean);
  const catKey = {};
  categories.forEach(c => { catKey[norm_(c)] = c; });

  // master rows by number + title, by title, and by number
  const byKey = {}, byTitle = {}, byNum = {};
  master.rows.forEach(r => {
    const n = normNum_(field_(r, 'course number')), t = norm_(field_(r, 'title'));
    if (!n && !t) return;
    byKey[n + '|' + t] = r;
    (byTitle[t] = byTitle[t] || []).push(r);
    (byNum[n] = byNum[n] || []).push(r);
  });

  const courses = [], slugs = {};
  sem.rows.forEach(r => {
    const rawNum = field_(r, 'course number'), rawTitle = field_(r, 'title');
    if (!rawNum && !rawTitle) return;                       // blank row
    const where = 'This semester, row ' + r._row;
    const n = normNum_(rawNum);
    if (!n) { errors.push(where + ': the course number is missing.'); return; }
    let m = byKey[n + '|' + norm_(rawTitle)];
    if (!m && rawTitle && byTitle[norm_(rawTitle)] && byTitle[norm_(rawTitle)].length === 1) m = byTitle[norm_(rawTitle)][0];
    if (!m && !rawTitle && byNum[n] && byNum[n].length === 1) m = byNum[n][0];
    const pick = (name, alt) => field_(r, name, alt) || (m ? field_(m, name, alt) : '');

    const title = pick('title');
    if (!title) { errors.push(where + ': ' + n + ' needs a title (several courses share this number).'); return; }
    const catRaw = pick('category', 'arc');
    const category = catKey[norm_(catRaw)];
    if (!category) {
      errors.push(where + ' (' + n + ' ' + title + '): ' + (catRaw ? '"' + catRaw + '" is not on the Categories tab.' : 'choose a category.'));
      return;
    }
    let section = field_(r, 'section');
    if (/^\d$/.test(section)) section = '0' + section;
    const slug = (n + (section ? '-' + section : '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slugs[slug]) { errors.push(where + ': ' + n + (section ? '-' + section : '') + ' appears twice; give each row its own section.'); return; }
    slugs[slug] = true;

    courses.push({
      number: n, section: section, arc: category, title: title,
      lead: pick('lead'), description: pick('course description', 'description') || (pick('lead') ? '' : 'Description to come.'),
      catalog: pick('catalog link') || CATALOG + n.replace(/\s+/g, ''),
      website: pick('course website'), press: pick('press link'),
      slug: slug, folder: folderId_(pick('images folder')), _where: where + ' (' + n + ' ' + title + ')',
    });
  });
  if (!courses.length) errors.push('The "This semester" tab has no courses.');

  // categories in the order of the Categories tab, courses in the order of This semester
  const order = {};
  categories.forEach((c, i) => { order[c] = i; });
  courses.sort((a, b) => order[a.arc] - order[b.arc]);

  const data = {
    semester: settings['semester'] || '',
    email: settings['questions email'] || 'admin.gcd@pratt.edu',
    intro: settings['intro text'] || '',
    questions: settings['questions text'] || '',
    arcs: categories,
    courses: courses.map(c => ({ number: c.number, section: c.section, arc: c.arc, title: c.title, lead: c.lead,
      description: c.description, catalog: c.catalog, website: c.website, press: c.press, slug: c.slug })),
  };
  if (!data.semester) errors.push('Settings: fill in the Semester (for example "Spring 2027").');
  return { errors, courses, data };
}

/** Lists each course's Drive folder and uploads files that are new or changed since the last publish. */
function collectMedia_(courses, old, deadline) {
  const prev = {};
  Object.keys(old).forEach(slug => (old[slug] || []).forEach(e => { prev[slug + '/' + e.id] = e; }));
  const state = {}, uploads = [], warnings = [], keep = {};
  let count = 0, pending = 0;

  courses.forEach(c => {
    state[c.slug] = [];
    if (!c.folder) return;
    let folder;
    try { folder = DriveApp.getFolderById(c.folder); }
    catch (e) { warnings.push(c._where + ': the images folder link does not open.'); return; }

    const files = [];
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      const mime = f.getMimeType();
      if (!/^image\//.test(mime) && !/^video\//.test(mime)) continue;
      files.push({ id: f.getId(), name: f.getName(), mime: mime, size: f.getSize(), updated: f.getLastUpdated().getTime(), file: f });
    }
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    files.forEach(f => {
      const kind = (f.mime === 'image/gif' || /^video\//.test(f.mime)) ? 'video' : 'image';
      const before = prev[c.slug + '/' + f.id];
      let path = before ? before.path : '', updated = before ? before.updated : 0;
      if (!before || before.updated !== f.updated) {          // new, or changed in Drive since last time
        let got = null;
        if (Date.now() > deadline) pending++;
        else got = kind === 'image' ? (resizedImage_(f.id) || original_(f, warnings, c)) : original_(f, warnings, c);
        if (got) {
          path = 'media/' + c.slug + '/' + f.id + '.' + got.ext;
          const blob = gh_('post', '/git/blobs', { content: Utilities.base64Encode(got.bytes), encoding: 'base64' });
          uploads.push({ path: path, sha: blob.sha });
          updated = f.updated;
        }
        // not sent this time: a changed file keeps its earlier version (and is retried next time); a new one waits
      }
      if (!path) return;
      keep[path] = true;
      count++;
      state[c.slug].push({ id: f.id, name: f.name, path: path, kind: kind, credit: credit_(f.name), updated: updated });
    });
  });

  const deletions = [];
  Object.keys(prev).forEach(k => { const p = prev[k].path; if (p && !keep[p] && deletions.indexOf(p) < 0) deletions.push(p); });
  return { state, uploads, deletions, warnings, count, pending, uploadedCount: uploads.length };
}

/** A web-sized copy (longest side 2000px) from Drive's preview service; null if unavailable. */
function resizedImage_(fileId) {
  try {
    const token = ScriptApp.getOAuthToken();
    const meta = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId +
      '?fields=thumbnailLink&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
    if (meta.getResponseCode() !== 200) return null;
    const link = JSON.parse(meta.getContentText()).thumbnailLink;
    if (!link) return null;
    const big = /=s\d+$/.test(link) ? link.replace(/=s\d+$/, '=s2000') : link;
    const r = UrlFetchApp.fetch(big, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return null;
    const blob = r.getBlob(), type = String(blob.getContentType() || '');
    const ext = /jpe?g/.test(type) ? 'jpg' : /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : '';
    if (!ext) return null;
    return { bytes: blob.getBytes(), ext: ext };
  } catch (e) { return null; }
}

/** The original file, if it is small enough to send. */
function original_(f, warnings, c) {
  if (f.size > MAX_ORIGINAL_MB * 1024 * 1024) {
    warnings.push(c._where + ': ' + f.name + ' is ' + Math.round(f.size / 1048576) + ' MB; the limit is ' + MAX_ORIGINAL_MB + ' MB.');
    return null;
  }
  const m = /\.([A-Za-z0-9]{2,5})$/.exec(f.name);
  const ext = (m ? m[1] : (f.mime.split('/')[1] || 'bin')).toLowerCase();
  return { bytes: f.file.getBlob().getBytes(), ext: ext };
}

/** "03 by Jane Doe.jpg" credits Jane Doe; any other name gets no credit. */
function credit_(name) {
  const stem = name.replace(/\.[^.]+$/, '');
  const m = /^\s*\d*[\s._-]*by\s+(.+?)\s*$/i.exec(stem);
  return m ? m[1].replace(/[_]+/g, ' ').trim() : '';
}

// ─── GitHub ──────────────────────────────────────────────────────────────

function gh_(method, path, body) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('This Sheet has no GitHub key yet. Use Electives ▸ Set GitHub key… first.');
  const opt = { method: method, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (body !== undefined) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + path, opt);
  const code = r.getResponseCode(), text = r.getContentText();
  if (code === 404 && method === 'get') return null;
  if (code === 401) throw new Error('GitHub did not accept the key. It may have expired: make a new one and use Electives ▸ Set GitHub key….');
  if (code === 403 || code === 404) throw new Error('The GitHub key cannot write to ' + REPO + ' (' + code + '). Check its repository access and permissions.');
  if (code >= 300) throw new Error('GitHub ' + method.toUpperCase() + ' ' + path + ' answered ' + code + ': ' + text.slice(0, 300));
  return text ? JSON.parse(text) : {};
}

function readRepoJson_(path) {
  const f = gh_('get', '/contents/' + path + '?ref=' + BRANCH);
  if (!f || !f.content) return null;
  return JSON.parse(Utilities.newBlob(Utilities.base64Decode(f.content.replace(/\n/g, ''))).getDataAsString('UTF-8'));
}

/** One commit with every change. Returns the commit, or null when nothing changed. */
function commit_(files, deletions, message) {
  const ref = gh_('get', '/git/ref/heads/' + BRANCH);
  const base = gh_('get', '/git/commits/' + ref.object.sha);
  const tree = files.map(f => f.sha ? { path: f.path, mode: '100644', type: 'blob', sha: f.sha }
                                    : { path: f.path, mode: '100644', type: 'blob', content: f.content })
    .concat(deletions.map(p => ({ path: p, mode: '100644', type: 'blob', sha: null })));
  const t = gh_('post', '/git/trees', { base_tree: base.tree.sha, tree: tree });
  if (t.sha === base.tree.sha) return null;
  const c = gh_('post', '/git/commits', { message: message, tree: t.sha, parents: [ref.object.sha] });
  gh_('patch', '/git/refs/heads/' + BRANCH, { sha: c.sha, force: false });
  return c.sha;
}

function setGitHubKey() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('GitHub key', 'Paste the fine-grained access key for ' + REPO + ' (it starts with github_pat_).',
    ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const key = res.getResponseText().trim();
  if (!key) return;
  PropertiesService.getScriptProperties().setProperty('GITHUB_TOKEN', key);
  try {
    const repo = gh_('get', '');
    if (!repo) throw new Error('The key cannot see ' + REPO + '. When you make it, choose that repository under "Repository access".');
    const ref = gh_('get', '/git/ref/heads/' + BRANCH);
    ui.alert('Key saved', 'The key opens ' + repo.full_name + ' (latest change ' + ref.object.sha.slice(0, 7) +
      '). Publishing will confirm it can write.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Key saved, but it did not work', String(e.message || e), ui.ButtonSet.OK);
  }
}

// ─── Sheet helpers ───────────────────────────────────────────────────────

function readTable_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 1) return null;
  const range = sh.getDataRange();
  const values = range.getDisplayValues(), rich = range.getRichTextValues();
  const head = values[0].map(h => String(h).trim().toLowerCase());
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const o = { _row: r + 1 };
    head.forEach((h, c) => {
      if (!h) return;
      let v = String(values[r][c]).trim();
      const link = rich[r][c] && rich[r][c].getLinkUrl();
      if (link && !/^https?:/.test(v)) v = link;
      o[h] = v;
    });
    rows.push(o);
  }
  return { sheet: sh, head: head, rows: rows };
}

function readSettings_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Settings');
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getDisplayValues().forEach(r => { if (r[0]) out[String(r[0]).trim().toLowerCase()] = String(r[1] || '').trim(); });
  return out;
}

function setSetting_(name, value) {
  const sh = SpreadsheetApp.getActive().getSheetByName('Settings');
  if (!sh) return;
  const vals = sh.getDataRange().getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toLowerCase() === name.toLowerCase()) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([name, value]);
}

function field_(row, name, alt) { return (row[name] || (alt ? row[alt] : '') || '').trim(); }
function norm_(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function normNum_(s) {   // "des710b", "DES-710B", "DES 710B" -> "DES 710B"
  const m = /^\s*([A-Za-z]+)[\s-]*([0-9][0-9A-Za-z]*)\s*$/.exec(String(s || ''));
  return m ? m[1].toUpperCase() + ' ' + m[2].toUpperCase() : String(s || '').trim().toUpperCase();
}
function folderId_(s) {
  if (!s) return '';
  const m = /folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s) || /^([\w-]{20,})$/.exec(s.trim());
  return m ? m[1] : '';
}

// ─── One-time setup ──────────────────────────────────────────────────────

const SEED = {
 "semester": "Spring 2027",
 "email": "admin.gcd@pratt.edu",
 "intro": "The Graduate Communications Design department opens its courses to graduate students across Pratt. Each semester, studios and electives from the MFA in Communications Design and the MS in Packaging, Identities and Systems Design welcome students from every school of the Institute.",
 "questions": "Ask us about prerequisites, sections or how to register from another program.",
 "categories": [
  "Visual Design",
  "Image & Text",
  "Typography",
  "Packaging",
  "Professional Practice",
  "Branding"
 ],
 "aliases": {
  "Typographic + Information Design": [
   "Type + Information"
  ]
 },
 "courses": [
  {
   "number": "DES 710B",
   "title": "Graduate Studio: Visual Language B",
   "arc": "Visual Design",
   "lead": "Visual Language B frames graphic design as a collective and cultural practice.",
   "description": "The studio focuses on publishing, collaboration, and shared authorship, positioning design as both a professional team-based activity and a form of cultural production. Students work together on editorial and publishing projects that bring individual contributions into shared systems, formats, and outcomes. Through these collaborative structures, the studio examines how design gathers publics, circulates meaning, and operates within social and cultural contexts.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES710B",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 730A",
   "title": "Graduate Studio: Transformation Design A",
   "arc": "Visual Design",
   "lead": "The Transformation Design studio focuses on shaping behaviors in desirable and sustainable ways while creating meaningful experiences and interactions for people and communities.",
   "description": "The studio addresses the needs of individuals and organizations and translates these needs into innovative design solutions.\n\nThe course supports the development of a practitioner who integrates design, research, strategic thinking, and ethnographic methods. People are regarded not only as users, but as active participants in the design process. Through co-design and participatory design practices, the studio applies user research methods to examine ergonomics, usability, and human factors across cognitive, physical, linguistic, social, and cultural dimensions. Service design frameworks are introduced to examine systems and interactions at multiple scales. The studio emphasizes the development of strategies that produce experiences capable of shifting perspectives within individuals and communities.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES730A",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 741",
   "title": "Cross-Disciplinary Studio",
   "arc": "Visual Design",
   "lead": "The Cross-Disciplinary Studio explores ecology as an immersive context for design.",
   "description": "The studio positions communications design at the intersections of ecology, community, and collaboration across species, challenging traditional human-centered approaches. Drawing inspiration from the intelligence, resilience, and interconnectedness of non-human entities, the studio investigates alternative ways of understanding design practice.\n\nThrough collaborative projects, experimental methods, and speculative design, the studio examines how design can foster new forms of kinship, reciprocity, and world-making in response to contemporary climate and cultural challenges. Taught by faculty and guests invited by faculty from diverse fields, the studio functions as both a laboratory and a play space for reimagining design as an ecological and entangled practice.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES741",
   "website": "",
   "press": "https://www.pratt.edu/prattfolio/stories/change-your-gaze/",
   "status": ""
  },
  {
   "number": "DES 651",
   "title": "Color Studio",
   "arc": "Visual Design",
   "lead": "This course explores color and light phenomenology in the three-dimensional world.",
   "description": "Relationships between color and light as they affect our visual perception of size, shape and proportion are explored from both practical and aesthetic perspectives. Projects examine color and light on forms such as product and packaging as well as color and light in space, as for display and interiors.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES651",
   "website": "",
   "press": "",
   "status": "Catalog text (review)"
  },
  {
   "number": "DES 683",
   "title": "Motion Design I",
   "arc": "Visual Design",
   "lead": "This course aims to develop students' fluency in working with motion and time-based media.",
   "description": "This class deconstructs the concept of motion by referencing how things move in the real world, as well as by exploring elements, such as space and time, that create motion. The traditional design attributes - color, composition, shape, depth, tension, and contrast - are used and combined with time-based attributes such as pace, rhythm, sequence, and repetition - to evaluate work.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES683",
   "website": "",
   "press": "",
   "status": "Catalog text (review)"
  },
  {
   "number": "DES 751",
   "title": "Design Writing",
   "arc": "Image & Text",
   "lead": "Design Writing treats writing as a form of making and a method of design research.",
   "description": "Students develop argumentation, structure, rhetorical strategies, and voice, using writing to generate insights, refine concepts, clarify process, and document methods. Assignments take the form of designed artifacts such as zines and experimental publications that complement studio research. Reflective writing makes implicit knowledge explicit, and the work is shared publicly at a zine launch.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES751",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 642",
   "title": "Typographic + Information Design",
   "arc": "Typography",
   "lead": "This advanced class deals with virtually all aspects of typography.",
   "description": "Typographic applications encompass historic and contemporary viewpoints. Course projects involve the effective use of type and letterforms in order to creatively solve communications problems. Use of Macintosh systems incorporating design, production, text, and display type is required as a prerequisite for this class.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES642",
   "website": "",
   "press": "",
   "status": "Catalog text (review)"
  },
  {
   "number": "DES 644",
   "title": "Editorial Typography",
   "arc": "Typography",
   "lead": "This course provides students with exposure to advanced concepts and procedures that are required in preparing art and designs for professional printing.",
   "description": "Topics include color calibration and control, color management, advanced electronic layout, digital color separation, project management and file preparation, digital proofing, process printing and coverage of emerging trends in digital printing and variable-data printing. A particular emphasis is placed on the relationship between the desires of graphic design and the realities of print production.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES644",
   "website": "",
   "press": "",
   "status": "Catalog text (review): describes print production"
  },
  {
   "number": "DES 628",
   "title": "Structural Packaging",
   "arc": "Packaging",
   "lead": "Structural Packaging focuses on materials and processes, examining how packaging materials function under stress and serve as structural frames for products.",
   "description": "Students evaluate design opportunities and constraints associated with industry-standard materials and production methods.\n\nSkill acquisition includes the use of mechanical terminology and the application of structural techniques such as scoring, folding, curving, laminating, and fastening. Students develop knowledge of paper and corrugated board systems, including flute structures, and explore rigid box construction with attention to opening experience. Coursework addresses the sequencing of primary, secondary, and tertiary packaging; dieline creation; folding and fastening mechanisms; and considerations related to shipping and transportation. Students also develop skills related to flexible display strategies (standing, hanging, boxed formats), planogram creation, and sustainability practices including lightweighting, material selection, and monomaterial approaches.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES628",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 629",
   "title": "Fragrance Packaging",
   "arc": "Packaging",
   "lead": "This course takes a focused view of cosmetic packaging through a workshop format and the development of a term project.",
   "description": "Selection and development of projects are augmented by ongoing and individual critiques and consultations.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES629",
   "website": "",
   "press": "",
   "status": "Catalog text (review)"
  },
  {
   "number": "DES 633",
   "title": "Prototyping and Production",
   "arc": "Packaging",
   "lead": "Prototyping and Production emphasizes the translation of design concepts into production-ready outcomes.",
   "description": "Students learn to identify appropriate substrates and production methods based on product requirements, including applicable rules and regulations, and to produce finished physical comps.\n\nSkill acquisition includes testing and refinement of prototypes, familiarity with common production methods for paper, plastics, and glass, and understanding foundational production terminology. Students develop high-quality comp production skills, including recreating finishes such as debossing, embossing, foil stamping, image transfers, and spot varnishes. Coursework also supports advanced material modeling techniques, graphic application through labels and wraps, preparation and painting of models, comp photography, and digital pre-press workflows for commercial printing and production.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES633",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 655",
   "title": "Packaging and the Retail Space",
   "arc": "Packaging",
   "lead": "Packaging and Retail Space expands packaging design into environmental and spatial contexts, encouraging students to think beyond the individual artifact and consider how brands operate in three dimensions.",
   "description": "Skill acquisition includes advanced three-dimensional rendering, spatial planning and programming, and the development of environmental and immersive branding strategies. Students also develop foundational spatial drawing skills, including floor plans, elevations, and fixture diagramming.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES655",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 639",
   "title": "Design Ethics and Practice",
   "arc": "Professional Practice",
   "lead": "Design Ethics and Practice focuses on the relational aspects of design and the responsibilities designers hold toward communities, environments, and users.",
   "description": "The course supports ethical reflection as an integral component of design practice. Skill acquisition includes learning and applying observation methods and qualitative research tools to gather insight, such as stakeholder mapping, user journey mapping, cultural probes, and other human-centered design approaches. Students also develop a personal design ethos and deepen their understanding of the intersection between design decision-making and ethical responsibility.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES639",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 640",
   "title": "Design Management",
   "arc": "Professional Practice",
   "lead": "Design Management focuses on the practical dimensions of professional design practice.",
   "description": "The course emphasizes the skills required to move projects from concept to completion within organizational and client-based contexts. Skill acquisition includes project management, group and team management, client communication, fee estimation, and the development of formal project scopes. Coursework supports students’ understanding of professional workflows, responsibilities, and decision-making processes.",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES640",
   "website": "",
   "press": "",
   "status": ""
  },
  {
   "number": "DES 659",
   "title": "Portfolio Design",
   "arc": "Professional Practice",
   "lead": "",
   "description": "",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES659",
   "website": "",
   "press": "",
   "status": "Pending"
  },
  {
   "number": "DES 659",
   "title": "Branding for Culture",
   "arc": "Branding",
   "lead": "",
   "description": "",
   "catalog": "https://pratt-gr.catalog.prod.coursedog.com/courses/DES659",
   "website": "",
   "press": "",
   "status": "Pending"
  }
 ],
 "offerings": [
  {
   "number": "DES 710B",
   "section": "",
   "title": "Graduate Studio: Visual Language B"
  },
  {
   "number": "DES 730A",
   "section": "",
   "title": "Graduate Studio: Transformation Design A"
  },
  {
   "number": "DES 741",
   "section": "",
   "title": "Cross-Disciplinary Studio"
  },
  {
   "number": "DES 651",
   "section": "",
   "title": "Color Studio"
  },
  {
   "number": "DES 683",
   "section": "",
   "title": "Motion Design I"
  },
  {
   "number": "DES 751",
   "section": "",
   "title": "Design Writing"
  },
  {
   "number": "DES 642",
   "section": "",
   "title": "Typographic + Information Design"
  },
  {
   "number": "DES 644",
   "section": "",
   "title": "Editorial Typography"
  },
  {
   "number": "DES 628",
   "section": "",
   "title": "Structural Packaging"
  },
  {
   "number": "DES 629",
   "section": "",
   "title": "Fragrance Packaging"
  },
  {
   "number": "DES 633",
   "section": "",
   "title": "Prototyping and Production"
  },
  {
   "number": "DES 655",
   "section": "",
   "title": "Packaging and the Retail Space"
  },
  {
   "number": "DES 639",
   "section": "",
   "title": "Design Ethics and Practice"
  },
  {
   "number": "DES 640",
   "section": "",
   "title": "Design Management"
  },
  {
   "number": "DES 659",
   "section": "01",
   "title": "Portfolio Design"
  },
  {
   "number": "DES 659",
   "section": "03",
   "title": "Branding for Culture"
  }
 ]
};

function setUpForPublishing() {
  const ui = SpreadsheetApp.getUi();
  const ok = ui.alert('Set up for publishing',
    'This adds a Category column, the "This semester" and "Categories" tabs, Settings rows and image folders for new courses. ' +
    'It only fills empty cells and never overwrites your text. Continue?', ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  const ss = SpreadsheetApp.getActive();
  const done = [];

  // Categories tab
  let cats = ss.getSheetByName('Categories');
  if (!cats) {
    cats = ss.insertSheet('Categories');
    cats.getRange(1, 1, 1, 2).setValues([['Category', 'Notes']]).setFontWeight('bold');
    cats.getRange(2, 1, SEED.categories.length, 1).setValues(SEED.categories.map(c => [c]));
    cats.getRange(SEED.categories.length + 3, 1).setValue('The site lists categories in this order. Rename or reorder here; every course on This semester needs one of these.');
    cats.setFrozenRows(1); cats.setColumnWidth(1, 220); cats.setColumnWidth(2, 420);
    done.push('Added the Categories tab.');
  }

  // Courses tab: Category column, catalog titles, missing courses and empty cells
  const courses = ss.getSheetByName('Courses');
  const head = courses.getRange(1, 1, 1, courses.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const col = name => head.findIndex(h => h.toLowerCase() === name) + 1;
  if (!col('category') && col('arc')) { courses.getRange(1, col('arc')).setValue('Category'); head[col('arc') - 1] = 'Category'; done.push('Renamed the Arc column to Category.'); }
  if (col('section')) courses.getRange(2, col('section'), courses.getMaxRows() - 1, 1).setNumberFormat('@');
  if (!col('category')) { ui.alert('The Courses tab needs a "Category" (or "Arc") column.'); return; }
  const C = { num: col('course number'), sec: col('section'), title: col('title'), cat: col('category'), lead: col('lead'),
    desc: col('course description'), status: col('text status'), cat_link: col('catalog link'), web: col('course website'),
    press: col('press link'), folder: col('images folder'), notes: col('notes') };

  let data = courses.getDataRange().getValues();
  const findRow = (num, title) => {
    const titles = [norm_(title)].concat((SEED.aliases[title] || []).map(norm_));
    for (let i = 1; i < data.length; i++) {
      if (normNum_(data[i][C.num - 1]) === normNum_(num) && titles.indexOf(norm_(data[i][C.title - 1])) >= 0) return i + 1;
    }
    return 0;
  };
  const root = DriveApp.getFolderById(IMAGES_ROOT_ID);
  let filled = 0, added = 0;
  SEED.courses.forEach(s => {
    let r = findRow(s.number, s.title);
    if (!r) {
      const folder = root.createFolder(s.number + ' ' + s.title);
      const row = new Array(head.length).fill('');
      row[C.num - 1] = s.number; row[C.title - 1] = s.title; row[C.cat - 1] = s.arc;
      row[C.lead - 1] = s.lead; row[C.desc - 1] = s.description; row[C.cat_link - 1] = s.catalog;
      if (C.status) row[C.status - 1] = s.status || '';
      if (C.web) row[C.web - 1] = s.website || ''; if (C.press) row[C.press - 1] = s.press || '';
      row[C.folder - 1] = folder.getUrl();
      if (C.notes) row[C.notes - 1] = 'Added by setup for ' + SEED.semester + '.';
      courses.appendRow(row);
      added++;
      data = courses.getDataRange().getValues();
      return;
    }
    const cur = data[r - 1];
    if (norm_(cur[C.title - 1]) !== norm_(s.title)) courses.getRange(r, C.title).setValue(s.title);   // catalog title
    const wasEmpty = C.desc && !String(cur[C.desc - 1]).trim();
    [[C.cat, s.arc], [C.lead, s.lead], [C.desc, s.description], [C.cat_link, s.catalog], [C.web, s.website], [C.press, s.press]]
      .forEach(([c, v]) => { if (c && v && !String(cur[c - 1]).trim()) { courses.getRange(r, c).setValue(v); filled++; } });
    if (wasEmpty && s.description && s.status && C.status) courses.getRange(r, C.status).setValue(s.status);
  });
  done.push('Courses: filled ' + filled + ' empty cells' + (added ? ', added ' + added + ' courses with new image folders' : '') + '.');

  // This semester tab
  if (!ss.getSheetByName('This semester')) {
    const sem = ss.insertSheet('This semester', 1);
    const H = ['Course number', 'Section', 'Title', 'Category', 'Lead', 'Course description', 'Catalog link',
      'Course website', 'Press link', 'Images folder', 'Notes'];
    sem.getRange(1, 1, 1, H.length).setValues([H]).setFontWeight('bold').setBackground('#f0f0f0');
    sem.getRange(2, 2, 200, 1).setNumberFormat('@');
    const rows = SEED.offerings.map(o => [o.number, o.section || '', o.title, '', '', '', '', '', '', '', '']);
    sem.getRange(2, 1, rows.length, H.length).setValues(rows);
    sem.setFrozenRows(1);
    [110, 70, 280, 170, 260, 260, 160, 160, 160, 160, 260].forEach((w, i) => sem.setColumnWidth(i + 1, w));
    const catRule = SpreadsheetApp.newDataValidation().requireValueInRange(ss.getSheetByName('Categories').getRange('A2:A40'), true)
      .setAllowInvalid(true).build();
    sem.getRange(2, 4, 300, 1).setDataValidation(catRule);
    if (C.cat) courses.getRange(2, C.cat, courses.getMaxRows() - 1, 1).setDataValidation(catRule);
    const titleRule = SpreadsheetApp.newDataValidation().requireValueInRange(courses.getRange(2, C.title, courses.getMaxRows() - 1, 1), true)
      .setAllowInvalid(true).build();
    sem.getRange(2, 3, 300, 1).setDataValidation(titleRule);
    sem.getRange(1, 12).setValue('One row per course on offer. Number + Title pick the course from the Courses tab; fill any other column only to override it for this semester. Leave Section blank unless sections differ.');
    sem.getRange(1, 12).setFontStyle('italic').setFontColor('#666666').setWrap(true);
    sem.setColumnWidth(12, 320);
    done.push('Added the This semester tab with ' + rows.length + ' courses.');
  }

  // Settings
  const st = readSettings_();
  [['Semester', SEED.semester], ['Questions email', SEED.email], ['Intro text', SEED.intro], ['Questions text', SEED.questions],
   ['Last published', '']].forEach(([k, v]) => { if (!st[k.toLowerCase()]) setSetting_(k, v); });
  done.push('Settings: semester, email, intro and Questions text are in place.');

  // Read me
  const rm = ss.getSheetByName('Read me');
  if (rm && rm.createTextFinder('Publishing the site').findNext() === null) {
    const at = rm.getLastRow() + 2;
    [['Publishing the site', true],
     ['Electives ▸ Publish site sends the This semester tab, its images and Settings to the site; it updates about two minutes later.', false],
     ['Each semester: list the courses on offer on This semester (number, section, title). Text, category, links and images come from the Courses tab unless you fill a column on This semester to override it.', false],
     ['Images: each course\'s images folder, in file-name order (01, 02 …). JPG, PNG, HEIC, GIF and MP4 all work. "03 by Jane Doe.jpg" credits Jane Doe.', false],
     ['The GitHub key expires; when publishing reports it, make a new one and use Electives ▸ Set GitHub key….', false]]
      .forEach(([t, b], i) => rm.getRange(at + i, 1).setValue(t).setFontWeight(b ? 'bold' : 'normal'));
    done.push('Added publishing notes to Read me.');
  }

  ui.alert('Setup done', done.join('\n') + '\n\nNext: Electives ▸ Set GitHub key…, then Publish site.', ui.ButtonSet.OK);
}
