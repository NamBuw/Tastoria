package tastoria.ucd;

import com.vp.plugin.*;
import com.vp.plugin.diagram.*;
import com.vp.plugin.model.*;
import com.vp.plugin.model.factory.IModelElementFactory;
import java.util.*;

/**
 * Vẽ sơ đồ use case tổng thể của Tastoria (mọi actor, UC01–UC34, include/extend) vào một dự án VP.
 * Dữ liệu chép từ docs/sad/model.yaml; liên kết actor–UC theo quy tắc của docs/sad/tools/diagrams/model.py
 * (UC được include / UC mở rộng chỉ nối qua quan hệ đó).
 * CLI (đóng VP trước): cd "<VP>\scripts" && Plugin.bat -project X.vpp -pluginid tastoria.ucd -pluginargs -run
 */
public class UcdPlugin implements VPPlugin, VPPluginCommandLineSupport {
    public void loaded(VPPluginInfo info) {}
    public void unloaded() {}

    static final int UW = 230, UH = 58, C1 = 250, C2 = 590, C3 = 930;

    // id, tên, x, y (góc trên trái của actor)
    static final Object[][] ACTORS = {
        {"A01", "Khách", 50, 150},
        {"A02", "Người dùng", 50, 830},
        {"A09", "Dịch vụ email", 130, 300},
        {"A03", "Người tham gia khảo sát", 1290, 60},
        {"A05", "Người biên soạn công thức", 1290, 200},
        {"A06", "Người vận hành mô hình", 1290, 520},
        {"A07", "Người gán nhãn", 1290, 720},
        {"A10", "Công cụ gán nhãn", 1290, 860},
        {"A08", "Bộ lập lịch", 1290, 1010},
        {"A04", "Quản trị viên", 1290, 1270},
    };
    // id, tên, x, y
    static final Object[][] UCS = {
        {"UC01", "Đăng ký tài khoản", C1, 80},
        {"UC02", "Đăng nhập", C1, 165},
        {"UC04", "Đặt lại mật khẩu", C1, 250},
        {"UC03", "Đăng xuất", C1, 335},
        {"UC06", "Tải về dữ liệu cá nhân", C1, 420},
        {"UC07", "Xoá tài khoản và toàn bộ dữ liệu", C1, 505},
        {"UC09", "Thiết lập hồ sơ 60 giây", C1, 590},
        {"UC10", "Cập nhật hồ sơ, dị ứng, chế độ ăn, cài đặt bếp", C1, 675},
        {"UC11", "Đặt mục tiêu năng lượng", C1, 760},
        {"UC12", "Quét nguyên liệu", C1, 845},
        {"UC14", "Quản lý kho", C1, 930},
        {"UC15", "Nhận mâm cơm hôm nay", C1, 1015},
        {"UC19", "Nấu cả mâm", C1, 1100},
        {"UC20", "Hoàn tất bữa nấu", C1, 1185},
        {"UC22", "Xem nhật ký tuần", C1, 1270},
        {"UC08", "Yêu cầu sửa, hạn chế hoặc phản đối xử lý", C1, 1355},
        {"UC05", "Quản lý đồng ý theo mục đích", C2, 590},
        {"UC13", "Xác nhận và sửa kết quả quét", C2, 845},
        {"UC16", "Đổi một món", C2, 925},
        {"UC17", "Xem và chọn thay thế nguyên liệu thiếu", C2, 1015},
        {"UC18", "Quản lý danh sách đi chợ", C2, 1125},
        {"UC21", "Hoàn tác trừ kho", C2, 1225},
        {"UC23", "Tham gia khảo sát gu món ăn", C3, 80},
        {"UC25", "Nhập và kiểm tra kho công thức, nguyên liệu", C3, 185},
        {"UC26", "Quản lý cặp thay thế nguyên liệu", C3, 290},
        {"UC24", "Quản lý đợt khảo sát", C3, 395},
        {"UC28", "Xuất dữ liệu huấn luyện đã bí danh hoá", C3, 500},
        {"UC29", "Đăng ký và kiểm định phiên bản mô hình", C3, 605},
        {"UC30", "Triển khai và quay lui phiên bản mô hình", C3, 710},
        {"UC31", "Gán nhãn ảnh góp", C3, 815},
        {"UC32", "Xoá ảnh quét quá hạn", C3, 920},
        {"UC33", "Sao lưu cơ sở dữ liệu", C3, 1025},
        {"UC34", "Dọn job quét kẹt, token và khoá lũy đẳng hết hạn", C3, 1130},
        {"UC27", "Xử lý yêu cầu dữ liệu và xem nhật ký kiểm toán", C3, 1235},
    };
    static final String[][] LINKS = {
        {"A01", "UC01"}, {"A01", "UC02"}, {"A01", "UC04"}, {"A09", "UC04"},
        {"A02", "UC03"}, {"A02", "UC06"}, {"A02", "UC07"}, {"A02", "UC08"}, {"A04", "UC08"},
        {"A02", "UC09"}, {"A02", "UC10"}, {"A02", "UC11"}, {"A02", "UC12"}, {"A02", "UC14"},
        {"A02", "UC15"}, {"A02", "UC19"}, {"A02", "UC20"}, {"A02", "UC22"},
        {"A03", "UC23"}, {"A06", "UC24"}, {"A05", "UC25"}, {"A05", "UC26"}, {"A04", "UC27"},
        {"A06", "UC28"}, {"A06", "UC29"}, {"A06", "UC30"}, {"A07", "UC31"}, {"A10", "UC31"},
        {"A08", "UC32"}, {"A08", "UC33"}, {"A08", "UC34"},
    };
    // loại, UC nguồn, UC đích, điều kiện (extend)
    static final String[][] RELS = {
        {"include", "UC09", "UC05", null},
        {"include", "UC12", "UC13", null},
        {"extend", "UC16", "UC15", null},
        {"extend", "UC17", "UC15", null},
        {"extend", "UC18", "UC17", null},
        {"extend", "UC18", "UC15", "không có mâm khả thi (BR-TRAY-06)"},
        {"extend", "UC21", "UC20", null},
    };

