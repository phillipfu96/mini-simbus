"""Entry point for the minimalistic MCDU simulator."""

from mcdu_ui import McduApp


def main() -> None:
    app = McduApp()
    app.mainloop()


if __name__ == "__main__":
    main()
