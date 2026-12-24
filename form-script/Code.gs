/**
 * Recovery Services patient stories. Runs inside the Google Form.
 *
 * The form is the only place stories are kept. This script saves stories from the
 * branded page, lets signed-in staff edit and publish them, and gives the website
 * the published ones. Staff sign in with their NeighborHealth staff app account:
 * this script asks that app whether the session is good and sends it nothing else.
 *
 * When staff change a story, the patient's own words are kept in the ORIGINAL question.
 * It sits in a second section that people filling in the form never reach.
 *
 * Script properties hold only which responses are published. No story text.
 * @OnlyCurrentDoc
 */
var STORY = 'Submit Your Experience Here';
var NAME = 'Your name (optional)';
var PERMISSION = 'Permission to publish (optional)';
var EVENTS = 'Permission to share at events (optional)';
var ORIGINAL = 'Original response (staff only)';
var STAFF_API = 'https://script.google.com/macros/s/AKfycbzckvzNL6yEqdDbBxsMoJrJAGuBnTryAXu3cUOg8FRopifr9ryR9GnH3cFKW-3-ezmSPQ/exec';

/** Website: published stories only. */
function doGet() {
  try {
    var cache = CacheService.getScriptCache(), saved = cache.get('public');
    if (saved) return reply(JSON.parse(saved));
    var out = { ok: true, stories: readAll().filter(function (s) { return s.published; })
      .map(function (s) { return { date: s.date, name: s.name, story: s.story }; }) };
    var text = JSON.stringify(out);
    if (text.length < 30000) cache.put('public', text, 300);
    return reply(out);
  } catch (err) { return failed(err); }
}

function doPost(e) {
  try {
    var p = (e && e.parameter) || {};
    if (!p.action) return reply(submitStory(p));
    if (!isStaff(p.token)) return reply({ ok: false, auth: false, error: 'Your session has ended. Sign in again.' });
    if (p.action === 'list') return reply({ ok: true, stories: readAll() });
    if (p.action === 'save') return reply(saveStory(p.id, p.story, p.name, p.publish === 'yes'));
    if (p.action === 'agree') return reply(addPermission(p.id));
    return reply({ ok: false, error: 'Unknown action.' });
  } catch (err) { return failed(err); }
}

function submitStory(p) {
  if (p.website) return { ok: true }; // hidden field that only bots fill in
  var story = String(p.story || '').trim();
  var name = String(p.name || '').trim();
  if (!story) return { ok: false, error: 'empty' };
  if (story.length > 5000 || name.length > 100) return { ok: false, error: 'too long' };
  var form = FormApp.getActiveForm();
  if (!form.isAcceptingResponses()) return { ok: false, error: 'closed' };
  var response = form.createResponse();
  response.withItemResponse(find(form, STORY).asParagraphTextItem().createResponse(story));
  if (name) response.withItemResponse(find(form, NAME).asTextItem().createResponse(name));
  if (p.publish === 'yes') response.withItemResponse(check(form, PERMISSION));
  if (p.events === 'yes') response.withItemResponse(check(form, EVENTS));
  response.submit();
  return { ok: true };
}

/** Newest first. */
function readAll() {
  var published = PropertiesService.getScriptProperties().getProperties();
  return FormApp.getActiveForm().getResponses().map(function (r) { return read(r, published); })
    .filter(function (s) { return s.story; }).reverse();
}

function read(r, published) {
  var a = {};
  r.getItemResponses().forEach(function (i) { a[i.getItem().getTitle().trim()] = i.getResponse(); });
  var story = clean(a[STORY]), name = clean(a[NAME]), agreed = !!(a[PERMISSION] && a[PERMISSION].length);
  return {
    id: r.getId(),
    date: Utilities.formatDate(r.getTimestamp(), 'America/New_York', 'MM/dd/yyyy'),
    agreed: agreed,
    events: !!(a[EVENTS] && a[EVENTS].length), // events and partner organizations, separate from the website
    // Tied to the exact wording staff approved: if the response changes any other way, it comes off the website.
    published: agreed && published['pub_' + hash(r.getId())] === hash(story + '\n' + name),
    story: story,
    name: name,
    original: clean(a[ORIGINAL]) // empty until staff change the story
  };
}

