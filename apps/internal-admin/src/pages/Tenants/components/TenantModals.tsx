import React from "react";
import { UserPlus, Edit, Layers, Trash2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { TenantData, PlanData, CreatedCredentials } from "../types";
import { Modal } from "../../../components/ui/Modal";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { CopyButton } from "../../../components/ui/StateViews";

interface TenantModalsProps {
  showAddModal: boolean;
  setShowAddModal: (val: boolean) => void;
  newSalon: {
    name: string;
    owner: string;
    phone: string;
    email: string;
    plan: string;
    address: string;
    password: string;
    confirmPassword: string;
  };
  setNewSalon: React.Dispatch<
    React.SetStateAction<{
      name: string;
      owner: string;
      phone: string;
      email: string;
      plan: string;
      address: string;
      password: string;
      confirmPassword: string;
    }>
  >;
  plans: PlanData[];
  addError: string | null;
  creating: boolean;
  handleCreateSalon: (e: React.FormEvent) => void;

  showEditModal: boolean;
  setShowEditModal: (val: boolean) => void;
  editingTenant: TenantData | null;
  editForm: {
    name: string;
    owner: string;
    phone: string;
    email: string;
    address: string;
  };
  setEditForm: React.Dispatch<
    React.SetStateAction<{
      name: string;
      owner: string;
      phone: string;
      email: string;
      address: string;
    }>
  >;
  editError: string | null;
  updating: boolean;
  handleUpdateTenant: (e: React.FormEvent) => void;

  showPlanModal: boolean;
  setShowPlanModal: (val: boolean) => void;
  selectedTenant: TenantData | null;
  tempPlan: string;
  setTempPlan: (val: string) => void;
  getPlanDetails: (planCode: string) => {
    name: string;
    bgColor: string;
    color: string;
    price: number;
  };
  updatingPlan: boolean;
  handleUpdatePlan: () => void;

  showDeleteConfirmModal: boolean;
  setShowDeleteConfirmModal: (val: boolean) => void;
  tenantToDelete: TenantData | null;
  deleting: boolean;
  handleDeleteTenant: () => void;

  createdCredentials: CreatedCredentials | null;
  onCloseCredentials: () => void;
}

export const TenantModals: React.FC<TenantModalsProps> = ({
  showAddModal,
  setShowAddModal,
  newSalon,
  setNewSalon,
  plans,
  addError,
  creating,
  handleCreateSalon,
  showEditModal,
  setShowEditModal,
  editingTenant,
  editForm,
  setEditForm,
  editError,
  updating,
  handleUpdateTenant,
  showPlanModal,
  setShowPlanModal,
  selectedTenant,
  tempPlan,
  setTempPlan,
  getPlanDetails,
  updatingPlan,
  handleUpdatePlan,
  showDeleteConfirmModal,
  setShowDeleteConfirmModal,
  tenantToDelete,
  deleting,
  handleDeleteTenant,
  createdCredentials,
  onCloseCredentials,
}) => {
  const phoneChangedInForm =
    Boolean(editingTenant) &&
    editForm.phone.trim() !== "" &&
    editForm.phone.trim() !== editingTenant?.phone;

  return (
    <>
      {/* Modal: Add New Salon */}
      <Modal
        open={showAddModal}
        onClose={() => !creating && setShowAddModal(false)}
        title="Đăng Ký Salon Mới"
        subtitle="Khởi tạo cửa hàng và tài khoản đăng nhập cho chủ salon"
        icon={<UserPlus size={18} />}
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowAddModal(false)}
              disabled={creating}
            >
              Hủy bỏ
            </button>
            <button type="submit" form="create-salon-form" className="btn btn-primary" disabled={creating}>
              {creating ? "Đang tạo..." : "Xác nhận tạo"}
            </button>
          </>
        }
      >
        <form
          id="create-salon-form"
          onSubmit={handleCreateSalon}
          style={{ display: "flex", flexDirection: "column", gap: "14px" }}
        >
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">
              Tên Salon Tóc / Spa <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="Ví dụ: Beauty Star Salon"
              value={newSalon.name}
              onChange={(e) => setNewSalon({ ...newSalon, name: e.target.value })}
              required
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Tên chủ sở hữu <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Ví dụ: Nguyễn Văn A"
                value={newSalon.owner}
                onChange={(e) => setNewSalon({ ...newSalon, owner: e.target.value })}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Số điện thoại <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Ví dụ: 090xxxxxxx"
                value={newSalon.phone}
                onChange={(e) => setNewSalon({ ...newSalon, phone: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="admin-form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Email</label>
              <input
                type="email"
                className="form-input"
                placeholder="email@salon.vn"
                value={newSalon.email}
                onChange={(e) => setNewSalon({ ...newSalon, email: e.target.value })}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Gói cước đăng ký</label>
              <select
                className="form-input"
                value={newSalon.plan}
                onChange={(e) => setNewSalon({ ...newSalon, plan: e.target.value })}
              >
                <option value="FREE">Dùng thử (Free)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Địa chỉ trụ sở</label>
            <input
              type="text"
              className="form-input"
              placeholder="Số nhà, tên đường, Phường, Quận, Thành phố"
              value={newSalon.address}
              onChange={(e) => setNewSalon({ ...newSalon, address: e.target.value })}
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Mật khẩu chủ salon <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <PasswordInput
                placeholder="Tối thiểu 6 ký tự"
                autoComplete="new-password"
                minLength={6}
                value={newSalon.password}
                onChange={(e) => setNewSalon({ ...newSalon, password: e.target.value })}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Nhập lại mật khẩu <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <PasswordInput
                placeholder="Nhập lại mật khẩu"
                autoComplete="new-password"
                value={newSalon.confirmPassword}
                onChange={(e) => setNewSalon({ ...newSalon, confirmPassword: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="admin-alert info">
            <span>
              Chủ salon đăng nhập bằng <b>số điện thoại</b> ở cả ô "Cửa hàng" và "ID đăng nhập",
              cùng mật khẩu trên.
            </span>
          </div>

          {addError && <div className="admin-alert danger">{addError}</div>}
        </form>
      </Modal>

      {/* Modal: Created Salon Credentials */}
      <Modal
        open={Boolean(createdCredentials)}
        onClose={onCloseCredentials}
        title="Đã khởi tạo Salon thành công"
        subtitle={createdCredentials?.salonName}
        icon={<CheckCircle2 size={18} />}
        size="sm"
        footer={
          <button type="button" className="btn btn-primary" onClick={onCloseCredentials}>
            Đóng
          </button>
        }
      >
        {createdCredentials && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)" }}>
              Gửi thông tin bên dưới cho chủ salon để đăng nhập vào Tenant Portal:
            </p>
            <div
              style={{
                padding: "14px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-app)",
                border: "1px solid var(--border-color)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                fontSize: "13px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-secondary)" }}>Cửa hàng:</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontFamily: "monospace" }}>{createdCredentials.phone}</strong>
                  <CopyButton value={createdCredentials.phone} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-secondary)" }}>ID đăng nhập:</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontFamily: "monospace" }}>{createdCredentials.ownerLoginId}</strong>
                  <CopyButton value={createdCredentials.ownerLoginId} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-secondary)" }}>Mật khẩu:</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontFamily: "monospace" }}>{createdCredentials.password}</strong>
                  <CopyButton value={createdCredentials.password} />
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Edit Salon Details */}
      <Modal
        open={showEditModal && Boolean(editingTenant)}
        onClose={() => !updating && setShowEditModal(false)}
        title="Chỉnh Sửa Thông Tin Salon"
        subtitle={editingTenant?.name}
        icon={<Edit size={18} />}
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowEditModal(false)}
              disabled={updating}
            >
              Hủy bỏ
            </button>
            <button type="submit" form="edit-salon-form" className="btn btn-primary" disabled={updating}>
              {updating ? "Đang cập nhật..." : "Cập nhật"}
            </button>
          </>
        }
      >
        <form
          id="edit-salon-form"
          onSubmit={handleUpdateTenant}
          style={{ display: "flex", flexDirection: "column", gap: "14px" }}
        >
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">
              Tên Salon Tóc / Spa <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              required
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Tên chủ sở hữu <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <input
                type="text"
                className="form-input"
                value={editForm.owner}
                onChange={(e) => setEditForm({ ...editForm, owner: e.target.value })}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                Số điện thoại <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <input
                type="text"
                className="form-input"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                required
              />
            </div>
          </div>

          {phoneChangedInForm && (
            <div className="admin-alert warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
              <span>
                Lưu ý: SĐT mới sẽ thay thế mã đăng nhập ở ô <b>"Cửa hàng"</b> của chủ salon và nhân
                viên. ID đăng nhập cá nhân giữ nguyên.
              </span>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Email liên hệ</label>
            <input
              type="email"
              className="form-input"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Địa chỉ trụ sở</label>
            <input
              type="text"
              className="form-input"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
          </div>

          {editError && <div className="admin-alert danger">{editError}</div>}
        </form>
      </Modal>

      {/* Modal: Change Plan */}
      <Modal
        open={showPlanModal && Boolean(selectedTenant)}
        onClose={() => !updatingPlan && setShowPlanModal(false)}
        title="Thay Đổi Gói Cước SaaS"
        subtitle={selectedTenant?.name}
        icon={<Layers size={18} />}
        size="sm"
        zIndex={120}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPlanModal(false)}
              disabled={updatingPlan}
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleUpdatePlan}
              disabled={updatingPlan}
            >
              {updatingPlan ? "Đang cập nhật..." : "Cập nhật gói"}
            </button>
          </>
        }
      >
        {selectedTenant && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-app)",
                border: "1px solid var(--border-color)",
                fontSize: "13px",
                color: "var(--text-secondary)",
              }}
            >
              Gói hiện tại:{" "}
              <strong style={{ color: "var(--color-primary)" }}>
                {getPlanDetails(selectedTenant.plan).name}
              </strong>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Chọn gói cước mới</label>
              <select
                className="form-input"
                value={tempPlan}
                onChange={(e) => setTempPlan(e.target.value)}
              >
                <option value="FREE">Dùng thử (Free Trial)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Tenant */}
      <ConfirmDialog
        open={showDeleteConfirmModal && Boolean(tenantToDelete)}
        onClose={() => setShowDeleteConfirmModal(false)}
        onConfirm={handleDeleteTenant}
        title="Xác Nhận Xóa Salon"
        variant="danger"
        confirmLabel="Xác nhận xóa"
        loading={deleting}
        description={
          tenantToDelete && (
            <>
              Hành động này sẽ xóa Salon <strong>"{tenantToDelete.name}"</strong> khỏi danh sách
              quản trị. Dữ liệu được lưu dạng soft-delete trong cơ sở dữ liệu.
            </>
          )
        }
      />
    </>
  );
};
