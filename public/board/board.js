// The big board: draws what src/lib/data/board.ts says (src/lib/board/types.ts) on a television that nobody touches for ten hours.
//
// By hand and without the site's framework, because the browser in a television is years old and slow. NOTHING NEWER THAN CHROME 79 IN HERE:
// no "?.", "??", ".at()" or replaceAll (src/lib/board/screen.test.ts looks). One timer, one request at a time, and each scene replaces the
// one before it, so that the page is as large in the evening as it was in the morning.
//
// WITHOUT A NETWORK it goes on with what it knows, and forgets by the clock: a card leaves the board 90 minutes after it was put out, and
// after a quarter of an hour without an answer everything that could be wrong by now is gone. What stays is true at any time.
(function (root) {
  "use strict";
  var MIN = 60000, DAY = 86400000;
  var FRESH = 90 * MIN, STALE = 15 * MIN, NEW = 3 * MIN;
  var EVERY = 25000, STAY = 14000;

  // ---------------------------------------------------------------- what to show, without a screen (tested)

  /** What of an answer is still true `age` ms after it was given. */
  function still(b, age) {
    var now = b.now + age, out = Object.assign({}, b, { now: now, day: (b.day + age) % DAY });
    if ((b.state === "soon" || b.state === "before") && b.opens !== null && now >= b.opens) out.state = "open";
    if (out.state === "open" && b.closes !== null && now >= b.closes) out.state = "closed";
    // "Tomorrow" is only true today.
    out.lost = b.day + age >= DAY && b.state !== "over" && b.state !== "soon";
    var old = age > STALE || out.lost || out.state !== b.state;
    out.old = old;
    out.fresh = old ? [] : b.fresh.filter(function (r) { return now - r.at < FRESH; });
    if (old) { out.wants = []; out.last = []; out.guess = []; out.map = null; out.lit = {}; }
    if (age > 60 * MIN || out.lost) out.kinds = [];
    if (b.night && age > STALE) out.night = null;
    // It can have been taken back since, so it is one of the things that a screen without a network forgets.
    if (b.word) {
      // Two at most. When the newer one is over, the older one stands alone.
      var words = [b.word].concat(b.word.also || []).filter(function (w) { return age <= STALE && !out.lost && now < w.until; }), first = words[0];
      out.word = !first ? null : words.length > 1 ? b.word : { from: first.from, text: first.text, until: first.until };
    }
    return out;
  }
  function pages(n, size) { return Math.ceil(n / size); }
  /** The scenes there is something to say in, in turn: [name, page]. Never empty. `size`: rows on a page. */
  function plan(b, size) {
    var out = [], night = b.night && b.night.state !== "soon" ? [["night", 0]] : [], i;
    if (b.lost) return [["how", 0]];
    if (b.state === "closed" || b.state === "over") return night.length ? night : [["after", 0]];
    var rest = [], wants = pages(b.wants.length, size.wants);
    if (b.state !== "open") {
      rest.push(["before", 0]);
      for (i = 0; i < wants; i++) rest.push(["wants", i]);
      if (b.kinds.length > 1) rest.push(["kinds", 0]);
      return rest;
    }
    var fresh = [], closing = b.closes !== null && b.closes - b.now <= 60 * MIN;
    for (i = 0; i < pages(b.fresh.length, size.fresh); i++) fresh.push(["fresh", i]);
    if (b.last.length) rest.push(["last", 0]); else if (closing) rest.push(["closing", 0]);
    if (wants) rest.push(["wants", 0]);
    if (b.map && Object.keys(b.lit).length > 1) rest.push(["map", 0]);
    if (wants > 1) rest.push(["wants", 1]);
    if (b.guess.length) rest.push(["guess", 0]);
    if (pages(b.last.length, size.fresh) > 1) rest.push(["last", 1]);
    if (b.kinds.length > 1) rest.push(["kinds", 0]);
    rest = rest.concat(night);
    if (!fresh.length) return rest.length > 1 ? rest : rest.concat([["how", 0]]);
    if (!rest.length) rest.push(["how", 0]);
    // What just came out is seen again after everything else.
    for (i = 0; i < Math.max(fresh.length, rest.length); i++) { out.push(fresh[i % fresh.length]); if (rest[i]) out.push(rest[i]); }
    return out;
  }
  /** ms until the next question. A hall that is closed is asked about less. */
  function pause(b, age, fails) {
    if (fails) return Math.min(EVERY * fails, 60000);
    if (!b) return 5000;
    var until = b.opens === null ? DAY : b.opens - b.now - age;
    if (b.state === "over") return 10 * MIN;
    if (b.state === "closed" || ((b.state === "soon" || b.state === "before") && until > 90 * MIN)) return b.night ? 60000 : 3 * MIN;
    return EVERY;
  }
  function two(n) { return (n < 10 ? "0" : "") + n; }
  function clock(day) { var m = Math.floor(day / MIN) % 1440, h = Math.floor(m / 60); return [(h % 12 || 12) + ":" + two(m % 60), h < 12 ? "AM" : "PM"]; }
  /** How long until something: ["2", "days"], ["1:05", "hours"], ["42", "minutes"], ["0:38", ""] */
  function span(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.ceil(s / 60);
    if (m > 48 * 60) return [String(Math.floor(m / 1440)), "days"];
    if (m > 60) return [Math.floor(m / 60) + ":" + two(m % 60), "hours"];
    if (s > 600) return [String(m), "minutes"];
    return [Math.floor(s / 60) + ":" + two(s % 60), "minutes"];
  }
  /** How long the television was off, by how much its two clocks have come apart. A week without power is as good as three days: all of it is old. */
  function asleep(more) { return more > MIN ? Math.min(more, 3 * DAY) : 0; }
  function count(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ","); }

  /** Under the countdown. A hall that is only starting has nothing to count. */
  function listed(n) {
    if (!n) return "The tables are still putting their cards up. Scan the code to look for yours.";
    return n === 1 ? "One card is listed already. Scan the code and see which table has it." : count(n) + " cards are listed already. Scan the code and see which table has yours.";
  }

  /**
   * Is there a card that this screen has not had yet, and that has just come out? Then it goes there at once. `seen` holds every card there was:
   * one that is taken out and put back is no news, and neither is anything within two minutes of the last time, or one busy vendor would hold
   * the screen all day.
   */
  function isNews(b, seen, last) {
    var is = false;
    b.fresh.forEach(function (r) {
      var k = [r.booth, r.name, r.set, r.shape].join("|");
      if (!seen[k] && b.now - r.at < NEW) is = true;
      seen[k] = 1;
    });
    return is && b.now - last >= 2 * MIN;
  }

  var pure = { isNews: isNews, listed: listed, asleep: asleep, still: still, plan: plan, pause: pause, clock: clock, span: span, count: count };
  if (!root.document) { root.board = pure; return; }

  // ---------------------------------------------------------------- the screen

  var doc = root.document, $ = function (id) { return doc.getElementById(id); };
  var el = $("board"), head = $("head"), scene = $("scene"), help = $("help"), from = el.getAttribute("data-from"), build = el.getAttribute("data-build");
  var calm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!calm) el.classList.add("motion");

  function h(tag, cls, inside) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    [].concat(inside === undefined ? [] : inside).forEach(function (x) { if (x === null || x === undefined || x === "") return; e.appendChild(typeof x === "string" ? doc.createTextNode(x) : x); });
    return e;
  }
  function booth(label, word) { return h("div", "booth", [h("small", "", word || "Booth"), h("span", label.length > 4 ? "num wide" : "num", label)]); }
  function size() { var told = el.classList.contains("told"), less = el.classList.contains("two") ? 1 : 0; return root.innerWidth <= root.innerHeight ? { fresh: told ? 6 - less : 8, wants: told ? 4 - less : 5 } : { fresh: told ? 4 - less : 6, wants: told ? 3 - less : 4 }; }

  var got = null, at = 0, fails = 0, asking = false, nextAsk = 0, i = -1, key = "", since = 0, held = 0, seen = {}, news = false, newsAt = 0, wake = null, gone = false;

  // A television left without power for a while, or one whose clock is set right by the network, has two clocks that disagree.
  function tick() { return root.performance.now(); }
  var wall = Date.now(), mono = tick(), slept = 0;
  function elapsed() { return tick() + slept; }
  function checkClocks() {
    var d = Date.now(), p = tick(), more = d - wall - (p - mono);
    wall = d; mono = p;
    if (asleep(more)) { slept += asleep(more); nextAsk = 0; }
  }
  function age() { return elapsed() - at; }

  /** Names that do not fit in one line are set smaller, and only then cut. */
  function fit(inside) {
    var all = inside.querySelectorAll(".name"), long = [].filter.call(all, function (n) { return n.scrollWidth > n.clientWidth + 1; });
    // In a list of a few words all of them have one size.
    [].forEach.call(long.length && inside.querySelector(".want, .few") ? all : long, function (n) { n.classList.add("long"); });
  }
  /** A countdown on flaps of its own, one for each figure. */
  function tiles(pair) {
    var last = pair[0].length - 1;
    return h("div", "tiles", pair[0].split("").map(function (c, i) { return c === ":" ? h("i", "num", ":") : h("span", "tile num" + (i === last && pair[0].indexOf(":") > 0 ? " fast" : ""), c); }).concat(pair[1] ? h("b", "title", pair[1]) : []));
  }

  function flap(cells, i, cls) { var f = h("div", "flap turn " + (cls || ""), cells); f.style.animationDelay = i * 85 + "ms"; return h("div", "slot", f); }
  function cardRow(c, i, time, cls) {
    var set = h("div", "set", c.set || " ");
    var cells = [h("div", "what", [h("div", "name title", c.name), h("div", "line", c.more ? [set, h("b", "", "+" + count(c.more) + " more there")] : [set])])];
    if (time) cells.unshift(h("div", "time num", time));
    if (c.shape) cells.push(h("div", "shape num", c.shape));
    return flap(cells.concat(booth(c.booth)), i, cls);
  }
  function rows(list, cls) { return h("div", "rows " + (cls || ""), list); }

  var draw = {
    fresh: function (b, page) {
      var n = size().fresh, list = b.fresh.slice(page * n, page * n + n);
      return {
        title: page ? "Also new" : "Just put out", side: b.came > 1 ? [h("span", "num", count(b.came)), " cards", h("br"), "since the doors opened"] : null,
        body: rows(list.map(function (r, i) {
          // The large clock says which half of the day it is.
          return cardRow(r, i, r.time.split(" ")[0], b.now - r.at < NEW ? "new" : "");
        }), list.length < 4 ? "few" : ""),
      };
    },
    wants: function (b, page) {
      var n = size().wants;
      return {
        title: "This hall is looking for", side: null,
        body: rows(b.wants.slice(page * n, page * n + n).map(function (w, i) {
          var cells = [h("div", "what", [h("div", "name title", w.what.charAt(0).toUpperCase() + w.what.slice(1)), h("div", "set", w.people + " or more people asked")])];
          if (w.booths.length) {
            var all = w.booths.length + w.others, others = all - 1;
            cells.push(h("div", "got", [h("p", "", [h("b", "", "Got one?"), others ? "This table and " + others + (others > 1 ? " others" : " other") : "This table", h("br"), others ? "buy cards like it" : "buys cards like it"]), booth(w.booths[0])]));
          } else cells.push(h("div", "none-yet", ["On no table here", h("br"), "that is on ShowSwap"]));
          return flap(cells, i);
        }), "want"),
      };
    },
    last: function (b, page) {
      var n = size().fresh, left = b.closes === null ? null : span(b.closes - b.now);
      return {
        title: "Last call", side: left ? [h("span", "num", left[0]), " " + left[1], h("br"), "until the doors close"] : ["Cards these tables want to", h("br"), "talk about before closing"],
        live: true, body: rows(b.last.slice(page * n, page * n + n).map(function (c, i) { return cardRow(c, i); }), b.last.length - page * n < 4 ? "few" : ""),
      };
    },
    closing: function (b) {
      return { title: "The doors close in", body: h("div", "hero", [tiles(span(b.closes - b.now)), h("p", "under title", ["Still thinking about a card?", h("br"), "Go and talk now."])]), live: true };
    },
    map: function (b) {
      return { title: "New at these tables", side: ["In the last ", h("br", "thin"), "90 minutes"], body: hall(b) };
    },
    guess: function (b) {
      return {
        title: "Guess the grade",
        body: h("div", "hero", [
          h("p", "over title", b.guess.length > 1 ? "These tables have a slab with its label covered." : "This table has a slab with its label covered."),
          h("p", "less", "Look at the card, say a number, and hear what the label says."),
          h("div", "tags", b.guess.slice(0, 8).map(function (g) { return booth(g.booth); })),
        ]),
      };
    },
    kinds: function (b) {
      return {
        title: b.state === "open" ? "On the tables now" : "On the tables at this show",
        body: rows(b.kinds.map(function (k, i) { return flap([h("div", "count num", count(k.n)), h("div", "what", h("div", "name title", k.what.charAt(0).toUpperCase() + k.what.slice(1)))], i); }), "kinds"),
      };
    },
    night: function (b) {
      var n = b.night, left = Math.max(0, n.ends - b.now), on = n.state === "on";
      return {
        title: "Trade night", side: n.place ? [n.place.slice(0, 60)] : null, live: true,
        body: h("div", "hero", [
          h("p", "over title", n.state === "paused" ? "A short break" : "Round " + n.round + " of " + n.rounds),
          on ? tiles(left > 5 * MIN ? [String(Math.ceil(left / MIN)), "minutes left"] : [span(left)[0], "left"]) : h("div", "big display", "Back in a moment"),
          h("p", "under title", "Your phone has your table."),
        ]),
      };
    },
    before: function (b) {
      var left = b.opens === null ? null : b.opens - b.now;
      return {
        title: left === null ? "Coming up" : "Doors open in", live: true,
        body: h("div", "hero", [
          left === null ? h("div", "big display", b.when) : tiles(span(left)),
          h("p", "under title", "Look before you walk in."),
          h("p", "less", listed(b.cards)),
        ]),
      };
    },
    after: function (b) {
      return { title: b.off ? "" : b.state === "over" ? "That was the show" : "The doors are closed", body: h("div", "hero", [h("div", "big display", b.after.title.replace(". ", ".\n").split("\n").map(function (x) { return h("div", "", x); })), h("p", "under title", b.after.line), b.night && h("p", "less", "Trade night: " + b.night.when)]) };
    },
    how: function () {
      return {
        title: "Ask the whole hall",
        body: h("ol", "steps", ["Scan the code", "Type the card you want", "Walk to its table"].map(function (s, i) { return h("li", "title", [h("span", "num", String(i + 1)), h("span", "", s)]); })),
      };
    },
  };

  function svg(tag, attrs, inside) {
    var e = doc.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    (inside || []).forEach(function (x) { e.appendChild(typeof x === "string" ? doc.createTextNode(x) : x); });
    return e;
  }
  var PUSH = [[0, 0], [0, -0.2], [0, 0.2], [0.35, 0], [-0.35, 0], [0.35, -0.2], [-0.35, 0.2], [0.65, 0], [-0.65, 0], [0, -0.5], [0, 0.5], [0.65, -0.4], [-0.65, 0.4]];
  function hall(b) {
    var m = b.map, far = [m.cols, m.rows, 0, 0];
    function reach(x, y, w, d) { far = [Math.min(far[0], x), Math.min(far[1], y), Math.max(far[2], x + w), Math.max(far[3], y + d)]; }
    m.booths.forEach(function (x) { reach(x[1], x[2], 1, 1); });
    m.marks.forEach(function (x) { reach(x[1], x[2], x[3], x[4]); });
    var parts = m.marks.map(function (x) {
      return svg("g", { "class": "m" }, [svg("rect", { x: x[1] + 0.06, y: x[2] + 0.06, width: x[3] - 0.12, height: x[4] - 0.12, rx: 0.15 }), svg("text", { x: x[1] + x[3] / 2, y: x[2] + x[4] / 2 + 0.2 }, [x[0]])]);
    });
    var calls = [], signs = [];
    m.booths.forEach(function (x) {
      var lit = b.lit[x[0]];
      parts.push(svg("rect", { "class": lit ? "b lit" : "b", x: x[1] + 0.06, y: x[2] + 0.06, width: 0.88, height: 0.88, rx: 0.12 }));
      if (!lit) { if (x[0].length < 5) parts.push(svg("text", { "class": "t", x: x[1] + 0.5, y: x[2] + 0.63 }, [x[0]])); return; }
      // The table itself becomes a sign. Where two are neighbors they move apart a little, and where many are, one stays small.
      var w = Math.max(1.6, x[0].length * 0.5 + 0.3), d = 1.15, spot = null;
      PUSH.some(function (p) {
        var l = Math.min(Math.max(x[1] + 0.5 - w / 2 + p[0], far[0] - 0.1), far[2] + 0.1 - w), u = x[2] + 0.5 - d / 2 + p[1];
        if (signs.some(function (s) { return s[0] < l + w && l < s[0] + s[2] && s[1] < u + d && u < s[1] + d; })) return false;
        spot = [l, u, w];
        return true;
      });
      if (!spot) { parts.push(svg("text", { "class": "t on", x: x[1] + 0.5, y: x[2] + 0.63 }, [x[0]])); return; }
      signs.push(spot);
      calls.push(svg("g", { "class": "call" }, [svg("rect", { x: spot[0], y: spot[1], width: w, height: d, rx: 0.18 }), svg("text", { x: spot[0] + w / 2, y: spot[1] + 0.9 }, [x[0]])]));
    });
    return h("div", "map", svg("svg", { viewBox: [far[0] - 0.2, far[1] - 0.4, far[2] - far[0] + 0.4, far[3] - far[1] + 0.8].join(" "), preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "The hall" }, parts.concat(calls)));
  }

  function fill(node, inside) { while (node.firstChild) node.removeChild(node.firstChild); [].concat(inside || []).forEach(function (x) { node.appendChild(typeof x === "string" ? doc.createTextNode(x) : x); }); }
  var shown = "", timer = 0, moving = false, looked = 0;
  /** `soft`: the same scene with other words: only the rows that changed turn over. */
  function put(b, name, page, soft) {
    var s = draw[name](b, page), print = s.body.textContent + (s.side ? h("p", "", s.side).textContent : "") + (name === "map" ? Object.keys(b.lit).join() : "");
    looked = elapsed(); moving = Boolean(s.live);
    if (soft && print === shown) return;
    var side = s.side ? h("p", "", s.side) : null;
    if (soft && scene.firstChild) {
      var was = scene.firstChild.children, now = s.body.children, quiet = {};
      [].forEach.call(was, function (r) { quiet[r.textContent + r.firstChild.className] = 1; });
      [].forEach.call(now, function (r) { var f = r.firstChild; if (f && f.classList && f.classList.contains("turn") && quiet[r.textContent + f.className]) f.classList.remove("turn"); });
      if (s.live) [].forEach.call(s.body.querySelectorAll(".flap"), function (f) { f.classList.remove("turn"); });
    }
    shown = print;
    fill(head, [h("h1", "display", s.title)].concat(side || []));
    if (soft && scene.firstChild) {
      // Only the figures that changed turn, and the seconds just change.
      var had = scene.querySelectorAll(".tile"), has = s.body.querySelectorAll(".tile");
      if (had.length === has.length) [].forEach.call(has, function (e, i) { if (e.textContent !== had[i].textContent && !e.classList.contains("fast")) e.classList.add("turn"); });
    }
    fill(scene, s.body);
    fit(scene);
  }
  function show(name, page) {
    var next = name + page;
    since = elapsed();
    if (next === key) { put(view(), name, page, true); return; }
    key = next; current = [name, page];
    root.clearTimeout(timer);
    if (calm || !scene.firstChild) { put(view(), name, page); return; }
    el.classList.add("leaving");
    timer = root.setTimeout(function () { put(view(), name, page); el.classList.remove("leaving"); }, 460);
  }
  var current = ["how", 0];
  function view() { return got ? still(got, age()) : null; }
  function step(by) {
    var b = view(), all = b ? plan(b, size()) : [["how", 0]];
    // Something came out this very minute: that first.
    if (news && b && b.fresh.length) { i = 0; news = false; } else i = (i + by + all.length) % all.length;
    show(all[i][0], all[i][1]);
  }

  /** What the organizer wrote to everybody stands above every scene, which has fewer rows then. A line to read: it does not move and is not red. */
  function tell(word) {
    var box = $("word"), all = word ? [word].concat(word.also || []) : [], print = all.map(function (w) { return w.from + "|" + w.text; }).join("|");
    if (box.getAttribute("data-is") === print) return;
    box.setAttribute("data-is", print);
    fill(box, all.map(function (w) { return h("div", "one", [h("p", "from", w.from), h("p", w.text.length > (all.length > 1 ? 40 : 70) ? "says long" : "says", w.text)]); }));
    el.classList.toggle("two", all.length > 1);
    el.classList.toggle("told", Boolean(word));
    shown = ""; looked = 0;
  }
  function frame() {
    tell((view() || {}).word || null);
    var b = view(), day = b ? b.day : null;
    if (day !== null) { var c = clock(day); if ($("clock").textContent !== c[0] + c[1]) fill($("clock"), [c[0], h("small", "", c[1])]); }
    var hours = !b ? "" : b.state === "open" && b.closes !== null && !b.lost ? "Open until " + clock(b.day + b.closes - b.now).join(" ") : b.state === "before" || b.state === "soon" ? b.when : "";
    if ($("hours").textContent !== hours) $("hours").textContent = hours;
    if (b && b.cards > 0 && b.state !== "over") {
      var say = b.count;
      if ($("say").getAttribute("data-n") !== say) {
        $("say").setAttribute("data-n", say);
        fill($("say"), say.split(/(\d[\d,]*)/).map(function (t, k) { return k % 2 ? h("span", "num", t) : t; }).concat(". Ask the hall."));
      }
    }
    if (b && b.off) { if ($("ask").textContent !== "Read it here") { $("ask").textContent = "Read it here"; $("say").textContent = "Its organizer has called it off."; } }
    else if (b && b.state !== "over" && $("ask").textContent === "Read it here") { $("ask").textContent = "Is your card here?"; $("say").textContent = "Ask the hall: which table has it?"; $("say").removeAttribute("data-n"); }
    else if (b && b.state === "over" && $("ask").textContent !== "Look back at it") { $("ask").textContent = "Look back at it"; $("say").textContent = "The show’s page stays."; }
    if (b && doc.body.clientWidth && !el.classList.contains("leaving")) {
      // The scene on the wall is not true any more: on to the next one. Countdowns move by themselves.
      var all = plan(b, size()), here = all.some(function (s) { return s[0] === current[0] && s[1] === current[1]; });
      if (!here) { i = -1; step(1); } else if (moving || at > looked || elapsed() - looked > 20000) put(b, current[0], current[1], true);
    }
  }

  /** The picture moves a little all the time, and the card changes sides twice an hour, so that nothing burns into the glass. */
  function drift() {
    var m = Math.floor(elapsed() / 60000), u = Math.min(root.innerWidth, root.innerHeight * 1.7778) / 100;
    el.style.transform = "translate(" + (Math.sin(m / 2.3) * 0.7 * u).toFixed(1) + "px," + (Math.cos(m / 3.1) * 0.7 * u).toFixed(1) + "px)";
    return Math.floor(m / 30) % 2 === 1;
  }

  function ask() {
    if (asking || doc.hidden) return;
    asking = true;
    var stop = root.AbortController ? new root.AbortController() : null, late = root.setTimeout(function () { if (stop) stop.abort(); }, 12000);
    root.fetch(from, { cache: "no-store", credentials: "omit", signal: stop ? stop.signal : undefined }).then(function (r) {
      // Only our own answer: the Wi-Fi of a hall says 404 to things too.
      if (r.status === 404 && /json/.test(r.headers.get("content-type") || "")) { gone = true; throw new Error("gone"); }
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (b) {
      if (!b || !b.fresh || !b.now) throw new Error("not an answer");
      var first = got === null;
      if (gone) { gone = false; $("say").removeAttribute("data-n"); }
      if (isNews(b, seen, newsAt) && !first) { news = true; newsAt = b.now; }
      got = b; at = elapsed(); fails = 0;
      if (first) { i = -1; step(1); }
      if (b.v !== build) renew(b.v);
    }).catch(function () {
      if (gone) { got = null; at = 0; fill($("say"), "This show’s page is closed."); show("how", 0); } else fails++;
    }).then(function () {
      root.clearTimeout(late);
      asking = false;
      // A show that was taken down may be back.
      nextAsk = elapsed() + (gone ? 5 * MIN : pause(got, got ? age() : 0, fails)) * (0.92 + Math.random() * 0.16);
    });
  }
  /** There is a new version of the site. The page is fetched first: a television that shows an error has nobody to help it. */
  function renew(v) {
    var tried = "";
    try { tried = root.sessionStorage.getItem("board") || ""; root.sessionStorage.setItem("board", v); } catch (e) { if (tick() < 10 * MIN) return; }
    if (tried === v) return;
    root.fetch(root.location.href, { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { if (t.indexOf('data-build="' + v + '"') > 0) root.location.reload(); else root.sessionStorage.removeItem("board"); }).catch(function () { try { root.sessionStorage.removeItem("board"); } catch (e) { /* no storage */ } });
  }

  function stayAwake() {
    if (doc.hidden || wake || !root.navigator.wakeLock) return;
    root.navigator.wakeLock.request("screen").then(function (w) { wake = w; w.addEventListener("release", function () { wake = null; }); }).catch(function () { /* on battery, or not allowed: the television's own setting then */ });
  }

  // ---------------------------------------------------------------- whoever sets it up

  var hide = 0;
  function up(ms) { help.classList.add("up"); doc.body.classList.remove("idle"); root.clearTimeout(hide); hide = root.setTimeout(function () { help.classList.remove("up"); doc.body.classList.add("idle"); }, ms); }
  function full() { var e = doc.documentElement, f = e.requestFullscreen || e.webkitRequestFullscreen; if (f) { try { var p = f.call(e); if (p && p.catch) p.catch(function () {}); } catch (x) { /* not allowed here */ } } }
  $("full").addEventListener("click", function () { full(); up(1); });
  if (!(doc.documentElement.requestFullscreen || doc.documentElement.webkitRequestFullscreen)) $("full").style.display = "none";
  doc.addEventListener("fullscreenchange", function () { $("full").style.display = doc.fullscreenElement ? "none" : ""; });
  ["mousemove", "touchstart", "focusin"].forEach(function (e) { doc.addEventListener(e, function () { up(6000); }, { passive: true }); });
  doc.addEventListener("keydown", function (e) {
    var by = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (by) { held = held ? elapsed() + 5 * MIN : 0; news = false; step(by); e.preventDefault(); }
    // Stops on a scene, and goes on by itself after five minutes.
    else if (e.key === " " && doc.activeElement === doc.body) { held = held ? 0 : elapsed() + 5 * MIN; e.preventDefault(); }
    else if (e.key === "f" || e.key === "F") full();
    else up(6000);
  });
  doc.addEventListener("visibilitychange", function () { if (!doc.hidden) { checkClocks(); nextAsk = 0; stayAwake(); } });
  root.addEventListener("online", function () { nextAsk = Math.min(nextAsk, elapsed() + 1500); });
  root.addEventListener("resize", function () { shown = ""; looked = 0; });

  show("how", 0);
  up(14000);
  stayAwake();
  ask();
  var minute = -1;
  root.setInterval(function () {
    checkClocks();
    if (doc.hidden) return;
    var m = Math.floor(elapsed() / 60000);
    if (m !== minute) { minute = m; el.setAttribute("data-side", drift() ? "other" : ""); stayAwake(); }
    if (elapsed() >= nextAsk) ask();
    if (held && elapsed() > held) held = 0;
    if (!held && elapsed() - since >= STAY && got) {
      // Sides are changed between two scenes, never under somebody's eyes.
      step(1);
      var other = el.getAttribute("data-side") === "other";
      if (other !== el.classList.contains("other")) root.setTimeout(function () { el.classList.toggle("other", other); }, calm ? 0 : 440);
    } else frame();
  }, 1000);
})(typeof window === "undefined" ? globalThis : window);
