"""ShowSwap explainer: one Manim scene per narration clip.

Every scene reads audio/timings.json and cues its animations on sentence
starts, then holds until clip length + TAIL, so the picture can be laid
under the audio clip by clip (see tools/build.py).
"""
import json
import pathlib

from manim import *

ROOT = pathlib.Path(__file__).resolve().parent
TIMINGS = json.loads((ROOT / "audio" / "timings.json").read_text())

LEAD = 0.6   # silence before the first clip
TAIL = 0.7   # pause after every clip
END_HOLD = 2.0  # extra hold on the last frame

# ---------------------------------------------------------------- palette
BG = "#0f1218"
FG = "#e8ebf2"
DIM = "#8a93a6"
FAINT = "#3a4356"
CARD_FILL = "#1b2130"
PANEL = "#151a25"
GLASS = "#9bd3e6"
BRAND = "#58c4dd"

FLOOR = "#4ade80"    # on the floor
BEHIND = "#facc15"   # behind the case
AWAY = "#a78bfa"     # not at the show
SALE = "#60a5fa"
TRADE = "#f472b6"
PC = "#fb923c"
SOLD = "#f87171"

CATS = ["#fb7185", "#38bdf8", "#fcd34d", "#6ee7b7"]  # card category bands

config.background_color = BG
FONT = "Inter"


# ---------------------------------------------------------------- pieces
def T(s, size=32, color=FG, weight=MEDIUM):
    return Text(s, font=FONT, font_size=size, color=color, weight=weight)


def card(w=0.62, band=CATS[0], stroke=FAINT, stroke_width=2.0):
    """A trading card: rounded body, category band, art window, text line."""
    h = w * 1.4
    body = RoundedRectangle(corner_radius=w * 0.12, width=w, height=h,
                            fill_color=CARD_FILL, fill_opacity=1,
                            stroke_color=stroke, stroke_width=stroke_width)
    top = RoundedRectangle(corner_radius=w * 0.05, width=w * 0.76, height=h * 0.13,
                           fill_color=band, fill_opacity=1, stroke_width=0)
    top.move_to(body.get_top() + DOWN * h * 0.15)
    art = RoundedRectangle(corner_radius=w * 0.05, width=w * 0.76, height=h * 0.40,
                           fill_color="#2a3348", fill_opacity=1, stroke_width=0)
    art.move_to(body.get_center() + DOWN * h * 0.03)
    dot = Circle(radius=w * 0.13, fill_color=band, fill_opacity=0.6, stroke_width=0).move_to(art)
    line = Line(LEFT * w * 0.3, RIGHT * w * 0.3, stroke_color=FAINT, stroke_width=max(1.5, w * 3))
    line.move_to(body.get_bottom() + UP * h * 0.14)
    return VGroup(body, top, art, dot, line)


def mini(w=0.3, band=CATS[0]):
    """Cheap card for big grids."""
    h = w * 1.4
    body = RoundedRectangle(corner_radius=w * 0.14, width=w, height=h,
                            fill_color=CARD_FILL, fill_opacity=1,
                            stroke_color=FAINT, stroke_width=1.5)
    top = Rectangle(width=w * 0.7, height=h * 0.16, fill_color=band, fill_opacity=1, stroke_width=0)
    top.move_to(body.get_top() + DOWN * h * 0.2)
    return VGroup(body, top)


def slab(w=0.8, band=CATS[0], grade="PSA 9"):
    """A graded card: card inside a plastic holder with a grade label."""
    c = card(w, band)
    shell = RoundedRectangle(corner_radius=w * 0.1, width=w * 1.22, height=w * 1.4 * 1.36,
                             fill_color="#121722", fill_opacity=1,
                             stroke_color="#b9c3d6", stroke_width=2.5)
    c.move_to(shell.get_center() + DOWN * w * 0.17)
    lab = RoundedRectangle(corner_radius=w * 0.04, width=w * 1.0, height=w * 0.27,
                           fill_color="#e8ebf2", fill_opacity=1, stroke_width=0)
    lab.move_to(shell.get_top() + DOWN * w * 0.22)
    txt = T(grade, size=w * 22, color="#10141c", weight=BOLD).move_to(lab)
    return VGroup(shell, c, lab, txt)


def pill(text, color, size=28, fill=0.16, text_color=None, weight=SEMIBOLD):
    t = T(text, size=size, color=text_color or color, weight=weight)
    h = size / 48 * 0.62 + 0.34
    box = RoundedRectangle(corner_radius=h / 2, width=t.width + 0.6, height=h,
                           fill_color=color, fill_opacity=fill,
                           stroke_color=color, stroke_width=2.5)
    return VGroup(box, t.move_to(box))


def panel(w, h, stroke=FAINT, fill=PANEL, r=0.18, sw=2.5):
    return RoundedRectangle(corner_radius=r, width=w, height=h, fill_color=fill,
                            fill_opacity=1, stroke_color=stroke, stroke_width=sw)