function saveStory(id, story, name, publish) {
  story = clean(story); name = clean(name);
  if (!story) return { ok: false, error: 'The story is empty.' };
  if (story.length > 5000 || name.length > 100) return { ok: false, error: 'That is too long.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var form = FormApp.getActiveForm(), props = PropertiesService.getScriptProperties(), key = 'pub_' + hash(id), was;
    try { was = read(form.getResponse(id), {}); }
    catch (err) { return { ok: false, error: 'That story is no longer in the form.' }; }
    if (publish && !was.agreed) return { ok: false, error: 'This person did not agree to publish their story.' };
    if (!was.agreed && !was.events) return { ok: false, error: 'This person did not agree to share their story.' };
    var original = was.original;
    CacheService.getScriptCache().remove('public');
    if (!publish) props.deleteProperty(key);
    if (story !== was.story || name !== was.name) {
      // copied once, at the first change, and never overwritten
      original = original || was.story + (was.name ? '\n\nName: ' + was.name : '');
      if (!editResponse(form, id, story, name, original, was.agreed, was.events)) {
        return { ok: false, error: 'The form did not save the change. Please try again.' };
      }
    }
    if (publish) props.setProperty(key, hash(story + '\n' + name));
    CacheService.getScriptCache().remove('public');
    return { ok: true, original: original };
  } finally { lock.releaseLock(); }
}

/**
 * The patient told staff later that the story can be published. Checks the permission box and
 * keeps a dated note with the original response. It does not publish: staff still do that.
 */
function addPermission(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var form = FormApp.getActiveForm(), was;
    try { was = read(form.getResponse(id), {}); }
    catch (err) { return { ok: false, error: 'That story is no longer in the form.' }; }
    if (was.agreed) return { ok: true, original: was.original };
    PropertiesService.getScriptProperties().deleteProperty('pub_' + hash(id));
    var original = (was.original || was.story + (was.name ? '\n\nName: ' + was.name : '')) +
      '\n\nPermission to publish added by staff on ' + Utilities.formatDate(new Date(), 'America/New_York', 'MM/dd/yyyy');
    if (!editResponse(form, id, was.story, was.name, original, true, was.events)) {
      return { ok: false, error: 'The form did not save the change. Please try again.' };
    }
    return { ok: true, original: original };
  } finally { lock.releaseLock(); }
}

/**
 * Changes a submitted response. FormApp can't do this itself, so it posts to the
 * response's own edit link, then reads the response back to be sure. Editing is
 * switched on in the form only for these few seconds. The form clears any answer left
 * out, so both permissions are sent back every time.
 */
function editResponse(form, id, story, name, original, agreed, events) {
  var storyItem = find(form, STORY).asParagraphTextItem(), nameItem = find(form, NAME).asTextItem();
  var data = { pageHistory: '0,1' };
  data[entry(form, storyItem.createResponse('x'))] = story;
  data[entry(form, nameItem.createResponse('x'))] = name;
  data[entry(form, find(form, ORIGINAL).asParagraphTextItem().createResponse('x'))] = original;
  [[PERMISSION, agreed], [EVENTS, events]].forEach(function (box) {
    if (!box[1]) return;
    var yes = check(form, box[0]);
    data[entry(form, yes)] = yes.getResponse()[0];
  });
  var allowed = form.canEditResponse();
  form.setAllowResponseEdits(true);
  try {
    var url = form.getResponse(id).getEditResponseUrl().replace('/viewform', '/formResponse');
    for (var i = 0; i < 3; i++) {
      if (i) Utilities.sleep(1500);
      UrlFetchApp.fetch(url, { method: 'post', payload: data, muteHttpExceptions: true });
      var now = read(form.getResponse(id), {});
      if (now.story === story && now.name === name && now.original === original &&
          now.agreed === agreed && now.events === events) return true;
    }
    return false;
  } finally { form.setAllowResponseEdits(allowed); }
}

function entry(form, itemResponse) {
  return form.createResponse().withItemResponse(itemResponse).toPrefilledUrl().match(/entry\.\d+/)[0];
}

function check(form, title) {
  var box = find(form, title).asCheckboxItem();
  return box.createResponse([box.getChoices()[0].getValue()]);
}

function isStaff(token) {
  if (!token) return false;
  var r = UrlFetchApp.fetch(STAFF_API, { method: 'post', contentType: 'text/plain', muteHttpExceptions: true,
    payload: JSON.stringify({ action: 'session', token: String(token) }) });
  try { return JSON.parse(r.getContentText()).ok === true; } catch (err) { return false; }
}

function clean(text) { return String(text || '').replace(/\r\n?/g, '\n').trim(); }

