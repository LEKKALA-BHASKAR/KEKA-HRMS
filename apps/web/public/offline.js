/*
 * The offline page (offline.html): clock in or out with no connection.
 *
 * A punch recorded here is put in the same queue the clock page uses
 * (src/lib/offline-queue.ts names the keys) with the moment it was tapped,
 * the location then, and who it is for. Nothing is sent from here: the app
 * sends the queue the next time it is open with a connection, and the
 * server judges each punch as of the moment it was recorded.
 *
 * Who it is for comes from the profile the app saved on this phone the last
 * time that person had it open. No profile (never signed in here, or signed
 * out) means no offline clock-in.
 */
(function () {
  "use strict";

  var QUEUE_KEY = "boss:offline-punches";
  var PROFILE_KEY = "boss:offline-profile";
  var QUEUE_MAX = 20;
  var SAME_TAP_MS = 60 * 1000;

  var $ = function (id) { return document.getElementById(id); };
  var time = function (ms) { return new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }); };

  function read(key, fallback) {
    try { var raw = window.localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function readQueue() {
    var list = read(QUEUE_KEY, []);
    return Array.isArray(list) ? list.filter(function (p) { return p && (p.direction === "in" || p.direction === "out") && isFinite(p.capturedAt); }) : [];
  }
  function writeQueue(list) {
    try { window.localStorage.setItem(QUEUE_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  var profile = read(PROFILE_KEY, null);
  if (!profile || typeof profile.userId !== "string" || !profile.userId) profile = null;
  var mine = function (p) { return !p.userId || (profile && p.userId === profile.userId); };

  // ---- The clock ------------------------------------------------------------------------------
  function tick() {
    var now = new Date();
    $("clock").textContent = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    $("date").textContent = now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  }
  tick();
  window.setInterval(tick, 1000);

  // ---- Notes ----------------------------------------------------------------------------------
  function say(id, text, tone) {
    var el = $(id);
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
    el.hidden = !text;
  }

  // ---- What is waiting --------------------------------------------------------------------------
  function showSaved() {
    var list = readQueue().filter(mine);
    $("saved").hidden = list.length === 0;
    $("saved-title").textContent = list.length === 1 ? "1 punch is saved on this phone" : list.length + " punches are saved on this phone";
    var ul = $("saved-list");
    ul.textContent = "";
    list.forEach(function (p) {
      var li = document.createElement("li");
      li.textContent = (p.direction === "in" ? "In" : "Out") + " at " + time(p.capturedAt);
      ul.appendChild(li);
    });
    // The likelier next punch is the solid button; both always work.
    var last = list.length ? list[list.length - 1].direction : null;
    $("in").className = last === "in" ? "" : "primary";
    $("out").className = last === "in" ? "primary" : "";
  }

  // ---- Location ---------------------------------------------------------------------------------
  var fix = null, locating = "idle";
  function locate() {
    if (!("geolocation" in navigator)) { locating = "unavailable"; showLocation(); return; }
    locating = "finding";
    showLocation();
    navigator.geolocation.watchPosition(
      function (p) { fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; locating = "found"; showLocation(); },
      function (e) { if (!fix) { locating = e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"; showLocation(); } },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 }
    );
  }
  function showLocation() {
    var text = locating === "finding" ? "Finding your location…"
      : locating === "found" ? "Location found (within " + Math.round(fix.acc) + " m). It is saved with the punch and checked when it is sent."
      : locating === "denied" ? "Location access is blocked. Allow it for this site in your browser's settings; your attendance policy needs it to clock in."
      : locating === "unavailable" ? "Your location is not available right now. Turn on location services and try again."
      : "";
    say("location", text, locating === "found" ? "ok" : locating === "finding" ? "" : "warn");
  }

  // ---- Recording a punch --------------------------------------------------------------------------
  function record(direction) {
    var queue = readQueue();
    var now = Date.now();
    var word = direction === "in" ? "clock-in" : "clock-out";
    var comment = $("comment").value.trim();
    if (profile.requireComment && !comment) { say("note", "Say where you are working from first.", "warn"); $("comment").focus(); return; }
    if (profile.requireLocation && !fix) {
      say("note", locating === "finding" ? "Still finding your location. Wait a moment and tap again." : "Your attendance policy needs your location to clock in.", "warn");
      return;
    }
    var again = queue.filter(mine).some(function (p) { return p.direction === direction && now - p.capturedAt < SAME_TAP_MS; });
    if (again) { say("note", "A " + word + " was saved a moment ago.", "warn"); return; }
    if (queue.length >= QUEUE_MAX) { say("note", "Too many punches are waiting on this phone. Connect to send them first.", "bad"); return; }
    queue.push({
      direction: direction, capturedAt: now,
      latitude: fix ? fix.lat : null, longitude: fix ? fix.lng : null, accuracy: fix ? Math.round(fix.acc) : null,
      comment: comment || null, userId: profile.userId,
    });
    if (!writeQueue(queue)) { say("note", "This phone would not save the punch (storage is full or blocked).", "bad"); return; }
    $("comment").value = "";
    say("note", "Saved your " + word + " at " + time(now) + ". It will be sent when you're back online.", "ok");
    showSaved();
  }

  // ---- Who, and whether they may ------------------------------------------------------------------
  if (!profile) {
    say("note", "To clock in without a connection, open BOSS-HR and sign in once on this phone while you have signal.", "");
  } else {
    var who = $("who");
    who.textContent = "Clocking as ";
    var b = document.createElement("b");
    b.textContent = profile.name || "you";
    who.appendChild(b);
    if (!profile.allowed) {
      say("note", "Clock-in from the phone is turned off for your attendance policy.", "");
    } else if (profile.requireSelfie) {
      say("note", "Your attendance policy asks for a selfie with each punch, which needs a connection. Try again when you have signal.", "");
    } else {
      $("punch").hidden = false;
      $("comment").hidden = !profile.requireComment;
      $("in").addEventListener("click", function () { record("in"); });
      $("out").addEventListener("click", function () { record("out"); });
      if (profile.requireLocation) locate();
    }
  }
  showSaved();

  // ---- Getting back ---------------------------------------------------------------------------------
  // Reloading asks for the page that was wanted; with a connection the app
  // opens, and it sends whatever is waiting.
  $("retry").addEventListener("click", function () { window.location.reload(); });
  window.addEventListener("online", function () { window.setTimeout(function () { window.location.reload(); }, 800); });
})();