    public void invoke(String[] args) {
        try { build(); System.out.println("UCD-BUILD-OK"); }
        catch (Throwable t) { t.printStackTrace(System.out); System.out.println("UCD-BUILD-FAILED"); }
    }

    private void build() {
        IModelElementFactory f = IModelElementFactory.instance();
        DiagramManager dm = ApplicationManager.instance().getDiagramManager();
        IUseCaseDiagramUIModel d = (IUseCaseDiagramUIModel) dm.createDiagram(IDiagramTypeConstants.DIAGRAM_TYPE_USE_CASE_DIAGRAM);
        d.setName("UCD — Sơ đồ use case tổng quát hệ thống Tastoria");
        d.setShowUseCaseExtensionPoint(false);
        d.setShowExtendCondition(true);

        ISystem sys = f.createSystem();
        sys.setName("Tastoria");
        IShapeUIModel sysShape = (IShapeUIModel) dm.createDiagramElement(d, sys);
        sysShape.setBounds(210, 30, 990, 1420);

        Map<String, IModelElement> m = new HashMap<>();
        Map<String, IShapeUIModel> s = new HashMap<>();
        for (Object[] a : ACTORS) {
            IActor act = f.createActor();
            act.setName(a[1] + " (" + a[0] + ")");
            if (a[0].equals("A09") || a[0].equals("A10")) act.addStereotype("system");
            IShapeUIModel sh = (IShapeUIModel) dm.createDiagramElement(d, act);
            sh.setBounds((Integer) a[2], (Integer) a[3], 40, 80);
            sh.fitSize();
            m.put((String) a[0], act); s.put((String) a[0], sh);
        }
        for (Object[] u : UCS) {
            IUseCase uc = f.createUseCase();
            uc.setName(u[0] + " " + u[1]);
            sys.addChild(uc);
            IShapeUIModel sh = (IShapeUIModel) dm.createDiagramElement(d, uc);
            sh.setBounds((Integer) u[2], (Integer) u[3], UW, UH);
            sysShape.addChild(sh);
            m.put((String) u[0], uc); s.put((String) u[0], sh);
        }
        for (String[] l : LINKS) {
            IAssociation as = f.createAssociation();
            as.setFrom(m.get(l[0]));
            as.setTo(m.get(l[1]));
            connect(dm, d, as, s.get(l[0]), s.get(l[1]));
        }
        IGeneralization g = f.createGeneralization();
        g.setFrom(m.get("A01"));   // VP: from = tổng quát, to = chuyên biệt
        g.setTo(m.get("A02"));
        connect(dm, d, g, s.get("A01"), s.get("A02"));
        for (String[] r : RELS) {
            if (r[0].equals("include")) {
                IInclude in = f.createInclude();   // VP: from = UC gốc, to = UC được include
                in.setFrom(m.get(r[1])); in.setTo(m.get(r[2]));
                connect(dm, d, in, s.get(r[1]), s.get(r[2]));
            } else {
                IExtend ex = f.createExtend();     // VP: from = UC gốc (được mở rộng), to = UC mở rộng
                ex.setFrom(m.get(r[2])); ex.setTo(m.get(r[1]));
                if (r[3] != null) ex.setCondition(r[3]);
                connect(dm, d, ex, s.get(r[2]), s.get(r[1]));
            }
        }
        // không có lệnh này, VP dòng lệnh không vẽ tên actor và nhãn «include»/«extend»
        for (IDiagramElement e : d.toDiagramElementArray()) {
            e.setRequestResetCaption(true);
            if (e instanceof com.vp.plugin.diagram.shape.IUseCaseUIModel)
                ((com.vp.plugin.diagram.shape.IUseCaseUIModel) e).setShowExtensionPoint(false);
        }
        ApplicationManager.instance().getProjectManager().saveProject();
    }

    /** Đường thẳng tâm–tâm, cắt ở mép hình (elip cho UC, hộp cho actor), để VP không tự định tuyến lệch. */
    private static void connect(DiagramManager dm, IDiagramUIModel d, IModelElement rel, IShapeUIModel a, IShapeUIModel b) {
        IConnectorUIModel c = (IConnectorUIModel) dm.createConnector(d, rel, a, b, null);
        double ax = a.getX() + a.getWidth() / 2.0, ay = a.getY() + a.getHeight() / 2.0;
        double bx = b.getX() + b.getWidth() / 2.0, by = b.getY() + b.getHeight() / 2.0;
        c.clearPoints();
        c.addPoint(edge(a, ax, ay, bx - ax, by - ay));
        c.addPoint(edge(b, bx, by, ax - bx, ay - by));
    }

    private static java.awt.Point edge(IShapeUIModel s, double cx, double cy, double dx, double dy) {
        double hw = s.getWidth() / 2.0, hh = s.getHeight() / 2.0, t;
        if (s instanceof com.vp.plugin.diagram.shape.IUseCaseUIModel)
            t = 1 / Math.sqrt(dx * dx / (hw * hw) + dy * dy / (hh * hh));
        else
            t = Math.min(dx == 0 ? Double.MAX_VALUE : hw / Math.abs(dx), dy == 0 ? Double.MAX_VALUE : hh / Math.abs(dy));
        return new java.awt.Point((int) Math.round(cx + t * dx), (int) Math.round(cy + t * dy));
    }
}
