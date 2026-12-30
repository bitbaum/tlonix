"""The sheet of keys as a window: every key and every word on it is whole.

    keys-sheet.py <tlonix-keys.py> [picture.png]      (QT_QPA_PLATFORM=offscreen)
"""
import importlib.util
import sys

from PyQt6.QtCore import QTimer
from PyQt6.QtWidgets import QApplication, QTableWidget

spec = importlib.util.spec_from_file_location("sheet", sys.argv[1])
sheet = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sheet)
sheet.virgil_shows = lambda: False
wrong = []


def look():
    table = QApplication.topLevelWidgets()[0].findChild(QTableWidget)
    for column in range(2):
        if table.columnWidth(column) < table.sizeHintForColumn(column):
            wrong.append(f"column {column} is {table.columnWidth(column)} wide and needs {table.sizeHintForColumn(column)}")
    for row in range(table.rowCount()):
        if table.rowHeight(row) < table.sizeHintForRow(row):
            wrong.append(f"“{table.item(row, 2).text()}” does not fit")
    if len(sys.argv) > 2:
        table.window().grab().save(sys.argv[2])
    QApplication.quit()


run = QApplication.exec
QApplication.exec = staticmethod(lambda: (QTimer.singleShot(300, look), run())[1])
try:
    sheet.show()
except SystemExit:
    pass
print("\n".join(wrong) or "the sheet of keys: whole")
sys.exit(bool(wrong))