function hash(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function find(form, title) {
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) {
    if (items[i].getTitle().trim() === title) return items[i];
  }
  throw new Error('Question not found: ' + title);
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function failed(err) {
  console.error(err.message); // never logs a story
  return reply({ ok: false, error: 'Something went wrong. Please try again.' });
}

/** Run by hand once: adds the staff only section. People who fill in the form submit before reaching it. */
function addOriginalQuestion() {
  var form = FormApp.getActiveForm();
  var there = form.getItems().some(function (i) { return i.getTitle().trim() === ORIGINAL; });
  if (!there) {
    form.addPageBreakItem().setTitle('Staff only').setGoToPage(FormApp.PageNavigationType.SUBMIT);
    form.addParagraphTextItem().setTitle(ORIGINAL).setRequired(false);
  }
  checkForm();
}

/** Run by hand once: adds the events permission right after the website one. */
function addEventsQuestion() {
  var form = FormApp.getActiveForm();
  var there = form.getItems().some(function (i) { return i.getTitle().trim() === EVENTS; });
  if (!there) {
    var item = form.addCheckboxItem().setTitle(EVENTS).setRequired(false)
      .setChoiceValues(['I agree that NeighborHealth can share my story at Recovery Services events and with partner organizations']);
    form.moveItem(item.getIndex(), find(form, PERMISSION).getIndex() + 1);
  }
  console.log(form.getItems().map(function (i) { return i.getTitle(); }).join(' | '));
  checkForm();
}

/** Run by hand to test everything on a dummy response, which it deletes. */
function checkForm() {
  var form = FormApp.getActiveForm(), before = form.canEditResponse(), count = form.getResponses().length;
  var r = form.createResponse()
    .withItemResponse(find(form, STORY).asParagraphTextItem().createResponse('Test original'))
    .withItemResponse(find(form, NAME).asTextItem().createResponse('Test'))
    .withItemResponse(check(form, PERMISSION)).submit();
  var id = r.getId(), text = 'Test edited\nline two, \u00f1 & "quotes"';
  try {
    var saved = saveStory(id, text, '', true), s = read(form.getResponse(id), PropertiesService.getScriptProperties().getProperties());
    console.log('Saved: ' + JSON.stringify(saved));
    console.log('Text matches: ' + (s.story === text) + ', name cleared: ' + (s.name === '') + ', permission kept: ' + s.agreed + ', published: ' + s.published);
    console.log('Original kept: ' + (s.original === 'Test original\n\nName: Test'));
    saveStory(id, 'Second edit', '', false);
    s = read(form.getResponse(id), {});
    console.log('Second edit saved: ' + (s.story === 'Second edit') + ', original still the first one: ' + (s.original === 'Test original\n\nName: Test'));
    console.log('Taken down: ' + !read(form.getResponse(id), PropertiesService.getScriptProperties().getProperties()).published);
  } finally {
    form.deleteResponse(id);
    PropertiesService.getScriptProperties().deleteProperty('pub_' + hash(id));
  }
  var late = form.createResponse()
    .withItemResponse(find(form, STORY).asParagraphTextItem().createResponse('Test late permission')).submit().getId();
  try {
    var props = PropertiesService.getScriptProperties();
    console.log('No permission, publish refused: ' + !saveStory(late, 'x', '', true).ok);
    console.log('Permission added: ' + JSON.stringify(addPermission(late)));
    var l = read(form.getResponse(late), props.getProperties());
    console.log('Agreed: ' + l.agreed + ', story same: ' + (l.story === 'Test late permission') + ', not published: ' + !l.published);
    saveStory(late, l.story, '', true);
    console.log('Published after staff publish: ' + read(form.getResponse(late), props.getProperties()).published);
  } finally {
    form.deleteResponse(late);
    PropertiesService.getScriptProperties().deleteProperty('pub_' + hash(late));
  }
  var ev = form.createResponse()
    .withItemResponse(find(form, STORY).asParagraphTextItem().createResponse('Test events'))
    .withItemResponse(check(form, EVENTS)).submit().getId();
  try {
    var all = PropertiesService.getScriptProperties();
    console.log('Events only, publish refused: ' + !saveStory(ev, 'x', '', true).ok);
    console.log('Events only, edit saved: ' + saveStory(ev, 'Test events edited', '', false).ok);
    var v = read(form.getResponse(ev), all.getProperties());
    console.log('Events kept: ' + v.events + ', website still no: ' + !v.agreed + ', not published: ' + !v.published);
    console.log('Website permission added: ' + addPermission(ev).ok);
    saveStory(ev, 'Test events third', '', true);
    v = read(form.getResponse(ev), all.getProperties());
    console.log('Both kept: ' + (v.events && v.agreed) + ', published: ' + v.published);
  } finally {
    form.deleteResponse(ev);
    PropertiesService.getScriptProperties().deleteProperty('pub_' + hash(ev));
  }
  console.log('Bad session refused: ' + !isStaff('x'));
  console.log('Responses same as before: ' + (form.getResponses().length === count) + ', edit setting same: ' + (form.canEditResponse() === before));
}
