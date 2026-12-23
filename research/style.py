"""The look of every chart in the notebooks: the dashboard's colours, thin marks, quiet axes."""

import matplotlib.pyplot as plt
from matplotlib.axes import Axes

SURFACE, GRID, FAINT = "#0c0e10", "#1a1e21", "#3a4147"
INK, MUTED = "#f3efe6", "#9da1a1"
AMBER, BLUE, GRAY = "#cf8a26", "#5b8fc7", "#6b7378"  # the subject, its rival, and context
MONTHS = list("JFMAMJJASOND")


def use() -> None:
    plt.rcParams.update({
        "figure.facecolor": SURFACE, "axes.facecolor": SURFACE, "savefig.facecolor": SURFACE,
        "figure.figsize": (10, 4.2), "figure.dpi": 130, "savefig.bbox": "tight", "savefig.pad_inches": 0.25,
        "font.family": ["Inter", "DejaVu Sans"], "font.size": 10,
        "text.color": INK, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
        "axes.edgecolor": FAINT, "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
        "axes.grid": True, "axes.grid.axis": "y", "grid.color": GRID, "axes.axisbelow": True,
        "xtick.major.size": 0, "ytick.major.size": 0, "lines.linewidth": 2, "lines.solid_capstyle": "round",
        "legend.frameon": False, "legend.labelcolor": INK,
    })


def title(ax: Axes, finding: str, detail: str = "") -> None:
    """The finding as the title, and what is plotted under it."""
    ax.set_title(finding, loc="left", fontsize=13, fontweight="bold", color=INK, pad=30 if detail else 12)
    if detail:
        ax.text(0, 1.0, detail, transform=ax.transAxes, fontsize=9.5, color=MUTED, va="bottom",
                in_layout=True).set_y(1.035)
