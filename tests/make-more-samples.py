"""
Builds two more fictional PDFs. Every name, number and amount is invented.
  samples/icici-detailed-style.pdf   the older net banking "Detailed Statement": two-line headings, newest first,
                                     narrations that start on the row and wrap downwards
  samples/fund-statement-style.pdf   a detailed fund statement in the layout CAMS and KFintech use

    python3 tests/make-more-samples.py
"""
import json
from datetime import date, timedelta
from pathlib import Path
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parent.parent / "samples"


def inr(v, dec=2):
    whole, frac = f"{abs(v):.{dec}f}".split(".")
    if len(whole) > 3:
        head, tail, parts = whole[:-3], whole[-3:], []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        whole = ",".join(([head] if head else []) + parts + [tail])
    return ("-" if v < 0 else "") + f"{whole}.{frac}"


def detailed():
    c = canvas.Canvas(str(OUT / "icici-detailed-style.pdf"), pagesize=(842, 595), invariant=1)
    c.setTitle("Detailed Statement")
    x_no, x_vd, x_td, x_chq, x_rem, r_wd, r_dep, r_bal = 30, 62, 132, 206, 280, 610, 700, 800
    rows = [
        ("03/10/2026", ["NEFT-ACME0000001-SAMPLE SOFTWARE", "PRIVATE LIMITED-SALARY-OCT", "0001"], 0, 72000),
        ("05/10/2026", ["UPI/600000000011/Payment/freshmart@ybl", "/YES BANK LIMITED"], 1840.5, 0),
        ("06/10/2026", ["BIL/ONL/000000000012/SAMPLE LANDLORD/RENT"], 18000, 0),
        ("09/10/2026", ["UPI/600000000013/Dinner/cafe.bean@axl/AXIS", "BANK/AXL000000000000000", "0002"], 760, 0),
        ("14/10/2026", ["MIN/STREAMPLUS/20261014/000000"], 649, 0),
        ("20/10/2026", ["UPI/600000000014/Refund/freshmart@ybl"], 0, 240.5),
        ("31/10/2026", ["000000001234:Int.Pd:01-07-2026 to 30-09-2026"], 0, 612),
    ] + [(f"{d:02d}/11/2026", [f"UPI/6000000001{d:02d}/Payment/shop{d}@ybl", "/SAMPLE BANK"], 100 + d * 7.25, 0) for d in range(1, 21)]
    bal, full = 50000.0, []
    for d, t, w, p in rows:
        bal = round(bal - w + p, 2)
        full.append((d, t, w, p, bal))
    (OUT / "icici-detailed-style.expected.json").write_text(json.dumps({"rows": len(full), "out": round(sum(r[2] for r in full), 2), "in": round(sum(r[3] for r in full), 2), "opening": 50000.0, "closing": bal, "first": "2026-10-03", "last": "2026-11-20", "no": "4321"}, indent=1) + "\n")
    page = 0

    def head():
        nonlocal page
        page += 1
        c.setFont("Helvetica-Bold", 11)
        y = 560
        if page == 1:
            c.drawString(30, y, "DETAILED STATEMENT")
            c.setFont("Helvetica", 8)
            c.drawString(30, y - 18, "ICICI Bank    Search")
            c.drawString(30, y - 32, "Account Number")
            c.drawString(160, y - 32, "000000004321 ( INR ) - ASHA TESTER")
            c.drawString(30, y - 46, "Transaction Date from")
            c.drawString(160, y - 46, "01/10/2026 to 30/11/2026")
            c.setFont("Helvetica-Bold", 9)
            c.drawString(30, y - 66, "Transactions List - ASHA TESTER (INR) - 000000004321")
            y -= 90
        c.setFont("Helvetica-Bold", 8)
        for x, a, b in ((x_no, "S No.", ""), (x_vd, "Value Date", ""), (x_td, "Transaction", "Date"), (x_chq, "Cheque", "Number"), (x_rem, "Transaction Remarks", "")):
            c.drawString(x, y, a)
            if b:
                c.drawString(x, y - 10, b)
        for x, a in ((r_wd, "Withdrawal Amount"), (r_dep, "Deposit Amount"), (r_bal, "Balance (INR )")):
            c.drawRightString(x, y, a)
            if "Amount" in a:
                c.drawRightString(x, y - 10, "(INR )")
        c.setFont("Helvetica", 8)
        return y - 26

    y = head()
    for n, (d, t, w, p, b) in enumerate(reversed(full), 1):
        if y - 10 * len(t) < 40:
            c.showPage()
            y = head()
        c.drawString(x_no, y, str(n))
        c.drawString(x_vd, y, d)
        c.drawString(x_td, y, d)
        c.drawString(x_chq, y, "-")
        for k, s in enumerate(t):
            c.drawString(x_rem, y - 10 * k, s)
        c.drawRightString(r_wd, y, inr(w))
        c.drawRightString(r_dep, y, inr(p))
        c.drawRightString(r_bal, y, inr(b))
        y -= 10 * len(t) + 8
    c.save()


FUNDS = [
    # rta code, name, isin, folio, registrar, [(date, text, amount, price)], price at the end; amount < 0 sells that much
    ("SAMP01", "Sample Flexi Cap Fund - Direct Plan - Growth", "INF000A01011", "90000001 / 11", "CAMS", "sip", 5000, 40.0, 0.9),
    ("SAMP02", "Sample ELSS Tax Saver Fund - Direct Plan - Growth", "INF000A01029", "90000001 / 11", "CAMS", "elss", 12500, 80.0, 1.1),
    ("SAMP03", "Sample Liquid Fund - Direct Plan - Growth", "INF000A01037", "90000002", "KFINTECH", "sold", 100000, 2500.0, 0.5),
]


