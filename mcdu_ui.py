"""Minimalistic, pixel-aligned Airbus-style MCDU simulator UI."""

from __future__ import annotations

import tkinter as tk
from tkinter import font as tkfont

from fms import FmsState, McduLine
from navdb import NavDatabase
from nd_ui import NavDisplayFrame

BEZEL_BG = "#181B20"
PANEL_BG = "#1E222A"
KEY_BG = "#262B35"
KEY_HOVER = "#323946"
KEY_ACTIVE = "#3E4656"
KEY_FG = "#F1F5F9"
KEY_ACCENT = "#1F2937"
SCREEN_BG = "#05070A"
SCREEN_BORDER = "#0F131A"
DIVIDER_COLOR = "#1E293B"


class McduApp(tk.Tk):
    """Lightweight Windows MCDU simulator window."""

    def __init__(self, db_path: str = "mcdu_nav.db") -> None:
        super().__init__()
        self.title("A320 MCDU + ND Simulator")
        self.configure(bg=BEZEL_BG)
        self.resizable(False, False)

        self.db = NavDatabase(db_path)
        self.fms = FmsState(self.db)
        self.fms.on_init_request = self._open_simbrief_dialog

        self.font_main = tkfont.Font(family="Consolas", size=12, weight="bold")
        self.font_small = tkfont.Font(family="Consolas", size=8)
        self.font_key = tkfont.Font(family="Segoe UI", size=8, weight="bold")
        self.font_lsk = tkfont.Font(family="Segoe UI", size=9, weight="bold")

        self.row_widgets: list[tuple[dict, dict]] = []
        self._build_ui()
        self._bind_keyboard()
        self.refresh()
        self.focus_force()
        self.protocol("WM_DELETE_WINDOW", self._on_close)

    def _on_close(self) -> None:
        self.db.close()
        self.destroy()

    def _make_btn(
        self,
        parent: tk.Widget,
        text: str,
        command,
        width: int = 4,
        height: int = 1,
        bg: str = KEY_BG,
        fg: str = KEY_FG,
        fnt=None,
    ) -> tk.Button:
        btn = tk.Button(
            parent,
            text=text,
            width=width,
            height=height,
            bg=bg,
            fg=fg,
            activebackground=KEY_ACTIVE,
            activeforeground=KEY_FG,
            relief="flat",
            bd=0,
            highlightthickness=1,
            highlightbackground="#111318",
            takefocus=0,
            cursor="hand2",
            font=fnt or self.font_key,
            command=command,
        )
        btn.bind("<Enter>", lambda e, b=btn: b.config(bg=KEY_HOVER))
        btn.bind("<Leave>", lambda e, b=btn, c=bg: b.config(bg=c))
        return btn

    def _build_ui(self) -> None:
        root_container = tk.Frame(self, bg=BEZEL_BG, padx=14, pady=12)
        root_container.pack()

        outer = tk.Frame(root_container, bg=BEZEL_BG)
        outer.pack(side="left", anchor="n")

        # Subtle top header bar with ND show/hide toggle
        hdr = tk.Frame(outer, bg=BEZEL_BG)
        hdr.pack(fill="x", pady=(0, 6))
        tk.Label(hdr, text="A320 MCDU", bg=BEZEL_BG, fg="#64748B", font=self.font_key).pack(side="left")
        self._nd_visible = True
        self._nd_toggle_btn = self._make_btn(hdr, "HIDE ND", self._toggle_nd, width=8, height=1)
        self._nd_toggle_btn.pack(side="right")

        # Docked Navigation Display on the right
        self.nd_frame = NavDisplayFrame(root_container, self.fms, size=440)
        self.nd_frame.pack(side="left", anchor="n", padx=(16, 0))

        # --------------------------------------------------------------
        # Top Section: Unified Grid so L1-L6 and R1-R6 align EXACTLY
        # with their corresponding screen data rows.
        # --------------------------------------------------------------
        top = tk.Frame(outer, bg=BEZEL_BG)
        top.pack(fill="x")
        top.grid_columnconfigure(1, minsize=380)

        # Screen background container spans all 15 screen sub-rows in col 1
        screen_bg = tk.Frame(top, bg=SCREEN_BG, highlightthickness=2, highlightbackground=SCREEN_BORDER)
        screen_bg.grid(row=0, column=1, rowspan=15, sticky="nsew", padx=8)

        # Row 0: Page title
        self.title_lbl = self._make_grid_line(top, grid_row=0, is_small=False, pady=(8, 4))

        # Rows 1..12: 6 pairs of (small label row, main value row + LSK buttons)
        for i in range(6):
            row_num = i + 1
            lbl_r = 1 + i * 2
            val_r = lbl_r + 1

            lbl_w = self._make_grid_line(top, grid_row=lbl_r, is_small=True, pady=(3, 0))
            val_w = self._make_grid_line(top, grid_row=val_r, is_small=False, pady=(0, 3))
            self.row_widgets.append((lbl_w, val_w))

            # Left & Right LSK buttons aligned directly on the value row
            l_btn = self._make_btn(
                top, text="—", width=3, height=1, fnt=self.font_lsk,
                command=lambda r=row_num: self._on_lsk("L", r),
            )
            l_btn.grid(row=val_r, column=0, padx=(0, 2), sticky="ew")

            r_btn = self._make_btn(
                top, text="—", width=3, height=1, fnt=self.font_lsk,
                command=lambda r=row_num: self._on_lsk("R", r),
            )
            r_btn.grid(row=val_r, column=2, padx=(2, 0), sticky="ew")

        # Row 13: Subtle divider above scratchpad
        div = tk.Frame(top, bg=DIVIDER_COLOR, height=1)
        div.grid(row=13, column=1, sticky="ew", padx=18, pady=(4, 2))

        # Row 14: Scratchpad
        self.scratch_lbl = self._make_grid_line(top, grid_row=14, is_small=False, pady=(2, 8))

        # --------------------------------------------------------------
        # Function Keys (2 crisp rows of 5 equal-width buttons)
        # --------------------------------------------------------------
        fn_frame = tk.Frame(outer, bg=BEZEL_BG, pady=10)
        fn_frame.pack(fill="x")
        for c in range(5):
            fn_frame.grid_columnconfigure(c, weight=1, uniform="fn")

        fn_rows = [
            [("DIR", "DIR"), ("PROG", "PROG"), ("PERF", "PERF"), ("INIT", "INIT_A"), ("DATA", "DATA")],
            [("F-PLN", "F-PLN"), ("RAD NAV", "RAD_NAV"), ("↑", "UP"), ("↓", "DOWN"), ("CLR", "CLR")],
        ]
        for r_idx, r_items in enumerate(fn_rows):
            for c_idx, (label, action) in enumerate(r_items):
                btn = self._make_btn(
                    fn_frame,
                    text=label,
                    height=2,
                    bg=KEY_ACCENT if label == "CLR" else KEY_BG,
                    command=lambda a=action: self._on_fn(a),
                )
                btn.grid(row=r_idx, column=c_idx, sticky="ew", padx=3, pady=3)

        # --------------------------------------------------------------
        # Lower Keypad: Numpad (left) + Alpha Pad (right) in strict grids
        # --------------------------------------------------------------
        pad_frame = tk.Frame(outer, bg=BEZEL_BG)
        pad_frame.pack(fill="x", pady=(2, 0))

        num_panel = tk.Frame(pad_frame, bg=BEZEL_BG)
        num_panel.pack(side="left", anchor="n", padx=(0, 14))
        num_rows = [
            ["1", "2", "3"],
            ["4", "5", "6"],
            ["7", "8", "9"],
            [".", "0", "+/-"],
        ]
        for r_idx, row in enumerate(num_rows):
            for c_idx, ch in enumerate(row):
                char_val = "-" if ch == "+/-" else ch
                btn = self._make_btn(
                    num_panel, text=ch, width=5, height=2,
                    command=lambda c=char_val: self._on_char(c),
                )
                btn.grid(row=r_idx, column=c_idx, padx=3, pady=3)

        alpha_panel = tk.Frame(pad_frame, bg=BEZEL_BG)
        alpha_panel.pack(side="right", expand=True, fill="x")
        for c in range(5):
            alpha_panel.grid_columnconfigure(c, weight=1, uniform="alpha")

        alpha_rows = [
            list("ABCDE"),
            list("FGHIJ"),
            list("KLMNO"),
            list("PQRST"),
            list("UVWXY"),
            ["Z", "/", "SP", "OVFY", "CLR"],
        ]
        for r_idx, row in enumerate(alpha_rows):
            for c_idx, ch in enumerate(row):
                if ch == "CLR":
                    cmd = lambda: self._on_fn("CLR")
                elif ch == "OVFY":
                    cmd = lambda: self._on_char("Δ")
                elif ch == "SP":
                    cmd = lambda: self._on_char(" ")
                else:
                    cmd = lambda c=ch: self._on_char(c)
                btn = self._make_btn(alpha_panel, text=ch, height=2, command=cmd)
                btn.grid(row=r_idx, column=c_idx, sticky="ew", padx=3, pady=3)

    def _make_grid_line(self, parent: tk.Frame, grid_row: int, is_small: bool, pady=(0, 0)) -> dict:
        fnt = self.font_small if is_small else self.font_main
        row = tk.Frame(parent, bg=SCREEN_BG)
        row.grid(row=grid_row, column=1, sticky="ew", padx=18, pady=pady)
        center = tk.Label(row, text=" ", bg=SCREEN_BG, fg="#FFFFFF", font=fnt, anchor="center")
        center.pack(expand=True)
        left = tk.Label(row, text="", bg=SCREEN_BG, fg="#FFFFFF", font=fnt, anchor="w")
        left.place(relx=0.0, rely=0.0, anchor="nw")
        right = tk.Label(row, text="", bg=SCREEN_BG, fg="#FFFFFF", font=fnt, anchor="e")
        right.place(relx=1.0, rely=0.0, anchor="ne")
        return {"left": left, "center": center, "right": right}

    def _apply_line(self, widgets: dict, line: McduLine) -> None:
        widgets["left"].config(text=line.left, fg=line.left_color)
        widgets["center"].config(text=line.center or " ", fg=line.center_color)
        widgets["right"].config(text=line.right, fg=line.right_color)

    def _bind_keyboard(self) -> None:
        self.bind_all("<Key>", self._on_key_press)
        self.bind_all("<BackSpace>", self._on_backspace)
        self.bind_all("<Escape>", self._on_escape)
        self.bind_all("<Up>", lambda e: None if isinstance(e.widget, tk.Text) else self._on_fn("UP"))
        self.bind_all("<Down>", lambda e: None if isinstance(e.widget, tk.Text) else self._on_fn("DOWN"))

    def _on_backspace(self, event: tk.Event) -> str | None:
        if isinstance(event.widget, tk.Text):
            return None
        self._on_fn("CLR")
        return "break"

    def _on_escape(self, event: tk.Event) -> str | None:
        top = event.widget.winfo_toplevel()
        if top is not self:
            top.destroy()
            self.focus_force()
            return "break"
        self.fms.key_clear_scratchpad()
        self.refresh()
        return "break"

    def _on_key_press(self, event: tk.Event) -> str | None:
        if isinstance(event.widget, tk.Text):
            return None
        ch = event.char
        if ch and ch.upper() in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/.-+ ":
            self._on_char(ch.upper())
            return "break"
        return None

    def _open_simbrief_dialog(self) -> None:
        dlg = tk.Toplevel(self)
        dlg.title("AOC INIT REQUEST — Paste SimBrief OFP Navlog")
        dlg.configure(bg=BEZEL_BG, padx=12, pady=12)
        dlg.transient(self)
        dlg.grab_set()

        tk.Label(
            dlg,
            text="Paste SimBrief OFP Navlog text below (missing fixes will be saved to DB):",
            bg=BEZEL_BG,
            fg=KEY_FG,
            font=self.font_key,
        ).pack(anchor="w", pady=(0, 6))

        txt = tk.Text(
            dlg,
            width=66,
            height=18,
            bg=SCREEN_BG,
            fg="#39E75F",
            insertbackground="#39E75F",
            font=self.font_small,
            relief="flat",
            bd=4,
        )
        txt.pack(fill="both", expand=True)
        txt.focus_set()

        btn_row = tk.Frame(dlg, bg=BEZEL_BG, pady=8)
        btn_row.pack(fill="x")

        def do_uplink() -> None:
            content = txt.get("1.0", "end")
            self.fms.import_simbrief_text(content)
            dlg.destroy()
            self.refresh()
            self.focus_force()

        self._make_btn(btn_row, "UPLINK F-PLN", do_uplink, width=14, height=2, bg="#1E3A5F").pack(side="right", padx=(6, 0))
        self._make_btn(btn_row, "CANCEL", dlg.destroy, width=10, height=2).pack(side="right")

    def _on_lsk(self, side: str, row: int) -> None:
        self.fms.press_lsk(side, row)
        self.refresh()

    def _on_fn(self, action: str) -> None:
        if action == "CLR":
            self.fms.key_clr()
        elif action == "UP":
            self.fms.key_scroll(-1)
        elif action == "DOWN":
            self.fms.key_scroll(1)
        else:
            self.fms.key_page(action)
        self.refresh()

    def _on_char(self, ch: str) -> None:
        self.fms.key_char(ch)
        self.refresh()

    def _toggle_nd(self) -> None:
        if self._nd_visible:
            self.nd_frame.pack_forget()
            self._nd_visible = False
            self._nd_toggle_btn.config(text="SHOW ND")
        else:
            self.nd_frame.pack(side="left", anchor="n", padx=(16, 0))
            self._nd_visible = True
            self._nd_toggle_btn.config(text="HIDE ND")

    def refresh(self) -> None:
        title, rows, scratch = self.fms.render()
        self._apply_line(self.title_lbl, title)
        for (lbl_w, val_w), (lbl_d, val_d) in zip(self.row_widgets, rows):
            self._apply_line(lbl_w, lbl_d)
            self._apply_line(val_w, val_d)
        self._apply_line(self.scratch_lbl, scratch)