def bubble(lines, color=FG, tail="left", pad=0.45):
    """Speech bubble; `lines` is a list of Text mobjects."""
    body = VGroup(*lines).arrange(DOWN, aligned_edge=LEFT, buff=0.22)
    box = panel(body.width + 2 * pad, body.height + 2 * pad, stroke=color, r=0.3, sw=3)
    body.move_to(box)
    s = 0.28
    if tail == "left":
        tri = Polygon(box.get_left() + UP * s, box.get_left() + DOWN * s, box.get_left() + LEFT * 0.45)
    elif tail == "right":
        tri = Polygon(box.get_right() + UP * s, box.get_right() + DOWN * s, box.get_right() + RIGHT * 0.45)
    else:  # down
        tri = Polygon(box.get_bottom() + LEFT * s, box.get_bottom() + RIGHT * s, box.get_bottom() + DOWN * 0.45)
    tri.set_fill(color, 1).set_stroke(color, 0)
    return VGroup(tri, box, body)


def check(color=FLOOR, size=0.3, sw=6):
    m = VMobject(stroke_color=color, stroke_width=sw)
    m.set_points_as_corners([LEFT * size * 0.6 + UP * size * 0.05, DOWN * size * 0.45 + LEFT * size * 0.1,
                             RIGHT * size * 0.7 + UP * size * 0.55])
    return m


def glass_case(w, h):
    return RoundedRectangle(corner_radius=0.12, width=w, height=h, fill_color=GLASS,
                            fill_opacity=0.07, stroke_color=GLASS, stroke_width=3)


def card_grid(cols, rows, dx, dy, make):
    g = VGroup()
    for r in range(rows):
        for c in range(cols):
            m = make(r * cols + c)
            m.move_to(RIGHT * (c - (cols - 1) / 2) * dx + DOWN * (r - (rows - 1) / 2) * dy)
            g.add(m)
    return g


ROWS = "ABC"
COLS = [11, 12, 13, 14, 15, 16]


def floor_map(bw, bh, dx, dy, label_size):
    """Show floor: 3 rows of 6 booths, A11..C16. Returns (group, {name: booth})."""
    g, booths = VGroup(), {}
    for r, row in enumerate(ROWS):
        for c, num in enumerate(COLS):
            sq = RoundedRectangle(corner_radius=0.08, width=bw, height=bh, fill_color=PANEL,
                                  fill_opacity=1, stroke_color=FAINT, stroke_width=2.5)
            sq.move_to(RIGHT * (c - 2.5) * dx + DOWN * (r - 1) * dy)
            lab = T(f"{row}{num}", size=label_size, color=DIM).move_to(sq)
            b = VGroup(sq, lab)
            booths[f"{row}{num}"] = b
            g.add(b)
    return g, booths


APPS = [("Collectr", CATS[1]), ("Alt", CATS[0]), ("Card Ladder", CATS[2]), ("Rare Candy", CATS[3])]
NODE_X = -4.75
NODE_YS = [1.95, 0.65, -0.65, -1.95]


def app_node(name, color):
    box = panel(3.9, 1.0, stroke="#56617a")
    icon = VGroup(mini(0.26, color), mini(0.26, color)).arrange(RIGHT, buff=-0.12)
    icon[1].shift(DOWN * 0.06)
    icon.move_to(box.get_left() + RIGHT * 0.55)
    t = T(name, size=30).next_to(icon, RIGHT, buff=0.28)
    return VGroup(box, icon, t)


def app_nodes():
    return VGroup(*[app_node(n, c).move_to([NODE_X, y, 0]) for (n, c), y in zip(APPS, NODE_YS)])


def entered_once():
    t = T("Entered once.", size=60, weight=BOLD)
    sub = T("The whole collection", size=32, color=DIM)
    g = VGroup(t, sub).arrange(DOWN, buff=0.3).move_to([2.4, 0.0, 0])
    return g


# ---------------------------------------------------------------- base
class Clip(Scene):
    sid = ""
    lead = 0.0
    tail = TAIL

    def setup(self):
        self.tm = TIMINGS[self.sid]
        self._head = None

    @property
    def now(self):
        return self.renderer.time

    def cue(self, i, frac=0.0):
        """Scene time of sentence i (plus a fraction of the way through it)."""
        s = self.tm["sentences"][i]
        return self.lead + s["start"] + frac * (s["end"] - s["start"])

    def until(self, t):
        dt = t - self.now
        if dt > 1 / 60:
            self.wait(dt)
        elif dt < -0.15:
            print(f"!! {self.sid}: late by {-dt:.2f}s at t={t:.2f}")

    def headline(self, text, run_time=0.5, color=FG):
        new = T(text, size=46, weight=BOLD, color=color).move_to(UP * 3.3)
        if self._head is None:
            self.play(FadeIn(new, shift=DOWN * 0.2), run_time=run_time)
        else:
            self.play(FadeOut(self._head, shift=UP * 0.2), run_time=run_time * 0.4)
            self.play(FadeIn(new, shift=UP * 0.2), run_time=run_time * 0.6)
        self._head = new

    def finish(self, fade=True, hold=0.0):
        end = self.lead + self.tm["duration"] + self.tail + hold
        if fade:
            self.until(end - 0.45)
            self.play(*[FadeOut(m) for m in self.mobjects], run_time=0.45)
        self.until(end)