def fund_rows():
    out = []
    for code, name, isin, folio, reg, how, amt, p0, step in FUNDS:
        rows, units, d, i, sip = [], 0.0, date(2024, 4, 5), 0, []
        price = lambda k: round(p0 * (1 + step / 100) ** k, 4)
        while d <= date(2026, 11, 5):
            if how == "sip" or (how == "elss" and d.month in (7, 1)) or (how == "sold" and i == 0):
                net = round(amt * 0.99995, 2)
                u = round(net / price(i), 3)
                units = round(units + u, 3)
                rows.append((d, "Purchase - SIP - Instalment" if how == "sip" else "Purchase", net, u, price(i), units))
                rows.append((d, "*** Stamp Duty ***", round(amt - net, 2)))
            if (how == "sip" and i == 20) or (how == "sold" and i == 8):
                u = units if how == "sold" else 400.0
                got = round(u * price(i), 2)
                units = round(units - u, 3)
                rows.append((d + timedelta(days=6), "Redemption - Electronic Clearing Service", -got, -u, price(i), units))
                rows.append((d + timedelta(days=6), "*** STT Paid ***", round(got * 0.00001, 2)))
            i += 1
            d = date(d.year + d.month // 12, d.month % 12 + 1, 5)
        nav = price(i)
        out.append(dict(code=code, name=name, isin=isin, folio=folio, reg=reg, rows=rows, units=units, nav=nav, value=round(units * nav, 2)))
    return out


def funds():
    c = canvas.Canvas(str(OUT / "fund-statement-style.pdf"), pagesize=(595, 842), invariant=1)
    c.setTitle("Consolidated Account Statement")
    x_d, x_t, r_a, r_u, r_p, r_b = 28, 88, 360, 430, 495, 565
    data = fund_rows()
    y = 0

    def cols(y):
        c.setFont("Helvetica-Bold", 7)
        c.drawString(x_d, y, "Date")
        c.drawString(x_t, y, "Transaction")
        for x, a, b in ((r_a, "Amount", "(INR)"), (r_u, "Units", ""), (r_p, "Price", "(INR)"), (r_b, "Unit", "Balance")):
            c.drawRightString(x, y, a)
            c.drawRightString(x, y - 8, b)
        c.setFont("Helvetica", 7)
        return y - 22

    def need(h):
        nonlocal y
        if y - h < 50:
            c.drawString(28, 28, "CAMSCASWS-00000000-0-V3.4 Live-1")
            c.showPage()
            y = cols(800)

    c.setFont("Helvetica-Bold", 12)
    c.drawString(28, 800, "Consolidated Account Statement")
    c.setFont("Helvetica", 8)
    for k, s in enumerate(("01-Apr-2024 To 30-Nov-2026", "Email Id: asha@example.com", "Asha Tester", "1 Sample Street", "Testville 000000")):
        c.drawString(28, 784 - 11 * k, s)
    y = cols(715)
    f3 = lambda v: (f"({abs(v):,.3f})" if v < 0 else f"{v:,.3f}")
    for f in data:
        need(90)
        c.setFont("Helvetica-Bold", 8)
        c.drawString(28, y, "SAMPLE MUTUAL FUND")
        c.setFont("Helvetica", 7)
        c.drawString(28, y - 12, f"Folio No: {f['folio']}    PAN: AAAAA0000A    KYC: OK  PAN: OK")
        c.drawString(28, y - 22, "Asha Tester")
        c.drawString(28, y - 32, f"{f['code']}-{f['name']} - ISIN: {f['isin']}(Advisor: DIRECT)")
        c.drawString(460, y - 32, f"Registrar : {f['reg']}")
        c.drawString(28, y - 42, "Nominee 1: Test Nominee")
        c.drawString(380, y - 42, "Opening Unit Balance: 0.000")
        y -= 56
        for r in f["rows"]:
            need(12)
            c.drawString(x_d, y, r[0].strftime("%d-%b-%Y"))
            c.drawString(x_t, y, r[1])
            if len(r) == 3:
                c.drawRightString(r_a, y, f"{r[2]:.2f}")
            else:
                c.drawRightString(r_a, y, f"({abs(r[2]):,.2f})" if r[2] < 0 else f"{r[2]:,.2f}")
                c.drawRightString(r_u, y, f3(r[3]))
                c.drawRightString(r_p, y, f"{r[4]:,.4f}")
                c.drawRightString(r_b, y, f"{r[5]:,.3f}")
            y -= 11
        need(40)
        c.drawString(28, y - 6, f"Closing Unit Balance: {f['units']:,.3f}")
        c.drawString(160, y - 6, f"NAV on 30-Nov-2026: INR {f['nav']:,.4f}")
        c.drawString(330, y - 6, f"Market Value on 30-Nov-2026: INR {f['value']:,.2f}")
        c.drawString(28, y - 18, "Entry Load - NIL. Exit Load - 1% if sold within 365 days of 01-Apr-2024.")
        y -= 40
    c.save()
    (OUT / "fund-statement-style.expected.json").write_text(json.dumps([{k: f[k] for k in ("name", "isin", "units", "value")} | {"rows": len([r for r in f["rows"] if "STT" not in r[1]])} for f in data], indent=1) + "\n")


detailed()
funds()
