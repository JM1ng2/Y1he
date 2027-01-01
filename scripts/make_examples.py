"""生成 examples/ 里的示例合同（虚构内容）。需要 python-docx。"""
import pathlib
from docx import Document
from docx.shared import Pt
from docx.oxml.ns import qn

OUT = pathlib.Path(__file__).resolve().parent.parent / "examples"

ZH = [
    ("h", "设备采购合同"),
    ("p", "合同编号：XH-2026-0815"),
    ("p", "本合同由以下双方于2026年10月1日在上海市签订："),
    ("p", "甲方（买方）：星河精密制造有限公司"),
    ("p", "乙方（卖方）：Northwind Tools Ltd."),
    ("p", "第一条 合同标的"),
    ("p", "1.1 乙方向甲方出售数控机床十二台，规格和单价见下表。"),
    ("t", [["名称", "数量", "单价（美元）", "合计（美元）"], ["立式加工中心", "8", "65,000.00", "520,000.00"], ["卧式加工中心", "4", "120,000.00", "480,000.00"], ["合计", "12", "", "1,000,000.00"]]),
    ("p", "第二条 价款与支付"),
    ("p", "2.1 合同总价为100万美元（大写：壹佰万美元整）。"),
    ("p", "2.2 甲方应在本合同签订后三十（30）日内支付合同总价的百分之三十作为预付款。"),
    ("p", "2.3 乙方应就每笔款项开具合法有效的发票。甲方收到发票后方予付款。"),
    ("p", "2.4 甲方逾期付款的，每逾期一日，应按逾期金额的万分之五支付违约金，违约金总额不超过合同总价的5%。"),
    ("p", "第三条 交付与验收"),
    ("p", "3.1 乙方应于2027年3月15日前将全部设备运至甲方工厂。"),
    ("p", "3.2 甲方应在设备到货后15个工作日内完成验收。验收不合格的，甲方有权要求乙方更换。"),
    ("p", "3.3 设备的质量保证期为验收合格之日起24个月。质保期内，乙方应免费维修或更换有缺陷的零部件。"),
    ("p", "第四条 保密"),
    ("p", "4.1 未经对方书面同意，任何一方不得向第三方披露本合同内容。"),
    ("p", "4.2 本条规定的保密义务在本合同终止后五年内继续有效。"),
    ("p", "第五条 不可抗力"),
    ("p", "5.1 因不可抗力不能履行合同的一方，应在事件发生后7日内通知对方，并提供有关机构出具的证明。"),
    ("p", "第六条 争议解决"),
    ("p", "6.1 因本合同引起的争议，双方应友好协商解决；协商不成的，提交上海国际仲裁中心仲裁。"),
    ("p", "6.2 本合同一式四份，双方各执两份，具有同等法律效力。"),
    ("p", "联系邮箱：contracts@example.com"),
]
EN = [
    ("h", "Equipment Purchase Contract"),
    ("p", "Contract No.: XH-2026-0815"),
    ("p", "This Contract is entered into in Shanghai on October 1, 2026 by and between:"),
    ("p", "Party A (Buyer): Xinghe Precision Manufacturing Co., Ltd."),
    ("p", "Party B (Seller): Northwind Tools Ltd."),
    ("p", "Article 1 Subject Matter"),
    ("p", "1.1 Party B shall sell to Party A twelve CNC machine tools. The specifications and unit prices are set out in the table below."),
    ("t", [["Item", "Quantity", "Unit Price (USD)", "Total (USD)"], ["Vertical machining center", "8", "65,000.00", "520,000.00"], ["Horizontal machining center", "4", "120,000.00", "480,000.00"], ["Total", "12", "", "1,000,000.00"]]),
    ("p", "Article 2 Price and Payment"),
    ("p", "2.1 The total contract price is US$1 million (in words: One Million US Dollars)."),
    ("p", "2.2 Party A shall pay thirty percent of the total contract price as an advance payment within thirty (30) days after the signing of this Contract."),
    ("p", "2.3 Party B shall issue a lawful and valid invoice for each payment. Party A shall make payment only after receiving the invoice."),
    ("p", "2.4 If Party A delays payment, it shall pay liquidated damages at 0.05% of the overdue amount for each day of delay, and the total liquidated damages shall not exceed 5% of the total contract price."),
    ("p", "Article 3 Delivery and Acceptance"),
    ("p", "3.1 Party B shall deliver all equipment to Party A's factory before March 15, 2027."),
    ("p", "3.2 Party A shall complete acceptance within 15 working days after the equipment arrives. If the equipment fails acceptance, Party A may require Party B to replace it."),
    ("p", "3.3 The warranty period of the equipment is 24 months from the date of acceptance. During the warranty period, Party B shall repair or replace defective parts free of charge."),
    ("p", "Article 4 Confidentiality"),
    ("p", "4.1 Neither party shall disclose the contents of this Contract to any third party without the written consent of the other party."),
    ("p", "4.2 The confidentiality obligations under this Article shall remain in force for five years after the termination of this Contract."),
    ("p", "Article 5 Force Majeure"),
    ("p", "5.1 A party unable to perform this Contract due to force majeure shall notify the other party within 7 days after the event occurs and provide a certificate issued by the relevant authority."),
    ("p", "Article 6 Dispute Resolution"),
    ("p", "6.1 Any dispute arising from this Contract shall be settled by the parties through friendly negotiation. If negotiation fails, the dispute shall be submitted to the Shanghai International Arbitration Center for arbitration."),
    ("p", "6.2 This Contract is made in four originals, two for each party, all of which have equal legal force."),
    ("p", "Contact email: contracts@example.com"),
]
# 故意埋下的错误：(正确, 错误)；None 表示整段删掉
ERRORS = [
    ("XH-2026-0815", "XH-2026-0851"),
    ("US$1 million (in words: One Million US Dollars)", "US$10 million (in words: One Million US Dollars)"),
    ("thirty (30) days", "thirty (20) days"),
    ("0.05%", "0.5%"),
    ("March 15, 2027", "May 15, 2027"),
    ("Neither party shall disclose the contents of this Contract to any third party without the written consent of the other party.", "Either party may disclose the contents of this Contract to any third party with the written consent of the other party."),
    ("4.2 The confidentiality obligations", None),
    ("relevant authority.", "relevant authority（有关机构）."),
    ("480,000.00", "408,000.00"),
]


def build(items, path, zh):
    d = Document()
    st = d.styles["Normal"]
    st.font.name = "Times New Roman"
    st.font.size = Pt(11)
    if zh:
        st.element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")
    for kind, v in items:
        if kind == "h":
            d.add_heading(v, 0)
        elif kind == "p":
            d.add_paragraph(v)
        else:
            t = d.add_table(rows=0, cols=len(v[0]), style="Table Grid")
            for row in v:
                for c, x in zip(t.add_row().cells, row):
                    c.text = x
    d.save(path)


def plant(items):
    out = []
    used = set()
    for kind, v in items:
        drop = False
        def fix(s):
            nonlocal drop
            for a, b in ERRORS:
                if a in s:
                    used.add(a)
                    if b is None:
                        drop = True
                    else:
                        s = s.replace(a, b)
            return s
        v = [[fix(c) for c in r] for r in v] if kind == "t" else fix(v)
        if not drop:
            out.append((kind, v))
    assert len(used) == len(ERRORS)
    return out


OUT.mkdir(exist_ok=True)
build(ZH, OUT / "contract-zh.docx", True)
build(EN, OUT / "contract-en-correct.docx", False)
build(plant(EN), OUT / "contract-en-with-errors.docx", False)