# ---------------------------------------------------------------- 1
class S1Case(Clip):
    sid = "s1_case"
    lead = LEAD
    tail = 1.2

    def construct(self):
        def table(n_cards=6):
            case = glass_case(2.6, 1.3)
            cards = card_grid(3, 2, 0.62, 0.56, lambda i: mini(0.3, CATS[i % 4])).move_to(case)
            top = Line(LEFT * 1.7, RIGHT * 1.7, stroke_color=DIM, stroke_width=5).next_to(case, DOWN, buff=0.04)
            legs = VGroup(Line(top.get_left() + RIGHT * 0.2, top.get_left() + RIGHT * 0.2 + DOWN * 1.1),
                          Line(top.get_right() + LEFT * 0.2, top.get_right() + LEFT * 0.2 + DOWN * 1.1))
            legs.set_stroke(DIM, 4)
            return VGroup(case, cards, top, legs)

        tables = VGroup(*[table().scale(1.25).move_to([x, -0.2, 0]) for x in (-4.65, 0, 4.65)])
        self.headline("A card show", run_time=0.5)
        # "Picture a card show. Rows of tables, and on every table, a glass case."
        self.until(self.cue(0, 0.3))
        self.play(LaggedStart(*[AnimationGroup(Create(t[2]), Create(t[3])) for t in tables], lag_ratio=0.25),
                  run_time=1.3)
        self.until(self.cue(1, 0.25))
        self.play(LaggedStart(*[AnimationGroup(Create(t[0]), FadeIn(t[1])) for t in tables], lag_ratio=0.25),
                  run_time=1.4)

        # "That case holds maybe six cards."
        self.until(self.cue(2) - 0.3)
        mid = tables[1]
        mid.generate_target()
        mid.target.scale(1.2)
        mid.target.shift(np.array([-4.1, 0.95, 0]) - mid.target[0].get_center())
        self.play(FadeOut(tables[0], shift=LEFT), FadeOut(tables[2], shift=RIGHT), MoveToTarget(mid), run_time=0.9)
        # stretch the legs down so a box fits under the table
        case, cards, top, legs = mid
        new_legs = VGroup(Line(top.get_left() + RIGHT * 0.3, [top.get_left()[0] + 0.3, -2.95, 0]),
                          Line(top.get_right() + LEFT * 0.3, [top.get_right()[0] - 0.3, -2.95, 0])).set_stroke(DIM, 4)
        six = T("In the case: 6", size=34, color=GLASS, weight=SEMIBOLD).next_to(case, UP, buff=0.25)
        self.play(Transform(legs, new_legs), FadeIn(six, shift=UP * 0.15),
                  LaggedStart(*[Indicate(c, scale_factor=1.25, color=FG) for c in cards], lag_ratio=0.12),
                  run_time=1.2)
        self.headline("The case holds six.", run_time=0.4)

        # "The vendor behind it owns hundreds."
        self.until(self.cue(3))
        dx, dy = 0.44, 0.56
        owned = card_grid(12, 7, dx, dy, lambda i: mini(0.3, CATS[(i * 7 + i // 5) % 4]).set_opacity(0.5))
        owned.move_to([3.1, -0.75, 0])
        self.play(LaggedStart(*[FadeIn(m, scale=0.6) for m in owned], lag_ratio=0.012), run_time=1.5)
        self.headline("The vendor owns hundreds.", run_time=0.4)

        # "The best ones are in a box under the table, or at home."
        self.until(self.cue(4, 0.18))
        box = Rectangle(width=3.9, height=1.95, stroke_color=BEHIND, stroke_width=3,
                        fill_color=BEHIND, fill_opacity=0.05).move_to([-4.1, -1.75, 0])
        box_lab = T("Box under the table", size=30, color=BEHIND, weight=SEMIBOLD).next_to(box, DOWN, buff=0.38)
        box_slots = card_grid(8, 3, dx, dy, lambda i: Dot(radius=0.01)).move_to(box)
        boxed = owned[:24]
        self.play(Create(box),
                  LaggedStart(*[m.animate.move_to(s) for m, s in zip(boxed, box_slots)], lag_ratio=0.03),
                  FadeIn(box_lab, shift=UP * 0.15), run_time=1.3)

        self.until(self.cue(4, 0.66))
        home = owned[24:]
        body = Rectangle(width=5.9, height=3.25).move_to([3.1, -1.25, 0])
        roof = Polygon(body.get_corner(UL) + LEFT * 0.35, body.get_top() + UP * 1.35, body.get_corner(UR) + RIGHT * 0.35)
        house = VGroup(body, roof).set_stroke(AWAY, 3).set_fill(AWAY, 0.05)
        home_lab = T("At home", size=30, color=AWAY, weight=SEMIBOLD).next_to(body, DOWN, buff=0.22)
        self.play(home.animate.move_to(body), Create(house), FadeIn(home_lab, shift=UP * 0.15), run_time=0.9)
        self.finish()


# ---------------------------------------------------------------- 2
class S2Floor(Clip):
    sid = "s2_floor"

    def construct(self):
        fmap, booths = floor_map(1.05, 0.8, 1.3, 1.7, 26)
        fmap.move_to([-2.9, -0.7, 0])
        aisle = booths["A11"].get_center()[1] - 0.85
        you = Dot(radius=0.17, color=FG).move_to([booths["A11"].get_center()[0] - 0.45, aisle, 0])
        self.play(FadeIn(fmap, lag_ratio=0.03), FadeIn(you), run_time=0.6)
        self.headline("Looking for one card", run_time=0.4)

        # walk and ask, booth by booth
        stops = ["A11", "A12", "B13", "A14", "B15"]
        t0, t1 = self.now, self.cue(1) - 0.3
        per = (t1 - t0) / len(stops)
        crosses = VGroup()
        for k, name in enumerate(stops):
            b = booths[name]
            x = b.get_center()[0]
            q = T("?", size=44, color=BEHIND, weight=BOLD).move_to([x + 0.38, aisle, 0])
            cr = Cross(scale_factor=0.12, stroke_color=SOLD, stroke_width=4).move_to(b[0].get_corner(UR) + DL * 0.2)
            crosses.add(cr)
            self.play(you.animate.move_to([x, aisle, 0]), run_time=0.26)
            self.play(FadeIn(q, scale=0.5), b[0].animate.set_stroke(FG, 4), run_time=0.14)
            self.until(t0 + per * (k + 1) - 0.2)
            self.play(FadeOut(q, shift=UP * 0.2), b[0].animate.set_stroke(FAINT, 2.5), Create(cr), run_time=0.16)
            self.until(t0 + per * (k + 1))

        # "Do you have this holo?"
        self.until(self.cue(1) - 0.25)
        ask = bubble([T("Do you have", size=42, weight=SEMIBOLD), T("this holo?", size=42, weight=SEMIBOLD)],
                     color=FG, tail="left").move_to([3.9, 0.75, 0])
        self.play(FadeIn(ask, scale=0.85, shift=RIGHT * 0.2), run_time=0.45)
        self.headline("Asking, booth by booth", run_time=0.4)

        # "Vendors hear that all day."
        self.until(self.cue(2))
        qs = VGroup(*[T("?", size=36, color=BEHIND, weight=BOLD).move_to(b.get_corner(UL) + RIGHT * 0.16 + UP * 0.27)
                      for b in booths.values()])
        self.play(LaggedStart(*[FadeIn(q, scale=0.4) for q in qs], lag_ratio=0.06), run_time=1.4)

        # "Often the honest answer is: yes, but it's not out."
        self.until(self.cue(3, 0.45))
        ans = bubble([T("Yes…", size=42, color=BEHIND, weight=BOLD), T("but it's not out.", size=40, weight=SEMIBOLD)],
                     color=BEHIND, tail="left").move_to([3.9, -1.95, 0])
        self.play(FadeIn(ans, scale=0.85, shift=RIGHT * 0.2), run_time=0.5)
        self.finish()


# ---------------------------------------------------------------- 3
class S3Apps(Clip):
    sid = "s3_apps"

    def construct(self):
        self.headline("It's already in an app.", run_time=0.5)
        # "Most vendors already keep their whole collection in an app"
        self.until(self.cue(1) - 0.1)
        cards = card_grid(6, 6, 0.46, 0.6, lambda i: mini(0.32, CATS[(i * 5 + i // 4) % 4])).move_to([0, -0.55, 0])
        self.play(LaggedStart(*[FadeIn(m, scale=0.5) for m in cards], lag_ratio=0.02), run_time=1.3)
        phone = RoundedRectangle(corner_radius=0.35, width=3.5, height=4.7, stroke_color=FG, stroke_width=4,
                                 fill_color=PANEL, fill_opacity=0.4).move_to(cards).shift(UP * 0.1)
        notch = Line(LEFT * 0.35, RIGHT * 0.35, stroke_color=FG, stroke_width=5).move_to(phone.get_top() + DOWN * 0.22)
        self.until(self.cue(1, 0.3))
        self.play(Create(phone), FadeIn(notch), run_time=1.0)

        # "... like Collectr, Alt, Card Ladder or Rare Candy."
        nodes = app_nodes()
        names_at = [0.58, 0.69, 0.78, 0.9]
        self.until(self.cue(1, names_at[0]) - 0.35)
        self.play(FadeOut(VGroup(phone, notch, cards), target_position=nodes[0], scale=0.2),
                  FadeIn(nodes[0], scale=0.8), run_time=0.6)
        for i in (1, 2, 3):
            self.until(self.cue(1, names_at[i]) - 0.15)
            self.play(FadeIn(nodes[i], shift=RIGHT * 0.4), run_time=0.35)

        # "They typed it in once."
        self.until(self.cue(2))
        eo = entered_once()
        self.play(Write(eo[0]), run_time=0.8)
        self.play(FadeIn(eo[1], shift=UP * 0.15), run_time=0.4)
        self.finish(fade=False)


# ---------------------------------------------------------------- 4
class S4Import(Clip):
    sid = "s4_import"

    def construct(self):
        nodes = app_nodes()
        eo = entered_once()
        self._head = T("It's already in an app.", size=46, weight=BOLD).move_to(UP * 3.3)
        self.add(nodes, eo, self._head)

        # "ShowSwap starts there."
        ss_box = RoundedRectangle(corner_radius=0.25, width=4.5, height=2.0, fill_color=BRAND, fill_opacity=0.14,
                                  stroke_color=BRAND, stroke_width=4).move_to([2.9, 0.1, 0])
        ss_name = T("ShowSwap", size=48, color=BRAND, weight=BOLD).move_to(ss_box)
        self.play(FadeOut(eo, shift=RIGHT * 0.3), FadeIn(VGroup(ss_box, ss_name), scale=0.85), run_time=0.7)
        self.headline("Import once. Keep it.", run_time=0.4)

        # "A show opts in."
        self.until(self.cue(1))
        opt = pill("Show: opted in", FLOOR, size=30).move_to([2.9, 2.0, 0])
        ck = check(FLOOR, 0.22, 5).next_to(opt, RIGHT, buff=0.2)
        link = Line(opt.get_bottom(), ss_box.get_top(), stroke_color=FLOOR, stroke_width=3)
        self.play(FadeIn(opt, shift=DOWN * 0.2), Create(link), Create(ck), run_time=0.6)

        # "You export your collection from the app you already use, and import it one time."
        self.until(self.cue(2) - 0.1)
        arrows = VGroup()
        for i, n in enumerate(nodes):
            end = ss_box.get_left() + UP * (0.6 - i * 0.4)
            arrows.add(Arrow(n.get_right(), end, buff=0.12, stroke_width=4, color=FAINT,
                             max_tip_length_to_length_ratio=0.06))
        self.play(LaggedStart(*[GrowArrow(a) for a in arrows], lag_ratio=0.1),
                  nodes[0][0].animate.set_stroke(BRAND, 4), run_time=0.8)
        exp = T("export", size=30, color=BRAND, weight=SEMIBOLD).move_to([-1.55, 2.15, 0])
        self.play(arrows[0].animate.set_color(BRAND), FadeIn(exp, shift=RIGHT * 0.2), run_time=0.4)

        flow_start = self.now
        flow_end = self.cue(2, 0.97)
        a0 = arrows[0]
        path = Line(a0.get_start(), a0.get_end())
        flyers = VGroup(*[mini(0.3, CATS[i % 4]).move_to(a0.get_start()).set_opacity(0) for i in range(10)])
        self.add(flyers)

        def fly(m):
            return Succession(m.animate(run_time=0.01).set_opacity(1),
                              MoveAlongPath(m, path, run_time=1.0, rate_func=smooth),
                              FadeOut(m, scale=0.3, run_time=0.15))

        imp = T("imported once", size=28, color=FLOOR, weight=SEMIBOLD)
        imp_ck = check(FLOOR, 0.18, 4)
        imp_g = VGroup(imp, imp_ck).arrange(RIGHT, buff=0.18)
        self.play(LaggedStart(*[fly(m) for m in flyers], lag_ratio=0.22), run_time=flow_end - flow_start - 0.6)
        imp_g.move_to(ss_box.get_center() + DOWN * 0.45)
        self.play(ss_name.animate.shift(UP * 0.3), FadeIn(imp_g, shift=UP * 0.15),
                  Indicate(ss_box, scale_factor=1.05, color=BRAND), run_time=0.6)

        # "It stays with you from show to show."
        self.until(self.cue(3))
        chips = VGroup(*[pill(s, BRAND, size=26, fill=0.08, text_color=FG) for s in
                         ("This show", "Next show", "And the next")]).arrange(RIGHT, buff=0.3)
        if chips.width > 7.2:
            chips.scale_to_fit_width(7.2)
        chips.move_to([2.9, -2.45, 0])
        lines = VGroup(*[Line(ss_box.get_bottom(), c.get_top(), stroke_color=BRAND, stroke_width=3, buff=0.06)
                         for c in chips])
        self.play(LaggedStart(*[AnimationGroup(Create(l), FadeIn(c, shift=DOWN * 0.15))
                                for l, c in zip(lines, chips)], lag_ratio=0.35), run_time=1.5)
        self.finish()


# ---------------------------------------------------------------- 5
LANES = [("On the floor", "in the case", FLOOR), ("Behind the case", "ask to see it", BEHIND),
         ("Not at the show", "by arrangement", AWAY)]


class S5Where(Clip):
    sid = "s5_where"

    def construct(self):
        self.headline("Curate a case for each show", run_time=0.5)
        frame = RoundedRectangle(corner_radius=0.2, width=13.2, height=5.5, stroke_color=GLASS, stroke_width=3,
                                 fill_color=GLASS, fill_opacity=0.04).move_to([0, -0.85, 0])
        tab = T("Your virtual case", size=30, color=GLASS, weight=SEMIBOLD)
        tab.move_to(frame.get_corner(UL) + RIGHT * (0.4 + tab.width / 2) + DOWN * 0.42)
        self.play(Create(frame), FadeIn(tab), run_time=0.6)

        counts = [5, 7, 6]
        n = sum(counts)
        cards = VGroup(*[card(0.62, CATS[(i * 3 + i // 4) % 4]) for i in range(n)])
        start = card_grid(9, 2, 1.25, 1.2, lambda i: Dot(radius=0.01)).move_to([0, -1.1, 0])
        for c, s in zip(cards, start):
            c.move_to(s)
        self.play(LaggedStart(*[FadeIn(c, shift=RIGHT * 0.6) for c in cards], lag_ratio=0.05), run_time=1.2)

        # "... and add your booth number."
        self.until(self.cue(0, 0.66))
        booth = pill("Booth B14", FG, size=30, fill=0.1)
        booth.move_to(frame.get_corner(UR) + LEFT * (0.4 + booth.width / 2) + DOWN * 0.45)
        self.play(FadeIn(booth, scale=0.7), run_time=0.4)
        self.play(Indicate(booth, scale_factor=1.12, color=FG), run_time=0.5)

        # "Every card says where it is: ..."
        self.until(self.cue(1) - 0.1)
        xs = [-4.3, 0, 4.3]
        lanes, heads, subs = VGroup(), VGroup(), VGroup()
        for (name, sub, col), x in zip(LANES, xs):
            r = RoundedRectangle(corner_radius=0.15, width=4.0, height=3.75, stroke_color=FAINT, stroke_width=2.5,
                                 fill_color=PANEL, fill_opacity=0.6).move_to([x, -1.5, 0])
            lanes.add(r)
            heads.add(T(name, size=32, color=col, weight=BOLD).move_to([x, 0.75, 0]))
            subs.add(T(sub, size=26, color=DIM).move_to(r.get_bottom() + UP * 0.32))
        for r in lanes:
            r.set_z_index(-1)
        self.play(LaggedStart(*[FadeIn(r) for r in lanes], lag_ratio=0.2), run_time=0.8)
        self.headline("Every card says where it is", run_time=0.4)

        fracs = [0.37, 0.57, 0.76]
        idx = 0
        for k, ((name, sub, col), x) in enumerate(zip(LANES, xs)):
            group = cards[idx: idx + counts[k]]
            idx += counts[k]
            slots = []
            for j in range(counts[k]):
                row, colj = divmod(j, 3)
                in_row = min(3, counts[k] - row * 3)
                slots.append([x + (colj - (in_row - 1) / 2) * 1.05, -0.35 - row * 1.0, 0])
            self.until(self.cue(1, fracs[k]) - 0.15)
            for c, slot in zip(group, slots):
                c.generate_target()
                c.target.move_to(slot)
                c.target[0].set_stroke(col, 3)
            self.play(FadeIn(heads[k], shift=DOWN * 0.15), lanes[k].animate.set_stroke(col, 3),
                      LaggedStart(*[MoveToTarget(c) for c in group], lag_ratio=0.06),
                      FadeIn(subs[k]), run_time=0.7)
        self.finish()


# ---------------------------------------------------------------- 6
class S6Intent(Clip):
    sid = "s6_intent"

    def construct(self):
        self.headline("…and what it's there for", run_time=0.5)
        xs = [-4.2, 0, 4.2]
        locs = [LANES[0], LANES[2], LANES[1]]
        intents = [("For sale", SALE), ("For trade", TRADE), ("PC", PC)]
        groups = []
        for x, (lname, _, lcol), band in zip(xs, locs, [CATS[1], CATS[3], CATS[0]]):
            c = card(1.7, band, stroke=lcol, stroke_width=4).move_to([x, -0.3, 0])
            chip = pill(lname, lcol, size=26).next_to(c, DOWN, buff=0.3)
            groups.append(VGroup(c, chip))
        self.play(LaggedStart(*[FadeIn(g, shift=UP * 0.3) for g in groups], lag_ratio=0.2), run_time=1.2)

        tags = []
        fr = [0.44, 0.56, 0.68]
        for k, ((name, col), x) in enumerate(zip(intents, xs)):
            tag = pill(name, col, size=36, fill=0.22).move_to([x, 1.6, 0])
            tags.append(tag)
            self.until(self.cue(0, fr[k]) - 0.1)
            self.play(FadeIn(tag, scale=0.6), run_time=0.35)
        # "... your personal collection."
        self.until(self.cue(0, 0.8))
        wide = pill("PC · personal collection", PC, size=28, fill=0.22).move_to([xs[2], 1.6, 0])
        self.play(ReplacementTransform(tags[2][0], wide[0]), FadeOut(tags[2][1]), FadeIn(wide[1]), run_time=0.5)
        tags[2] = wide

        # "Not for sale, but come talk to me, and I'll show it to you."
        self.until(self.cue(1) - 0.45)
        pcg = VGroup(groups[2], tags[2])
        self.play(FadeOut(groups[0]), FadeOut(groups[1]), FadeOut(tags[0]), FadeOut(tags[1]),
                  pcg.animate.shift(LEFT * (xs[2] + 4.0)), run_time=0.55)
        l1 = T("Not for sale.", size=44, weight=SEMIBOLD)
        l2 = T("But come talk to me.", size=44, weight=SEMIBOLD)
        l3 = T("I'll show it to you.", size=44, color=PC, weight=BOLD)
        b = bubble([l1, l2, l3], color=PC, tail="left").move_to([2.95, -0.3, 0])
        l2.set_opacity(0)
        l3.set_opacity(0)
        self.play(FadeIn(b, scale=0.9), run_time=0.4)
        self.until(self.cue(1, 0.23))
        self.play(l2.animate.set_opacity(1), run_time=0.35)
        self.until(self.cue(1, 0.62))
        self.play(l3.animate.set_opacity(1), run_time=0.35)
        self.finish()


# ---------------------------------------------------------------- 7
class S7Search(Clip):
    sid = "s7_search"

    def construct(self):
        fmap, booths = floor_map(1.0, 0.8, 1.15, 1.3, 24)
        fmap.move_to([3.45, -0.75, 0])
        map_lab = T("Show floor", size=28, color=DIM).next_to(fmap, UP, buff=0.3)
        self.play(FadeIn(fmap, lag_ratio=0.03), FadeIn(map_lab), run_time=0.6)
        self.headline("Before the show: who's coming", run_time=0.4)

        vendors = [("Holo Haven", "B14", "212 cards"), ("Slab City", "A12", "96 cards"),
                   ("Corner Box", "C15", "140 cards")]
        rows = VGroup()
        for i, (name, booth, cnt) in enumerate(vendors):
            box = panel(6.2, 0.95).move_to([-3.7, 1.35 - i * 1.2, 0])
            nm = T(name, size=30, weight=SEMIBOLD)
            nm.move_to(box.get_left() + RIGHT * (0.3 + nm.width / 2))
            bp = pill(booth, BRAND, size=24)
            bp.move_to(box.get_right() + LEFT * (0.25 + bp.width / 2))
            ct = T(cnt, size=24, color=DIM)
            ct.next_to(bp, LEFT, buff=0.25)
            rows.add(VGroup(box, nm, bp, ct))
        for i, r in enumerate(rows):
            self.until(self.cue(0, 0.3 + i * 0.2))
            b = booths[vendors[i][1]]
            self.play(FadeIn(r, shift=RIGHT * 0.3), b[0].animate.set_stroke(BRAND, 4),
                      b[1].animate.set_color(BRAND), run_time=0.45)

        # "At the show, anyone can search a card."
        self.until(self.cue(1) - 0.3)
        self.play(FadeOut(rows, shift=LEFT * 0.3),
                  *[booths[v[1]][0].animate.set_stroke(FAINT, 2.5) for v in vendors],
                  *[booths[v[1]][1].animate.set_color(DIM) for v in vendors], run_time=0.45)
        self.headline("At the show: search any card", run_time=0.4)
        bar = RoundedRectangle(corner_radius=0.45, width=6.2, height=0.9, fill_color=PANEL, fill_opacity=1,
                               stroke_color=FG, stroke_width=3).move_to([-3.7, 1.55, 0])
        lens = VGroup(Circle(radius=0.15, stroke_color=DIM, stroke_width=4),
                      Line(ORIGIN, DR * 0.16, stroke_color=DIM, stroke_width=4).shift(DR * 0.11))
        lens.move_to(bar.get_left() + RIGHT * 0.5)
        self.play(FadeIn(bar, scale=0.9), FadeIn(lens), run_time=0.5)
        caret = Line(UP * 0.22, DOWN * 0.22, stroke_color=BRAND, stroke_width=4).next_to(lens, RIGHT, buff=0.25)
        self.play(FadeIn(caret), run_time=0.2)

        # "Charizard, Base Set, PSA 9."
        self.until(self.cue(2) - 0.05)
        q = T("Charizard Base Set PSA 9", size=28)
        q.next_to(lens, RIGHT, buff=0.25)
        self.remove(caret)
        self.play(ShowIncreasingSubsets(q, rate_func=linear), run_time=self.cue(2, 0.95) - self.now)

        # "And get an answer: yes."
        self.until(self.cue(3, 0.25))
        res = panel(6.2, 2.75, stroke=FAINT).move_to([-3.7, -1.05, 0])
        sl = slab(0.85, CATS[0]).move_to(res.get_left() + RIGHT * 0.95)
        self.play(FadeIn(res, shift=UP * 0.2), FadeIn(sl, shift=UP * 0.2), run_time=0.45)
        yes = T("Yes", size=64, color=FLOOR, weight=BOLD)
        yes.move_to([sl.get_right()[0] + 0.45 + yes.width / 2, -0.4, 0])
        yck = check(FLOOR, 0.3, 7).next_to(yes, RIGHT, buff=0.3)
        self.until(self.cue(3, 0.72))
        self.play(FadeIn(yes, scale=0.6), Create(yck), run_time=0.4)

        # "Booth B14, behind the case."
        self.until(self.cue(4) - 0.1)
        where = T("Booth B14", size=40, weight=BOLD)
        where.move_to([yes.get_left()[0] + where.width / 2, -1.25, 0])
        b14 = booths["B14"]
        aisle_y = (booths["A14"].get_bottom()[1] + b14.get_top()[1]) / 2
        route = VMobject(stroke_color=BEHIND, stroke_width=6)
        route.set_points_as_corners([[res.get_right()[0], aisle_y, 0], [b14.get_center()[0], aisle_y, 0],
                                     b14.get_top()])
        self.play(FadeIn(where, shift=RIGHT * 0.2), Create(route, rate_func=smooth), run_time=0.7)
        big = T("B14", size=30, color=BG, weight=BOLD).move_to(b14)
        self.play(b14[0].animate.set_fill(BEHIND, 1).set_stroke(BEHIND, 4), FadeOut(b14[1]), FadeIn(big),
                  Flash(b14, color=BEHIND, line_length=0.3, flash_radius=0.85, num_lines=14), run_time=0.5)
        self.until(self.cue(4, 0.5))
        tag = pill("Behind the case", BEHIND, size=28)
        tag.move_to([yes.get_left()[0] + tag.width / 2, -1.95, 0])
        self.play(FadeIn(tag, shift=UP * 0.15), run_time=0.4)
        self.finish()


# ---------------------------------------------------------------- 8
class S8Reserve(Clip):
    sid = "s8_reserve"

    def construct(self):
        self.headline("Reserve it. Ask about a trade.", run_time=0.5)
        y0 = 1.25
        you = VGroup(Dot(radius=0.24, color=FG), T("You", size=30, color=DIM)).arrange(DOWN, buff=0.22)
        you.move_to([-5.9, y0 - 0.1, 0])
        vb = RoundedRectangle(corner_radius=0.1, width=1.5, height=1.1, fill_color=PANEL, fill_opacity=1,
                              stroke_color=BEHIND, stroke_width=3)
        vend = VGroup(VGroup(vb, T("B14", size=32, color=BEHIND, weight=BOLD).move_to(vb)),
                      T("Vendor", size=30, color=DIM)).arrange(DOWN, buff=0.2).move_to([5.9, y0 - 0.1, 0])
        xs = [-4.8, -2.4, 0, 2.4, 4.8]
        row = VGroup(*[card(1.05, CATS[i % 4], stroke=[FLOOR, BEHIND, FLOOR, AWAY, BEHIND][i], stroke_width=3)
                       .move_to([x, -1.15, 0]) for i, x in enumerate(xs)])
        self.play(FadeIn(you), FadeIn(vend),
                  LaggedStart(*[FadeIn(c, shift=UP * 0.3) for c in row], lag_ratio=0.08), run_time=0.7)

        # reserve tag travels to the vendor
        rt = pill("Reserved · Sat, around 2", BEHIND, size=30)
        rt.move_to([-3.2, y0 + 0.6, 0])
        self.play(FadeIn(rt, scale=0.6), run_time=0.35)
        self.until(self.cue(0, 0.3))
        self.play(rt.animate.move_to([4.9 - rt.width / 2, y0 + 0.6, 0]), run_time=1.1)
        self.play(Indicate(vend[0], scale_factor=1.12, color=BEHIND), run_time=0.5)

        # "... or message them about a trade."
        self.until(self.cue(0, 0.7) - 0.1)
        msg = bubble([T("Trade for my Lugia?", size=30)], color=TRADE, tail="right", pad=0.28)
        msg.move_to([-3.3, y0 - 0.65, 0])
        self.play(FadeIn(msg, scale=0.6), run_time=0.3)
        self.play(msg.animate.move_to([4.9 - msg.width / 2, y0 - 0.65, 0]), run_time=1.0)

        # "When a card is reserved, sold or traded, the vendor marks it..."
        self.until(self.cue(1) - 0.2)
        self.headline("The vendor marks it. Live.", run_time=0.4)

        marks = [(1, "Reserved", BEHIND, 0.2), (2, "Sold", SOLD, 0.34), (3, "Traded", TRADE, 0.46)]
        for i, word, col, fr in marks:
            self.until(self.cue(1, fr) - 0.15)
            c = row[i]
            stamp = pill(word, col, size=28, fill=0.25).next_to(c, DOWN, buff=0.22)
            if word == "Sold":
                # flip the card over to a "Sold" face
                back = VGroup(RoundedRectangle(corner_radius=1.05 * 0.12, width=1.05, height=1.05 * 1.4,
                                               fill_color=SOLD, fill_opacity=0.2, stroke_color=SOLD, stroke_width=3),
                              T("SOLD", size=24, color=SOLD, weight=BOLD)).move_to(c)
                back.stretch(0.02, 0)
                self.play(c.animate.stretch(0.02, 0), run_time=0.2, rate_func=rush_into)
                self.remove(c)
                self.add(back)
                self.play(back.animate.stretch(50, 0), FadeIn(stamp, shift=UP * 0.1), run_time=0.25,
                          rate_func=rush_from)
            else:
                self.play(c.animate.set_opacity(0.45), c[0].animate.set_stroke(col, 3, opacity=1),
                          FadeIn(stamp, shift=UP * 0.1), run_time=0.4)

        # "... and the case stays current."
        self.until(self.cue(1, 0.78))
        live = VGroup(Dot(radius=0.12, color=FLOOR), T("Case updated just now", size=30, color=FLOOR, weight=SEMIBOLD))
        live.arrange(RIGHT, buff=0.25).move_to([0, -3.4, 0])
        self.play(FadeIn(live, shift=UP * 0.15), run_time=0.4)
        self.play(Flash(live[0], color=FLOOR, line_length=0.15, flash_radius=0.3), run_time=0.5)
        self.finish()


# ---------------------------------------------------------------- 9
class S9Close(Clip):
    sid = "s9_close"

    def construct(self):
        # "The display case shows what fits under glass."
        case = glass_case(4.6, 2.9)
        cards = card_grid(3, 2, 1.25, 1.25, lambda i: card(0.7, CATS[i % 4])).move_to(case)
        cg = VGroup(case, cards).move_to([0, 0.5, 0])
        lab = T("What fits under glass", size=36, color=GLASS, weight=SEMIBOLD).next_to(cg, DOWN, buff=0.4)
        self.play(Create(case), LaggedStart(*[FadeIn(c, scale=0.7) for c in cards], lag_ratio=0.1), run_time=1.0)
        self.play(FadeIn(lab, shift=UP * 0.15), run_time=0.5)

        # "ShowSwap shows everything that's really at the show."
        self.until(self.cue(1) - 0.35)
        cols = [FLOOR, BEHIND, AWAY]
        grid = card_grid(16, 5, 0.78, 0.98,
                         lambda i: card(0.56, CATS[(i * 3 + i // 7) % 4], stroke=cols[(i * 5 + i // 3) % 3],
                                        stroke_width=2.5))
        grid.move_to([0, 1.25, 0])
        self.play(FadeOut(lab), cg.animate.scale(0.36).move_to([0, 1.25, 0]).set_opacity(0), run_time=0.6)
        self.remove(cg)
        self.play(LaggedStart(*[FadeIn(m, scale=0.5) for m in grid], lag_ratio=0.012), run_time=1.3)
        name = T("ShowSwap", size=84, color=BRAND, weight=BOLD).move_to([0, -2.1, 0])
        tagline = T("Everything that's really at the show.", size=38).move_to([0, -3.15, 0])
        self.play(FadeIn(name, shift=UP * 0.2), run_time=0.5)
        self.play(FadeIn(tagline, shift=UP * 0.15), run_time=0.5)
        self.finish(fade=False, hold=END_HOLD)
