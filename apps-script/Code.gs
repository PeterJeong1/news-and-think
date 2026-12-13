/**
 * My Column <-> Google Sheet
 * Paste this into the sheet's Extensions > Apps Script, run "setup" once, then deploy as a web app
 * (Execute as: Me, Who has access: Anyone). Put the /exec URL into SHEET_URL in write.js.
 *
 * Sheet "Columns": one row per published column. Type your feedback in the "Teacher comment" column;
 *   the student sees it in My Newspaper.
 * Sheet "Settings": B1 = start date (the level goes up by one every month from this date, up to 5).
 *   B2 = level override (1-5). Leave B2 empty to use the monthly schedule.
 */
var HEADERS = ["Date", "Name", "Level", "Story", "Category", "Question", "Headline", "Column (final)",
  "First draft", "Issues at first check", "Issues left", "Words written", "Word bank used", "Teacher comment", "ID", "Lesson ID"];

function setup() {
  var ss = SpreadsheetApp.getActive();
  var cols = ss.getSheetByName("Columns") || ss.insertSheet("Columns");
  cols.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold").setBackground("#141414").setFontColor("#ffffff");
  cols.setFrozenRows(1);
  cols.setColumnWidth(8, 420); cols.setColumnWidth(9, 300); cols.setColumnWidth(14, 300);
  cols.getRange("H:I").setWrap(true); cols.getRange("N:N").setWrap(true).setBackground("#fff8db");
  var set = ss.getSheetByName("Settings") || ss.insertSheet("Settings");
  set.getRange("A1:A2").setValues([["Start date"], ["Level override (1-5, blank = monthly)"]]).setFontWeight("bold");
  if (!set.getRange("B1").getValue()) set.getRange("B1").setValue(new Date());
  set.getRange("B1").setNumberFormat("yyyy-mm-dd");
  set.setColumnWidth(1, 280);
}

function settings_() {
  var set = SpreadsheetApp.getActive().getSheetByName("Settings");
  var start = set.getRange("B1").getValue();
  if (!(start instanceof Date)) start = new Date();
  var override = Number(set.getRange("B2").getValue());
  var now = new Date();
  var months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
  if (now.getDate() < start.getDate()) months--;
  var auto = Math.min(5, Math.max(1, months + 1));
  var manual = override >= 1 && override <= 5;
  return {
    start: Utilities.formatDate(start, Session.getScriptTimeZone(), "yyyy-MM-dd"),
    level: manual ? override : auto,
    manual: manual
  };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var s = settings_();
    var sh = SpreadsheetApp.getActive().getSheetByName("Columns");
    var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues() : [];
    var tz = Session.getScriptTimeZone();
    var columns = rows.filter(function (r) { return r[7]; }).map(function (r) {
      return {
        date: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd") : String(r[0]),
        name: r[1], level: r[2], lessonTitle: r[3], category: r[4], question: r[5], headline: r[6],
        text: r[7], errorsFirst: r[9], errorsLeft: r[10], words: r[11], comment: r[13], id: r[14], lessonId: r[15]
      };
    }).reverse();
    return json_({ ok: true, level: s.level, start: s.start, manual: s.manual, columns: columns });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var body = JSON.parse(e.postData.contents);
    if (body.action !== "publish") return json_({ ok: false, error: "unknown action" });
    var c = body.column || {};
    var cut = function (v, n) { return String(v == null ? "" : v).slice(0, n || 5000); };
    var sh = SpreadsheetApp.getActive().getSheetByName("Columns");
    sh.appendRow([cut(c.date, 10), cut(c.name, 40), Number(c.level) || "", cut(c.lessonTitle, 200), cut(c.category, 30),
      cut(c.question, 500), cut(c.headline, 200), cut(c.text), cut(c.draft), Number(c.errorsFirst) || 0,
      Number(c.errorsLeft) || 0, Number(c.words) || 0, cut(c.wordBank, 500), "", cut(c.id, 200), cut(c.lessonId, 200)]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
